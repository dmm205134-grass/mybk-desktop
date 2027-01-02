'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  CURRICULUM_META,
  SEMESTERS,
  ELECTIVE_RULES,
  NON_CREDIT_RULES,
  COURSES,
  getCourseByCode,
  evaluateEligibility,
  getDownstreamDependents,
  computeBottleneckScore,
} = require('./curriculum-data');
const {
  DEFAULT_LEARNING_PROFILE,
  DEFAULT_ROADMAP_RULES,
  normalizeLearningProfile,
  normalizeRoadmapRules,
} = require('./learning-profile');

const VALID_COURSE_STATUSES = Object.freeze([
  'not_started',
  'in_progress',
  'completed',
  'failed',
]);

// Aliases emitted by portal scrapers / AI extraction → canonical status.
const COURSE_STATUS_ALIASES = Object.freeze({
  passed: 'completed', pass: 'completed', done: 'completed', complete: 'completed',
  'đạt': 'completed', 'hoàn thành': 'completed', 'đã học': 'completed',
  studying: 'in_progress', enrolled: 'in_progress', ongoing: 'in_progress', current: 'in_progress',
  'đang học': 'in_progress', inprogress: 'in_progress', 'in-progress': 'in_progress',
  fail: 'failed', 'không đạt': 'failed', 'rớt': 'failed',
  pending: 'not_started', planned: 'not_started', todo: 'not_started', 'chưa học': 'not_started',
  'not-started': 'not_started', notstarted: 'not_started',
});

function canonicalCourseStatus(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  return COURSE_STATUS_ALIASES[s] || s;
}

const VALID_SYNC_SOURCES = Object.freeze(['stinfo', 'lms', 'dkmh', 'manual']);

const SEMESTER_ORDER = new Map(SEMESTERS.map((s) => [s.id, s.order]));
const GROUP_A_SET = new Set(ELECTIVE_RULES.groupA.codes);
const GROUP_B_SET = new Set(ELECTIVE_RULES.groupB.codes);
const GROUP_C_SET = new Set(ELECTIVE_RULES.groupC.codes);
const PE1_SET = new Set(NON_CREDIT_RULES.pe1.codes);
const PE2_SET = new Set(NON_CREDIT_RULES.pe2.codes);
const GDQP_SET = new Set(NON_CREDIT_RULES.gdqp.codes);

const LETTER_TO_GRADE4 = Object.freeze({
  'A+': 4.0,
  A: 4.0,
  'B+': 3.5,
  B: 3.0,
  'C+': 2.5,
  C: 2.0,
  'D+': 1.5,
  D: 1.0,
  F: 0.0,
});

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeCode(code) {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase();
}

function letterToGrade4(letter) {
  const key = String(letter || '').trim().toUpperCase();
  if (!key || !Object.prototype.hasOwnProperty.call(LETTER_TO_GRADE4, key)) {
    return null;
  }
  return LETTER_TO_GRADE4[key];
}

function grade10To4AndLetter(grade10) {
  if (grade10 === null || grade10 === undefined || grade10 === '') {
    return { grade4: null, letter: '', passed: false };
  }
  const num = Number(grade10);
  if (!Number.isFinite(num) || num < 0 || num > 10) {
    return { grade4: null, letter: '', passed: false };
  }
  if (num >= 9.5) return { grade4: 4.0, letter: 'A+', passed: true };
  if (num >= 8.5) return { grade4: 4.0, letter: 'A', passed: true };
  if (num >= 8.0) return { grade4: 3.5, letter: 'B+', passed: true };
  if (num >= 7.0) return { grade4: 3.0, letter: 'B', passed: true };
  if (num >= 6.5) return { grade4: 2.5, letter: 'C+', passed: true };
  if (num >= 5.5) return { grade4: 2.0, letter: 'C', passed: true };
  if (num >= 5.0) return { grade4: 1.5, letter: 'D+', passed: true };
  if (num >= 4.0) return { grade4: 1.0, letter: 'D', passed: true };
  return { grade4: 0.0, letter: 'F', passed: false };
}

function createDefaultSyncEntry() {
  return { lastSyncAt: null, status: 'idle', count: 0, error: '' };
}

function normalizeCreditOverrides(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const rawTarget = Number(src.targetCredits);
  const targetCredits =
    Number.isFinite(rawTarget) && rawTarget >= 60 && rawTarget <= 240
      ? Math.round(rawTarget)
      : CURRICULUM_META.totalRequiredCredits;

  const rawAdj = Number(src.completedAdjustment);
  const completedAdjustment =
    Number.isFinite(rawAdj) && rawAdj >= -100 && rawAdj <= 100
      ? Math.round(rawAdj)
      : 0;

  let manualCompletedCredits = null;
  if (
    src.manualCompletedCredits !== null &&
    src.manualCompletedCredits !== undefined &&
    src.manualCompletedCredits !== ''
  ) {
    const rawManual = Number(src.manualCompletedCredits);
    if (Number.isFinite(rawManual) && rawManual >= 0 && rawManual <= 240) {
      manualCompletedCredits = Math.round(rawManual);
    }
  }

  return {
    targetCredits,
    completedAdjustment,
    manualCompletedCredits,
  };
}

function createDefaultState() {
  return {
    schemaVersion: 1,
    profile: {
      studentId: '',
      fullName: '',
      major: CURRICULUM_META.majorName,
      majorCode: CURRICULUM_META.majorCode,
      cohort: CURRICULUM_META.cohort,
      careerTrack: 'balanced',
      targetCreditsPerTerm: 17,
      currentSemester: '',
    },
    creditOverrides: normalizeCreditOverrides(null),
    courses: {},
    termSummaries: {},
    timetable: [],
    exams: [],
    lmsCourses: [],
    deadlines: [],
    dkmhWindows: [],
    dkmhSections: [],
    summaries: {},
    roadmap: null,
    savedPlans: [],
    reminders: [],
    reminderSettings: {
      enabled: true,
      desktopEnabled: true,
      inAppEnabled: true,
      lmsOffsetsMinutes: [4320, 1440, 180], // 3d, 24h, 3h
      dkmhOffsetsMinutes: [10080, 4320, 1440, 30], // 7d, 3d, 1d, 30m
      examOffsetsMinutes: [4320, 1440], // 3d, 1d
      todayClassesEnabled: true,
      todayClassesTime: '06:30',
      quietHours: {
        enabled: true,
        start: '23:00',
        end: '06:30',
      },
      ntfy: {
        enabled: false,
        serverUrl: 'https://ntfy.sh',
        topic: '',
      },
      telegram: {
        enabled: false,
      },
    },
    firedAlerts: {},
    learningProfile: { ...DEFAULT_LEARNING_PROFILE },
    customRoadmapRules: {
      ...DEFAULT_ROADMAP_RULES,
      pinnedCourses: {},
      priorityNextTerm: [],
      excludedCodes: [],
      retakeCodes: [],
      customCourses: [],
    },
    lastSyncAllAt: null,
    syncMeta: {
      stinfo: createDefaultSyncEntry(),
      lms: createDefaultSyncEntry(),
      dkmh: createDefaultSyncEntry(),
      manual: createDefaultSyncEntry(),
    },
  };
}

function sanitizeOffsets(list, fallback) {
  if (!Array.isArray(list)) return [...fallback];
  const nums = list
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0)
    .map((v) => Math.round(v));
  const unique = Array.from(new Set(nums)).sort((a, b) => b - a);
  return unique.length > 0 ? unique : [...fallback];
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function normalizeReminderSettings(raw, defaults) {
  const src = isPlainObject(raw) ? raw : {};
  const qh = isPlainObject(src.quietHours) ? src.quietHours : {};
  const ntfy = isPlainObject(src.ntfy) ? src.ntfy : {};
  const tg = isPlainObject(src.telegram) ? src.telegram : {};

  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : defaults.enabled,
    desktopEnabled:
      src.desktopEnabled !== undefined ? Boolean(src.desktopEnabled) : defaults.desktopEnabled,
    inAppEnabled:
      src.inAppEnabled !== undefined ? Boolean(src.inAppEnabled) : defaults.inAppEnabled,
    lmsOffsetsMinutes: sanitizeOffsets(src.lmsOffsetsMinutes, defaults.lmsOffsetsMinutes),
    dkmhOffsetsMinutes: sanitizeOffsets(src.dkmhOffsetsMinutes, defaults.dkmhOffsetsMinutes),
    examOffsetsMinutes: sanitizeOffsets(src.examOffsetsMinutes, defaults.examOffsetsMinutes),
    todayClassesEnabled:
      src.todayClassesEnabled !== undefined
        ? Boolean(src.todayClassesEnabled)
        : defaults.todayClassesEnabled,
    todayClassesTime:
      typeof src.todayClassesTime === 'string' && HHMM_RE.test(src.todayClassesTime)
        ? src.todayClassesTime
        : defaults.todayClassesTime,
    quietHours: {
      enabled: qh.enabled !== undefined ? Boolean(qh.enabled) : defaults.quietHours.enabled,
      start:
        typeof qh.start === 'string' && HHMM_RE.test(qh.start)
          ? qh.start
          : defaults.quietHours.start,
      end:
        typeof qh.end === 'string' && HHMM_RE.test(qh.end)
          ? qh.end
          : defaults.quietHours.end,
    },
    ntfy: {
      enabled: ntfy.enabled !== undefined ? Boolean(ntfy.enabled) : defaults.ntfy.enabled,
      serverUrl:
        typeof ntfy.serverUrl === 'string' && ntfy.serverUrl.trim()
          ? ntfy.serverUrl.trim().replace(/\/+$/, '')
          : defaults.ntfy.serverUrl,
      topic: typeof ntfy.topic === 'string' ? ntfy.topic.trim() : defaults.ntfy.topic,
    },
    telegram: {
      enabled: tg.enabled !== undefined ? Boolean(tg.enabled) : defaults.telegram.enabled,
    },
  };
}

function cleanCourseTitle(rawName) {
  let n = String(rawName || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  n = n.replace(/^Course\s*name\s*:?\s*/i, '').trim();
  if (!n) return '';
  const codeMatch = n.match(/\(([A-Z]{2}\d{4})\)/i);
  if (codeMatch) {
    const firstIdx = n.indexOf(codeMatch[0]);
    const secondIdx = n.indexOf(codeMatch[0], firstIdx + codeMatch[0].length);
    if (secondIdx > firstIdx + 6) {
      const prefixBeforeCode = n.slice(0, firstIdx).trim();
      if (prefixBeforeCode.length >= 4) {
        const dupStart = n.indexOf(prefixBeforeCode, firstIdx + 1);
        if (dupStart > firstIdx) {
          n = n.slice(0, dupStart).trim();
        }
      }
    }
  }
  if (n.length >= 40) {
    const probe = n.slice(0, 22).trim();
    if (probe.length >= 16) {
      const dupIdx = n.indexOf(probe, 22);
      if (dupIdx > 22) {
        n = n.slice(0, dupIdx).trim();
      }
    }
  }
  return n.replace(/\s*(?:\.{3}|…)\s*$/, '').trim();
}

function isNonCreditLmsEntry(item) {
  if (!item || typeof item !== 'object') return true;
  const combined = `${item.shortName || ''} ${item.name || ''}`;
  if (/(?:^|[_\s(])LCN(?:[_\s)]|$)/i.test(combined)) return true;
  if (/lớp\s*chủ\s*nhiệm/i.test(combined)) return true;
  return false;
}

function inferFallbackCredits(code, name, catalog) {
  if (catalog && catalog.credits > 0) return catalog.credits;
  if (/^(PE|MI|SA|SK)\d/i.test(code)) return 0;
  if (/(?:\(lab\)|thí\s*nghiệm|thực\s*hành)/i.test(String(name || ''))) return 1;
  return catalog ? catalog.credits : 0;
}

function normalizeState(raw) {
  const defaults = createDefaultState();
  if (!isPlainObject(raw)) {
    return defaults;
  }

  const profileSrc = isPlainObject(raw.profile) ? raw.profile : {};
  const syncSrc = isPlainObject(raw.syncMeta) ? raw.syncMeta : {};

  // Clean persisted LMS courses first (strip Moodle duplicates & drop LCN)
  const cleanedLmsCourses = [];
  const activeLmsByCode = new Map();
  for (const lc of Array.isArray(raw.lmsCourses) ? raw.lmsCourses : []) {
    if (!lc || typeof lc !== 'object') continue;
    if (isNonCreditLmsEntry(lc)) continue;
    const cleanedName = cleanCourseTitle(lc.name || '');
    const code = normalizeCode(lc.courseCode || lc.code || '');
    const entry = { ...lc, name: cleanedName || lc.name || code, courseCode: code || lc.courseCode || '' };
    cleanedLmsCourses.push(entry);
    if (/^[A-Z]{2}\d{4}$/.test(code) && !activeLmsByCode.has(code)) {
      activeLmsByCode.set(code, entry);
    }
  }

  const normalizedCourses = {};
  if (isPlainObject(raw.courses)) {
    // Process non-canonical keys before canonical uppercase keys so canonical entries win deterministically
    const rawKeys = Object.keys(raw.courses).sort((a, b) => {
      const aCanon = normalizeCode(a) === a ? 1 : 0;
      const bCanon = normalizeCode(b) === b ? 1 : 0;
      if (aCanon !== bCanon) return aCanon - bCanon;
      return a.localeCompare(b);
    });
    for (const rawKey of rawKeys) {
      const val = raw.courses[rawKey];
      const canonicalKey = normalizeCode(rawKey);
      if (!canonicalKey || !isPlainObject(val)) continue;
      const prev = normalizedCourses[canonicalKey] || {};
      const catalog = getCourseByCode(canonicalKey);
      const semTaken = String(val.semesterTaken || val.semester || '').trim();

      // Self-heal pre-v5.2.2 shifted-column poisoned records with no semester & no manual override
      if (!val.manualOverride && !semTaken) {
        const hasRealFailLetter = /^(F|VT|11|13)$/i.test(String(val.letter || '').trim());
        const isZeroedCatalog =
          Number(val.credits) === 0 &&
          catalog &&
          catalog.credits > 0 &&
          (val.status === 'completed' || val.status === 'failed');
        const isCreditsInGradeFail =
          val.status === 'failed' &&
          !hasRealFailLetter &&
          (val.grade10 === 0 || (Number(val.grade4) === 0 && Number(val.credits) === 0));
        if (isZeroedCatalog || isCreditsInGradeFail) {
          const activeLc = activeLmsByCode.get(canonicalKey);
          if (activeLc) {
            normalizedCourses[canonicalKey] = {
              code: canonicalKey,
              name: (catalog && catalog.name) || activeLc.name || canonicalKey,
              credits: inferFallbackCredits(canonicalKey, activeLc.name, catalog),
              status: 'in_progress',
              grade10: null,
              grade4: null,
              letter: '',
              semesterTaken: String(activeLc.semester || '').trim(),
              electiveGroup: catalog ? catalog.electiveGroup : null,
              manualOverride: false,
              updatedAt: val.updatedAt || new Date().toISOString(),
            };
          }
          continue;
        }
      }

      // Heal credits
      let healedCredits = val.credits;
      if (catalog && catalog.credits > 0) {
        if (
          !val.manualOverride ||
          healedCredits == null ||
          Number(healedCredits) <= 0 ||
          !Number.isInteger(Number(healedCredits)) ||
          Number(healedCredits) > 10
        ) {
          healedCredits = catalog.credits;
        }
      } else if (!catalog && !/^(PE|MI|SA|SK)\d/i.test(canonicalKey)) {
        const nm = cleanCourseTitle(val.name || '');
        if ((healedCredits == null || Number(healedCredits) === 0) && /(?:\(lab\)|thí\s*nghiệm|thực\s*hành)/i.test(nm)) {
          healedCredits = 1;
        }
      }

      // Heal noisy/duplicated LMS course names
      let cleanedName = cleanCourseTitle(val.name || '');
      if (
        catalog &&
        catalog.name &&
        !val.manualOverride &&
        (!cleanedName || cleanedName === canonicalKey || /^Course\s*name/i.test(val.name || '') || /_[A-Z0-9]{2,}/.test(cleanedName))
      ) {
        cleanedName = catalog.name;
      }

      normalizedCourses[canonicalKey] = {
        ...prev,
        ...val,
        code: canonicalKey,
        name: cleanedName || (catalog && catalog.name) || canonicalKey,
        credits: healedCredits,
        semesterTaken: semTaken || prev.semesterTaken || '',
      };
    }
  }

  return {
    schemaVersion: 1,
    profile: {
      ...defaults.profile,
      ...profileSrc,
    },
    creditOverrides: normalizeCreditOverrides(raw.creditOverrides),
    courses: normalizedCourses,
    termSummaries: isPlainObject(raw.termSummaries) ? raw.termSummaries : {},
    timetable: Array.isArray(raw.timetable) ? raw.timetable : [],
    exams: Array.isArray(raw.exams) ? raw.exams : [],
    lmsCourses: cleanedLmsCourses,
    deadlines: Array.isArray(raw.deadlines) ? raw.deadlines : [],
    dkmhWindows: Array.isArray(raw.dkmhWindows) ? raw.dkmhWindows : [],
    dkmhSections: Array.isArray(raw.dkmhSections) ? raw.dkmhSections : [],
    summaries: isPlainObject(raw.summaries) ? raw.summaries : {},
    roadmap: isPlainObject(raw.roadmap) ? raw.roadmap : null,
    savedPlans: Array.isArray(raw.savedPlans) ? raw.savedPlans : [],
    reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
    reminderSettings: normalizeReminderSettings(raw.reminderSettings, defaults.reminderSettings),
    firedAlerts: isPlainObject(raw.firedAlerts) ? raw.firedAlerts : {},
    learningProfile: normalizeLearningProfile(raw.learningProfile),
    customRoadmapRules: normalizeRoadmapRules(raw.customRoadmapRules),
    lastSyncAllAt: typeof raw.lastSyncAllAt === 'string' && raw.lastSyncAllAt.trim() ? raw.lastSyncAllAt : null,
    syncMeta: {
      stinfo: {
        ...createDefaultSyncEntry(),
        ...(isPlainObject(syncSrc.stinfo) ? syncSrc.stinfo : {}),
      },
      lms: {
        ...createDefaultSyncEntry(),
        ...(isPlainObject(syncSrc.lms) ? syncSrc.lms : {}),
      },
      dkmh: {
        ...createDefaultSyncEntry(),
        ...(isPlainObject(syncSrc.dkmh) ? syncSrc.dkmh : {}),
      },
      manual: {
        ...createDefaultSyncEntry(),
        ...(isPlainObject(syncSrc.manual) ? syncSrc.manual : {}),
      },
    },
  };
}

function resolveDbPath(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Đường dẫn tệp cơ sở dữ liệu học tập không hợp lệ.');
  }
  const resolved = path.resolve(filePath);
  if (fs.existsSync(resolved)) {
    try {
      if (fs.statSync(resolved).isDirectory()) {
        return path.join(resolved, 'academic-db.json');
      }
    } catch {
      // fall through
    }
  }
  return resolved;
}

function normalizeCourseEntry(code, patch = {}, existing = null, defaultManualOverride = true) {
  const canonicalCode = normalizeCode(code);
  const catalog = getCourseByCode(canonicalCode);
  const base = existing || {
    code: canonicalCode,
    name: catalog ? catalog.name : canonicalCode,
    credits: inferFallbackCredits(canonicalCode, patch.name, catalog),
    status: 'not_started',
    grade10: null,
    grade4: null,
    letter: '',
    semesterTaken: '',
    electiveGroup: catalog ? catalog.electiveGroup : null,
    manualOverride: false,
    updatedAt: null,
  };

  let grade10 = base.grade10;
  let grade10Cleared = false;
  if (patch.grade10 !== undefined) {
    if (patch.grade10 === null || patch.grade10 === '') {
      grade10 = null;
      grade10Cleared = true;
    } else {
      const g10 = Number(patch.grade10);
      if (Number.isFinite(g10) && g10 >= 0 && g10 <= 10) {
        grade10 = Math.round(g10 * 100) / 100;
      }
    }
  }

  let grade4 = base.grade4;
  let letter = base.letter;

  if (grade10Cleared) {
    if (patch.grade4 === undefined) grade4 = null;
    if (patch.letter === undefined) letter = '';
  } else if (patch.grade10 !== undefined && grade10 !== null) {
    const derived = grade10To4AndLetter(grade10);
    grade4 = derived.grade4;
    letter = derived.letter;
  }

  if (patch.letter !== undefined) {
    const trimmed = String(patch.letter || '').trim().toUpperCase();
    letter = trimmed;
    if (patch.grade4 === undefined) {
      const mapped = letterToGrade4(trimmed);
      if (mapped !== null) grade4 = mapped;
    }
  }

  if (patch.grade4 !== undefined) {
    if (patch.grade4 === null || patch.grade4 === '') {
      grade4 = null;
    } else {
      const g4 = Number(patch.grade4);
      if (Number.isFinite(g4) && g4 >= 0 && g4 <= 4) {
        grade4 = Math.round(g4 * 100) / 100;
      }
    }
  }

  let status = base.status;
  if (patch.status !== undefined) {
    const candidate = canonicalCourseStatus(patch.status);
    if (!VALID_COURSE_STATUSES.includes(candidate)) {
      throw new Error(`Trạng thái môn học không hợp lệ: ${patch.status}`);
    }
    status = candidate;
  } else if (
    patch.grade10 !== undefined &&
    grade10 !== null &&
    (status === 'not_started' || status === 'in_progress')
  ) {
    status = grade10 >= 4.0 ? 'completed' : 'failed';
  } else if (
    patch.letter !== undefined &&
    letter &&
    (status === 'not_started' || status === 'in_progress')
  ) {
    status = letter === 'F' ? 'failed' : 'completed';
  }

  const manualOverride =
    patch.manualOverride !== undefined
      ? Boolean(patch.manualOverride)
      : defaultManualOverride;

  let credits = base.credits;
  const hasExplicitCredits =
    patch.credits !== undefined &&
    patch.credits !== null &&
    patch.credits !== '' &&
    Number.isFinite(Number(patch.credits));
  if (hasExplicitCredits) {
    const parsedCredits = Math.max(0, Math.min(15, Math.round(Number(patch.credits))));
    // Never let a spurious auto-sync 0 overwrite a known credit-bearing catalog course,
    // but allow intentional user manual edits (manualOverride === true).
    credits = parsedCredits === 0 && !manualOverride && catalog && catalog.credits > 0 ? catalog.credits : parsedCredits;
  } else if (base.manualOverride && Number.isFinite(Number(base.credits))) {
    credits = Math.max(0, Math.min(15, Math.round(Number(base.credits))));
  } else if (catalog) {
    credits = catalog.credits;
  }

  let name =
    typeof patch.name === 'string' && patch.name.trim()
      ? cleanCourseTitle(patch.name)
      : base.name || (catalog ? catalog.name : canonicalCode);
  if (catalog && catalog.name && !manualOverride && /_[A-Z0-9]{2,}/.test(name)) {
    name = catalog.name;
  }

  const semesterTaken =
    patch.semesterTaken !== undefined
      ? String(patch.semesterTaken || '').trim()
      : patch.semester !== undefined
        ? String(patch.semester || '').trim()
        : base.semesterTaken || '';

  const electiveGroup =
    patch.electiveGroup !== undefined
      ? patch.electiveGroup
      : base.electiveGroup !== undefined
        ? base.electiveGroup
        : catalog
          ? catalog.electiveGroup
          : null;

  return {
    code: canonicalCode,
    name,
    credits,
    status,
    grade10,
    grade4,
    letter,
    semesterTaken,
    electiveGroup,
    manualOverride,
    updatedAt: new Date().toISOString(),
  };
}

function upsertByKey(existingList, incomingList, keyFn, mergeFn) {
  const map = new Map();
  const order = [];

  for (const item of existingList) {
    const key = keyFn(item);
    if (!key) continue;
    map.set(key, item);
    order.push(key);
  }

  let count = 0;
  for (const incoming of incomingList) {
    if (!incoming || typeof incoming !== 'object') continue;
    const key = keyFn(incoming);
    if (!key) continue;
    count += 1;
    if (map.has(key)) {
      map.set(key, mergeFn(map.get(key), incoming));
    } else {
      map.set(key, mergeFn(null, incoming));
      order.push(key);
    }
  }

  return {
    items: order.map((k) => map.get(k)),
    count,
  };
}

function createAcademicStore(filePath) {
  const dbPath = resolveDbPath(filePath);

  function writeState(state) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, dbPath);
    return state;
  }

  function loadState() {
    if (!fs.existsSync(dbPath)) {
      return createDefaultState();
    }
    try {
      const rawText = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Root state must be a JSON object');
      }
      return normalizeState(parsed);
    } catch {
      try {
        fs.copyFileSync(dbPath, `${dbPath}.corrupt-${Date.now()}.bak`);
      } catch {
        // ignore backup failure
      }
      return createDefaultState();
    }
  }

  function getState() {
    return clone(loadState());
  }

  function updateCourseStatus(code, patch = {}) {
    const canonicalCode = normalizeCode(code);
    if (!canonicalCode) {
      throw new Error('Mã môn học không được để trống.');
    }
    const state = loadState();
    const existing = state.courses[canonicalCode] || null;
    state.courses[canonicalCode] = normalizeCourseEntry(
      canonicalCode,
      patch,
      existing,
      true
    );
    writeState(state);
    return clone(state);
  }

  function mergeSyncedData(source, payload = {}) {
    const normalizedSource = String(source || '').trim().toLowerCase();
    if (!VALID_SYNC_SOURCES.includes(normalizedSource)) {
      throw new Error(`Nguồn đồng bộ không hợp lệ: ${source}`);
    }

    const state = loadState();
    const data = payload && typeof payload === 'object' ? payload : {};
    const now = new Date().toISOString();
    let totalProcessed = 0;

    // 1. Profile (merge non-empty fields only)
    if (data.profile && typeof data.profile === 'object') {
      for (const [k, v] of Object.entries(data.profile)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          state.profile[k] = v;
          totalProcessed += 1;
        }
      }
    }

    // 2. Courses (accept array or code-keyed object)
    if (data.courses) {
      const courseEntries = Array.isArray(data.courses)
        ? data.courses
        : Object.entries(data.courses).map(([code, val]) => ({
            code,
            ...(val && typeof val === 'object' ? val : {}),
          }));

      // If this is a semester transcript sync from StInfo (with valid semester tags),
      // remove stale automated records that were previously mis-parsed (e.g. "Chưa rõ HK" / phantom F)
      // while preserving active current-semester LMS/Timetable in_progress courses.
      if (normalizedSource === 'stinfo' && data.replaceStaleTranscript === true) {
        const incomingCodes = new Set(
          courseEntries.map((e) => (e && typeof e === 'object' ? normalizeCode(e.code) : '')).filter(Boolean)
        );
        const activeCurrentCodes = new Set();
        for (const lc of state.lmsCourses || []) {
          const c = normalizeCode(lc && (lc.courseCode || lc.code));
          if (/^[A-Z]{2}\d{4}$/.test(c)) activeCurrentCodes.add(c);
        }
        for (const tt of state.timetable || []) {
          const c = normalizeCode(tt && (tt.courseCode || tt.code));
          if (/^[A-Z]{2}\d{4}$/.test(c)) activeCurrentCodes.add(c);
        }
        if (incomingCodes.size > 0) {
          for (const [oldCode, oldEntry] of Object.entries(state.courses)) {
            if (oldEntry && oldEntry.manualOverride === true) continue;
            if (oldEntry && oldEntry.status === 'in_progress' && activeCurrentCodes.has(oldCode)) continue;
            if (!incomingCodes.has(oldCode)) {
              delete state.courses[oldCode];
            }
          }
        }
      }

      for (const entry of courseEntries) {
        if (!entry || typeof entry !== 'object') continue;
        const code = normalizeCode(entry.code);
        if (!code) continue;
        totalProcessed += 1;

        const existing = state.courses[code] || null;
        if (existing && existing.manualOverride === true && normalizedSource !== 'manual') {
          // Preserve manual override when automated portal sync runs
          continue;
        }

        const isManual = normalizedSource === 'manual';
        const defaultOverride = isManual
          ? entry.manualOverride !== undefined
            ? Boolean(entry.manualOverride)
            : true
          : false;

        state.courses[code] = normalizeCourseEntry(code, entry, existing, defaultOverride);
      }
    }

    // 3. Timetable
    if (Array.isArray(data.timetable)) {
      const res = upsertByKey(
        state.timetable,
        data.timetable,
        (item) => {
          const c = normalizeCode(item.courseCode);
          if (!c) return '';
          return [
            c,
            String(item.group || '').trim().toUpperCase(),
            String(item.day ?? ''),
            String(item.startPeriod ?? ''),
            String(item.endPeriod ?? ''),
            String(item.room || '').trim().toUpperCase(),
          ].join('|');
        },
        (prev, next) => ({
          ...(prev || {}),
          ...next,
          id: (prev && prev.id) || next.id || createId('tt'),
          courseCode: normalizeCode(next.courseCode),
          semester: next.semester || (prev && prev.semester) || '',
          weeks: Array.isArray(next.weeks) && next.weeks.length > 0
            ? next.weeks
            : (prev && Array.isArray(prev.weeks) ? prev.weeks : []),
        })
      );
      state.timetable = res.items;
      totalProcessed += res.count;
    }

    // 4. Exams
    if (Array.isArray(data.exams)) {
      const res = upsertByKey(
        state.exams,
        data.exams,
        (item) => {
          const c = normalizeCode(item.courseCode);
          if (!c) return '';
          return [
            c,
            String(item.examType || '').trim().toUpperCase(),
            String(item.date || '').trim(),
            String(item.startTime || '').trim(),
          ].join('|');
        },
        (prev, next) => ({
          ...(prev || {}),
          ...next,
          id: (prev && prev.id) || next.id || createId('exam'),
          courseCode: normalizeCode(next.courseCode),
        })
      );
      state.exams = res.items;
      totalProcessed += res.count;
    }

    // 2B. Official Term Summaries ("Tích lũy học kỳ" & "Tích lũy chung")
    if (data.termSummaries && isPlainObject(data.termSummaries)) {
      if (normalizedSource === 'stinfo' && data.replaceStaleTranscript === true && Object.keys(data.termSummaries).length > 0) {
        state.termSummaries = { ...data.termSummaries };
      } else {
        state.termSummaries = { ...(state.termSummaries || {}), ...data.termSummaries };
      }
      totalProcessed += Object.keys(data.termSummaries).length;
    }

    // 5. LMS Courses
    if (Array.isArray(data.lmsCourses)) {
      const incomingLms = data.lmsCourses.filter((item) => !isNonCreditLmsEntry(item));
      const baseLms = normalizedSource === 'lms' && data.replaceStaleInProgress === true && incomingLms.length > 0
        ? []
        : state.lmsCourses;
      const res = upsertByKey(
        baseLms,
        incomingLms,
        (item) =>
          String(item.lmsId || '').trim() ||
          normalizeCode(item.courseCode) ||
          String(item.id || '').trim(),
        (prev, next) => ({
          ...(prev || {}),
          ...next,
          id: (prev && prev.id) || next.id || createId('lms'),
          name: cleanCourseTitle(next.name || (prev && prev.name) || ''),
          courseCode: normalizeCode(next.courseCode || (prev && prev.courseCode) || ''),
          updatedAt: now,
        })
      );
      state.lmsCourses = res.items;
      totalProcessed += res.count;

      // If syncing the current-semester BK-LMS dashboard, reset stale automated in_progress
      // courses that are NOT in the current semester back to not_started.
      if (normalizedSource === 'lms' && data.replaceStaleInProgress === true) {
        const activeLmsCodes = new Set(
          incomingLms
            .map((lc) => normalizeCode(lc && (lc.courseCode || lc.code)))
            .filter((c) => /^[A-Z]{2}\d{4}$/.test(c))
        );
        if (activeLmsCodes.size > 0) {
          for (const [oldCode, oldEntry] of Object.entries(state.courses)) {
            if (!oldEntry || oldEntry.manualOverride === true) continue;
            if (oldEntry.status === 'in_progress' && !activeLmsCodes.has(oldCode)) {
              state.courses[oldCode] = { ...oldEntry, status: 'not_started' };
            }
          }
        }
      }

      // Reflect active LMS courses in student's actual course statuses (without overriding completed or manualOverride)
      for (const lc of incomingLms) {
        const code = normalizeCode(lc && (lc.courseCode || lc.code));
        if (!/^[A-Z]{2}\d{4}$/.test(code)) continue;
        const existing = state.courses[code] || null;
        if (existing && (existing.manualOverride || existing.status === 'completed')) continue;
        state.courses[code] = normalizeCourseEntry(
          code,
          {
            name: lc.name || (existing && existing.name),
            status: 'in_progress',
            semester: lc.semester || (existing && existing.semester) || '',
            manualOverride: false,
          },
          existing,
          false
        );
      }
    }

    // Also reflect current timetable courses as in_progress (without overriding completed or manualOverride)
    if (Array.isArray(data.timetable) && data.timetable.length > 0) {
      for (const tt of data.timetable) {
        const code = normalizeCode(tt && (tt.courseCode || tt.code));
        if (!/^[A-Z]{2}\d{4}$/.test(code)) continue;
        const existing = state.courses[code] || null;
        if (existing && (existing.manualOverride || existing.status === 'completed')) continue;
        state.courses[code] = normalizeCourseEntry(
          code,
          {
            name: tt.courseName || tt.name || (existing && existing.name),
            status: 'in_progress',
            semester: tt.semester || (existing && existing.semester) || '',
            manualOverride: false,
          },
          existing,
          false
        );
      }
    }

    // 6. Deadlines (preserve local completed: true, enforce valid 6-char HCMUT courseCode)
    if (Array.isArray(data.deadlines)) {
      const sanitizeDeadlineCode = (rawCode) => {
        const c = normalizeCode(rawCode);
        return /^[A-Z]{2}\d{4}$/.test(c) ? c : '';
      };
      const baseDeadlines = data._replaceLmsDeadlines
        ? (state.deadlines || []).filter((d) => d.source !== 'lms' || d.completed)
        : state.deadlines;
      const res = upsertByKey(
        baseDeadlines,
        data.deadlines,
        (item) => {
          const title = String(item.title || '').trim().toLowerCase();
          if (title) {
            return [
              sanitizeDeadlineCode(item.courseCode),
              title,
              String(item.dueAt || '').trim(),
            ].join('|');
          }
          return item.id ? String(item.id).trim() : '';
        },
        (prev, next) => ({
          ...(prev || {}),
          ...next,
          id: (prev && prev.id) || next.id || createId('dl'),
          courseCode: sanitizeDeadlineCode(next.courseCode || (prev && prev.courseCode) || ''),
          completed: Boolean((prev && prev.completed) || next.completed),
          source: next.source || (prev && prev.source) || normalizedSource,
        })
      );
      state.deadlines = res.items;
      totalProcessed += res.count;
    }

    // 7. ĐKMH Windows
    if (Array.isArray(data.dkmhWindows)) {
      const res = upsertByKey(
        state.dkmhWindows,
        data.dkmhWindows,
        (item) => {
          const title = String(item.title || '').trim().toLowerCase();
          if (title) {
            return [
              String(item.semester || '').trim().toUpperCase(),
              title,
              String(item.startAt || '').trim(),
            ].join('|');
          }
          return item.id ? String(item.id).trim() : '';
        },
        (prev, next) => ({
          ...(prev || {}),
          ...next,
          id: (prev && prev.id) || next.id || createId('win'),
        })
      );
      state.dkmhWindows = res.items;
      totalProcessed += res.count;
    }

    // 8. ĐKMH Sections
    if (Array.isArray(data.dkmhSections)) {
      const res = upsertByKey(
        state.dkmhSections,
        data.dkmhSections,
        (item) => {
          const c = normalizeCode(item.courseCode);
          if (c) {
            return `${c}|${String(item.group || '').trim().toUpperCase()}`;
          }
          return item.id ? String(item.id).trim() : '';
        },
        (prev, next) => ({
          ...(prev || {}),
          ...next,
          id: (prev && prev.id) || next.id || createId('sec'),
          courseCode: normalizeCode(next.courseCode),
        })
      );
      state.dkmhSections = res.items;
      totalProcessed += res.count;
    }

    state.syncMeta[normalizedSource] = {
      lastSyncAt: now,
      status: 'ok',
      count: totalProcessed,
      error: '',
    };

    writeState(state);
    return clone(state);
  }

  function saveCourseSummary(code, summaryObj = {}) {
    const canonicalCode = normalizeCode(code);
    if (!canonicalCode) {
      throw new Error('Mã môn học không được để trống.');
    }
    const state = loadState();
    const prev = state.summaries[canonicalCode] || {};
    state.summaries[canonicalCode] = {
      ...prev,
      ...(summaryObj && typeof summaryObj === 'object' ? summaryObj : {}),
      code: canonicalCode,
      updatedAt: new Date().toISOString(),
    };
    writeState(state);
    return clone(state);
  }

  function saveRoadmap(roadmapObj) {
    const state = loadState();
    state.roadmap = isPlainObject(roadmapObj)
      ? {
          ...roadmapObj,
          updatedAt: new Date().toISOString(),
        }
      : null;
    writeState(state);
    return clone(state);
  }

  function saveDkmhPlan(planObj = {}) {
    if (!isPlainObject(planObj)) {
      throw new Error('Phương án ĐKMH không hợp lệ.');
    }
    const state = loadState();
    const now = new Date().toISOString();
    const id = planObj.id ? String(planObj.id).trim() : createId('plan');
    const idx = state.savedPlans.findIndex((p) => p.id === id);

    if (idx >= 0) {
      state.savedPlans[idx] = {
        ...state.savedPlans[idx],
        ...planObj,
        id,
        updatedAt: now,
      };
    } else {
      state.savedPlans.unshift({
        ...planObj,
        id,
        createdAt: planObj.createdAt || now,
        updatedAt: now,
      });
    }

    writeState(state);
    return clone(state);
  }

  function deleteDkmhPlan(id) {
    const targetId = String(id || '').trim();
    const state = loadState();
    state.savedPlans = state.savedPlans.filter((p) => p.id !== targetId);
    writeState(state);
    return clone(state);
  }

  function upsertReminder(reminder = {}) {
    if (!isPlainObject(reminder)) {
      throw new Error('Dữ liệu nhắc nhở không hợp lệ.');
    }
    const state = loadState();
    const now = new Date().toISOString();
    const id = reminder.id ? String(reminder.id).trim() : createId('rem');
    const idx = state.reminders.findIndex((r) => r.id === id);
    const prev = idx >= 0 ? state.reminders[idx] : null;

    const normalized = {
      ...(prev || {}),
      ...reminder,
      id,
      courseCode:
        reminder.courseCode !== undefined
          ? normalizeCode(reminder.courseCode)
          : prev
            ? prev.courseCode || ''
            : '',
      enabled:
        reminder.enabled !== undefined
          ? Boolean(reminder.enabled)
          : prev
            ? Boolean(prev.enabled)
            : true,
      updatedAt: now,
    };

    if (idx >= 0) {
      state.reminders[idx] = normalized;
    } else {
      normalized.createdAt = reminder.createdAt || now;
      state.reminders.unshift(normalized);
    }

    writeState(state);
    return clone(state);
  }

  function deleteReminder(id) {
    const targetId = String(id || '').trim();
    const state = loadState();
    state.reminders = state.reminders.filter((r) => r.id !== targetId);
    writeState(state);
    return clone(state);
  }

  function updateReminderSettings(patch = {}) {
    const state = loadState();
    const current = state.reminderSettings;
    const p = isPlainObject(patch) ? patch : {};
    const mergedRaw = {
      ...current,
      ...p,
      quietHours: {
        ...current.quietHours,
        ...(isPlainObject(p.quietHours) ? p.quietHours : {}),
      },
      ntfy: {
        ...current.ntfy,
        ...(isPlainObject(p.ntfy) ? p.ntfy : {}),
      },
      telegram: {
        ...current.telegram,
        ...(isPlainObject(p.telegram) ? p.telegram : {}),
      },
    };
    state.reminderSettings = normalizeReminderSettings(
      mergedRaw,
      createDefaultState().reminderSettings
    );
    writeState(state);
    return clone(state);
  }

  function markAlertFired(alertKey, timestamp = new Date().toISOString()) {
    const key = String(alertKey || '').trim();
    if (!key) {
      throw new Error('alertKey không được để trống.');
    }
    const state = loadState();
    state.firedAlerts[key] = timestamp;

    const entries = Object.entries(state.firedAlerts);
    if (entries.length > 2000) {
      entries.sort((a, b) => String(b[1]).localeCompare(String(a[1])));
      state.firedAlerts = Object.fromEntries(entries.slice(0, 1500));
    }

    writeState(state);
    return clone(state);
  }

  function hasAlertFired(alertKey) {
    const key = String(alertKey || '').trim();
    if (!key) return false;
    const state = loadState();
    return Boolean(state.firedAlerts[key]);
  }

  function computeProgressSummary() {
    const state = loadState();
    const courseEntries = Object.values(state.courses || {});

    const completedCodes = new Set();
    const enrolledCodes = new Set();

    let compulsoryCompleted = 0;
    let inProgressCredits = 0;

    let groupARawCompleted = 0;
    let groupAInProgress = 0;
    const groupACourses = [];

    let groupBRawCompleted = 0;
    let groupBInProgress = 0;
    const groupBCourses = [];

    let groupCRawCompleted = 0;
    let groupCInProgress = 0;
    const groupCCourses = [];

    let freeDirectCompleted = 0;
    let freeInProgress = 0;
    const freeCourses = [];

    let gdqpDone = false;
    let pe1Done = false;
    let pe2Done = false;

    let gpa10WeightedSum = 0;
    let gpa10Credits = 0;
    let gpa4WeightedSum = 0;
    let gpa4Credits = 0;
    const countedCompletedCourses = [];
    const countedInProgressCourses = [];
    const seenInProgress = new Set();

    for (const entry of courseEntries) {
      if (!entry || !entry.code) continue;
      const code = normalizeCode(entry.code);
      const catalog = getCourseByCode(code);
      const credits =
        entry.manualOverride && Number.isFinite(Number(entry.credits))
          ? Math.max(0, Math.min(15, Math.round(Number(entry.credits))))
          : catalog
            ? catalog.credits
            : Number.isFinite(Number(entry.credits))
              ? Math.max(0, Number(entry.credits))
              : 0;
      const status = entry.status;

      if (status === 'completed') {
        completedCodes.add(code);
      } else if (status === 'in_progress') {
        enrolledCodes.add(code);
      }

      // Non-credit & non-GPA tracking (PE Thể dục, MI Quốc phòng, SA Sinh hoạt, SK Kỹ năng, 0 TC)
      const isNonGpaCode = /^(PE|MI|SA|SK)\d/i.test(code);
      if (credits <= 0 || isNonGpaCode || (catalog && catalog.category === 'non_credit')) {
        if (status === 'completed') {
          if (GDQP_SET.has(code) || /^MI\d/i.test(code)) gdqpDone = true;
          if (PE1_SET.has(code)) pe1Done = true;
          if (PE2_SET.has(code)) pe2Done = true;
        }
        continue;
      }

      const displayName = (catalog && catalog.name) || entry.name || code;

      if (status === 'in_progress') {
        inProgressCredits += credits;
        seenInProgress.add(code);
        countedInProgressCourses.push({
          code,
          name: displayName,
          credits,
          source: entry.manualOverride ? 'manual' : 'lms',
        });
      }

      // Classify credit-bearing course into Compulsory vs Group A/B/C vs Free
      if (catalog && catalog.category === 'compulsory') {
        if (status === 'completed') {
          compulsoryCompleted += credits;
          countedCompletedCourses.push({ code, name: displayName, credits, bucket: 'compulsory' });
        }
      } else if (GROUP_A_SET.has(code)) {
        if (status === 'completed') {
          groupARawCompleted += credits;
          groupACourses.push(code);
          countedCompletedCourses.push({ code, name: displayName, credits, bucket: 'groupA' });
        } else if (status === 'in_progress') {
          groupAInProgress += credits;
        }
      } else if (GROUP_B_SET.has(code)) {
        if (status === 'completed') {
          groupBRawCompleted += credits;
          groupBCourses.push(code);
          countedCompletedCourses.push({ code, name: displayName, credits, bucket: 'groupB' });
        } else if (status === 'in_progress') {
          groupBInProgress += credits;
        }
      } else if (GROUP_C_SET.has(code)) {
        if (status === 'completed') {
          groupCRawCompleted += credits;
          groupCCourses.push(code);
          countedCompletedCourses.push({ code, name: displayName, credits, bucket: 'groupC' });
        } else if (status === 'in_progress') {
          groupCInProgress += credits;
        }
      } else {
        // Explicit free elective or non-curriculum credit-bearing course
        if (status === 'completed') {
          freeDirectCompleted += credits;
          freeCourses.push(code);
          countedCompletedCourses.push({ code, name: displayName, credits, bucket: 'free' });
        } else if (status === 'in_progress') {
          freeInProgress += credits;
        }
      }

      // Weighted GPA calculation across completed credit-bearing courses
      if (status === 'completed') {
        const g10 =
          entry.grade10 !== null && entry.grade10 !== undefined && entry.grade10 !== ''
            ? Number(entry.grade10)
            : NaN;
        if (Number.isFinite(g10) && g10 >= 0 && g10 <= 10) {
          gpa10WeightedSum += g10 * credits;
          gpa10Credits += credits;
        }

        let g4 =
          entry.grade4 !== null && entry.grade4 !== undefined && entry.grade4 !== ''
            ? Number(entry.grade4)
            : NaN;
        if (!Number.isFinite(g4)) {
          if (Number.isFinite(g10) && g10 >= 0 && g10 <= 10) {
            g4 = grade10To4AndLetter(g10).grade4;
          } else if (entry.letter) {
            const mapped = letterToGrade4(entry.letter);
            if (mapped !== null) g4 = mapped;
          }
        }
        if (Number.isFinite(g4) && g4 >= 0 && g4 <= 4) {
          gpa4WeightedSum += g4 * credits;
          gpa4Credits += credits;
        }
      }
    }

    // Reconcile active LMS & Timetable courses that may not yet have an entry in state.courses
    const extraInProgressSources = [
      ...(Array.isArray(state.lmsCourses) ? state.lmsCourses.map((x) => ({ code: x && (x.courseCode || x.code), name: x && x.name, source: 'lms' })) : []),
      ...(Array.isArray(state.timetable) ? state.timetable.map((x) => ({ code: x && (x.courseCode || x.code), name: x && (x.courseName || x.name), source: 'timetable' })) : []),
    ];
    for (const item of extraInProgressSources) {
      const code = normalizeCode(item.code);
      if (!/^[A-Z]{2}\d{4}$/.test(code)) continue;
      if (completedCodes.has(code) || seenInProgress.has(code)) continue;
      const existingCourse = state.courses && state.courses[code];
      if (existingCourse && existingCourse.manualOverride === true && existingCourse.status !== 'in_progress') continue;
      if (/^(PE|MI|SA|SK)\d/i.test(code)) continue;
      const catalog = getCourseByCode(code);
      if (catalog && (catalog.category === 'non_credit' || catalog.credits <= 0)) continue;
      const credits = catalog ? catalog.credits : 3;
      if (credits <= 0) continue;
      enrolledCodes.add(code);
      seenInProgress.add(code);
      inProgressCredits += credits;
      countedInProgressCourses.push({
        code,
        name: (catalog && catalog.name) || item.name || code,
        credits,
        source: item.source,
      });
    }

    const reqA = ELECTIVE_RULES.groupA.requiredCredits; // 9
    const reqB = ELECTIVE_RULES.groupB.requiredCredits; // 3
    const reqC = ELECTIVE_RULES.groupC.requiredCredits; // 3
    const reqFree = ELECTIVE_RULES.free.requiredCredits; // 9

    const groupACounted = Math.min(groupARawCompleted, reqA);
    const groupBCounted = Math.min(groupBRawCompleted, reqB);
    const groupCCounted = Math.min(groupCRawCompleted, reqC);

    const overflowA = Math.max(0, groupARawCompleted - reqA);
    const overflowB = Math.max(0, groupBRawCompleted - reqB);
    const overflowC = Math.max(0, groupCRawCompleted - reqC);
    const overflowCredits = overflowA + overflowB + overflowC;

    const freeRawCompleted = freeDirectCompleted + overflowCredits;
    const freeCounted = Math.min(freeRawCompleted, reqFree);

    const creditOverrides = normalizeCreditOverrides(state.creditOverrides);
    const totalRequired = creditOverrides.targetCredits;
    const calculatedCompletedCredits =
      compulsoryCompleted + groupACounted + groupBCounted + groupCCounted + freeCounted;
    const officialCredits =
      state.profile &&
      state.profile.completedCredits !== null &&
      state.profile.completedCredits !== undefined &&
      Number.isFinite(Number(state.profile.completedCredits)) &&
      Number(state.profile.completedCredits) > 0
        ? Math.round(Number(state.profile.completedCredits))
        : null;
    const autoCompletedCredits = officialCredits !== null ? officialCredits : calculatedCompletedCredits;
    const completedCredits =
      creditOverrides.manualCompletedCredits !== null
        ? creditOverrides.manualCompletedCredits
        : Math.max(0, autoCompletedCredits + creditOverrides.completedAdjustment);
    const remainingCredits = Math.max(0, totalRequired - completedCredits);

    const gpa10 =
      gpa10Credits > 0 ? Math.round((gpa10WeightedSum / gpa10Credits) * 100) / 100 : null;
    const computedGpa4 =
      gpa4Credits > 0 ? Math.round((gpa4WeightedSum / gpa4Credits) * 100) / 100 : null;
    const officialGpa4 =
      state.profile &&
      state.profile.gpa4 !== null &&
      state.profile.gpa4 !== undefined &&
      Number.isFinite(Number(state.profile.gpa4)) &&
      Number(state.profile.gpa4) > 0 &&
      Number(state.profile.gpa4) <= 4
        ? Math.round(Number(state.profile.gpa4) * 100) / 100
        : null;
    const gpa4 = officialGpa4 !== null ? officialGpa4 : computedGpa4;

    // Bottleneck courses among uncompleted curriculum courses
    const bottleneckCourses = [];
    for (const course of COURSES) {
      if (completedCodes.has(course.code)) continue;
      const score = computeBottleneckScore(course.code, completedCodes);
      if (score <= 0) continue;

      const elig = evaluateEligibility(course.code, completedCodes, enrolledCodes);
      const downstream = getDownstreamDependents(course.code);
      const remainingDownstream = downstream.transitive.filter((c) => !completedCodes.has(c));

      bottleneckCourses.push({
        code: course.code,
        name: course.name,
        semester: course.semester,
        credits: course.credits,
        score,
        eligible: elig.eligible,
        blockedByTQ: elig.blockedByTQ,
        missingSHT: elig.missingSHT,
        blocksCapstone: downstream.blocksCapstone,
        downstreamCount: remainingDownstream.length,
      });
    }

    bottleneckCourses.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const orderA = SEMESTER_ORDER.get(a.semester) || 99;
      const orderB = SEMESTER_ORDER.get(b.semester) || 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.code.localeCompare(b.code);
    });

    return {
      completedCredits,
      autoCompletedCredits,
      calculatedCompletedCredits,
      officialCompletedCredits: officialCredits,
      creditOverrides,
      inProgressCredits,
      remainingCredits,
      totalRequired,
      countedCompletedCourses,
      countedInProgressCourses,
      gpa10,
      gpa4,
      electiveProgress: {
        groupA: {
          required: reqA,
          completed: groupACounted,
          rawCompleted: groupARawCompleted,
          inProgress: groupAInProgress,
          remaining: Math.max(0, reqA - groupACounted),
          courses: groupACourses,
        },
        groupB: {
          required: reqB,
          completed: groupBCounted,
          rawCompleted: groupBRawCompleted,
          inProgress: groupBInProgress,
          remaining: Math.max(0, reqB - groupBCounted),
          courses: groupBCourses,
        },
        groupC: {
          required: reqC,
          completed: groupCCounted,
          rawCompleted: groupCRawCompleted,
          inProgress: groupCInProgress,
          remaining: Math.max(0, reqC - groupCCounted),
          courses: groupCCourses,
        },
        free: {
          required: reqFree,
          completed: freeCounted,
          rawCompleted: freeRawCompleted,
          overflowCredits,
          inProgress: freeInProgress,
          remaining: Math.max(0, reqFree - freeCounted),
          courses: freeCourses,
        },
      },
      nonCreditProgress: {
        gdqpDone,
        pe1Done,
        pe2Done,
      },
      bottleneckCourses: bottleneckCourses.slice(0, 10),
    };
  }

  function updateLearningProfile(patch = {}) {
    const state = loadState();
    state.learningProfile = normalizeLearningProfile({
      ...(state.learningProfile || {}),
      ...(isPlainObject(patch) ? patch : {}),
    });
    writeState(state);
    return clone(state.learningProfile);
  }

  function updateCustomRoadmapRules(patch = {}) {
    const state = loadState();
    const current = normalizeRoadmapRules(state.customRoadmapRules);
    const next = { ...current };
    if (isPlainObject(patch)) {
      if (patch.resetLayout) {
        next.pinnedCourses = {};
        next.unscheduledCodes = [];
        next.removedSemesters = [];
      }
      if (patch.pinnedCourses !== undefined) {
        next.pinnedCourses = patch.pinnedCourses;
      }
      if (patch.pinCourse && typeof patch.pinCourse === 'object') {
        const code = normalizeCode(patch.pinCourse.code);
        const sem = String(patch.pinCourse.semester || '').trim();
        if (code) {
          next.pinnedCourses = { ...next.pinnedCourses };
          if (sem) {
            next.pinnedCourses[code] = sem;
            next.unscheduledCodes = (next.unscheduledCodes || []).filter((c) => c !== code);
          } else {
            delete next.pinnedCourses[code];
          }
        }
      }
      if (patch.unscheduleCourse) {
        const code = normalizeCode(patch.unscheduleCourse);
        if (code) {
          next.pinnedCourses = { ...next.pinnedCourses };
          delete next.pinnedCourses[code];
          const uSet = new Set(next.unscheduledCodes || []);
          uSet.add(code);
          next.unscheduledCodes = Array.from(uSet);
        }
      }
      if (patch.unscheduledCodes !== undefined) next.unscheduledCodes = patch.unscheduledCodes;
      if (patch.addExtraSemester) {
        const sem = String(patch.addExtraSemester || '').trim();
        if (sem) {
          const baseId = sem.toUpperCase().slice(0, 5);
          next.extraSemesters = [...(next.extraSemesters || []), sem];
          next.removedSemesters = (next.removedSemesters || []).filter(
            (s) => s.toUpperCase() !== sem.toUpperCase() && s.toUpperCase().slice(0, 5) !== baseId
          );
        }
      }
      if (patch.removeSemester) {
        const sem = String(patch.removeSemester || '').trim();
        if (sem) {
          const semUp = sem.toUpperCase();
          const baseId = semUp.slice(0, 5);
          next.extraSemesters = (next.extraSemesters || []).filter(
            (s) => s.toUpperCase() !== semUp && s.toUpperCase().slice(0, 5) !== baseId
          );
          next.removedSemesters = [...(next.removedSemesters || []), sem];
        }
      }
      if (patch.extraSemesters !== undefined) next.extraSemesters = patch.extraSemesters;
      if (patch.removedSemesters !== undefined) next.removedSemesters = patch.removedSemesters;
      if (patch.priorityNextTerm !== undefined) next.priorityNextTerm = patch.priorityNextTerm;
      if (patch.excludedCodes !== undefined) next.excludedCodes = patch.excludedCodes;
      if (patch.retakeCodes !== undefined) next.retakeCodes = patch.retakeCodes;
      if (patch.toggleRetakeCode) {
        const code = normalizeCode(patch.toggleRetakeCode);
        if (code) {
          const set = new Set(next.retakeCodes);
          if (set.has(code)) set.delete(code);
          else set.add(code);
          next.retakeCodes = Array.from(set);
        }
      }
      if (patch.customCourses !== undefined) next.customCourses = patch.customCourses;
    }
    state.customRoadmapRules = normalizeRoadmapRules(next);
    writeState(state);
    return clone(state.customRoadmapRules);
  }

  function addCustomCourse(course = {}) {
    const code = normalizeCode(course.code);
    if (!code) throw new Error('Mã môn học không được để trống.');
    const state = loadState();
    const current = normalizeRoadmapRules(state.customRoadmapRules);
    const filtered = current.customCourses.filter((c) => c.code !== code);
    filtered.push({
      code,
      name: String(course.name || code).trim(),
      credits: Number(course.credits ?? 3),
      targetSemester: String(course.targetSemester || '').trim(),
    });
    state.customRoadmapRules = normalizeRoadmapRules({ ...current, customCourses: filtered });
    writeState(state);
    return clone(state.customRoadmapRules);
  }

  function removeCustomCourse(code) {
    const norm = normalizeCode(code);
    const state = loadState();
    const current = normalizeRoadmapRules(state.customRoadmapRules);
    const nextPinned = { ...current.pinnedCourses };
    delete nextPinned[norm];
    state.customRoadmapRules = normalizeRoadmapRules({
      ...current,
      pinnedCourses: nextPinned,
      customCourses: current.customCourses.filter((c) => c.code !== norm),
    });
    writeState(state);
    return clone(state.customRoadmapRules);
  }

  function setSyncAllTimestamp(ts = new Date().toISOString()) {
    const state = loadState();
    state.lastSyncAllAt = typeof ts === 'string' && ts.trim() ? ts : new Date().toISOString();
    writeState(state);
    return state.lastSyncAllAt;
  }

  function clearDeadlines(mode = 'past') {
    const state = loadState();
    const nowMs = Date.now();
    if (mode === 'all') {
      state.deadlines = [];
    } else {
      state.deadlines = (state.deadlines || []).filter((d) => {
        if (!d || !d.dueAt) return false;
        const ms = new Date(d.dueAt).getTime();
        if (Number.isNaN(ms)) return false;
        return ms >= nowMs && !d.completed;
      });
    }
    writeState(state);
    return clone(state.deadlines);
  }

  function resetSyncedAcademicData() {
    const state = loadState();
    state.courses = {};
    state.lmsCourses = [];
    state.timetable = [];
    state.exams = [];
    state.termSummaries = {};
    if (state.profile && typeof state.profile === 'object') {
      state.profile.gpa4 = null;
      state.profile.gpa10 = null;
      state.profile.completedCredits = null;
    }
    writeState(state);
    return clone(state);
  }

  function updateCreditOverrides(patch = {}) {
    const state = loadState();
    if (patch && patch.reset) {
      state.creditOverrides = normalizeCreditOverrides(null);
    } else {
      state.creditOverrides = normalizeCreditOverrides({
        ...(state.creditOverrides || {}),
        ...(isPlainObject(patch) ? patch : {}),
      });
    }
    writeState(state);
    return clone(state);
  }

  return {
    filePath: dbPath,
    getState,
    mergeSyncedData,
    updateCourseStatus,
    updateCreditOverrides,
    resetSyncedAcademicData,
    saveCourseSummary,
    saveRoadmap,
    saveDkmhPlan,
    deleteDkmhPlan,
    upsertReminder,
    deleteReminder,
    updateReminderSettings,
    markAlertFired,
    hasAlertFired,
    computeProgressSummary,
    updateLearningProfile,
    updateCustomRoadmapRules,
    addCustomCourse,
    removeCustomCourse,
    setSyncAllTimestamp,
    clearDeadlines,
  };
}

module.exports = {
  createAcademicStore,
  createDefaultState,
  grade10To4AndLetter,
  letterToGrade4,
  VALID_COURSE_STATUSES,
  VALID_SYNC_SOURCES,
};
