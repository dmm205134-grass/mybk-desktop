'use strict';

/**
 * Personalized Learning Style Analyzer, Interactive GPA Series & 3-Mode Roadmap Engine (v4.3.0)
 *
 * 1. Strict HCMUT semester parser (`HK201..HK353`, term 1/2/3) — eliminates bogus labels like HK801.
 * 2. Rich per-semester & cumulative GPA 4.0 / 10.0 chart data + per-term course breakdowns.
 * 3. Three Roadmap modes:
 *    - 'ai'         : Balanced 14-18 TC/main term personalized optimizer (SHT co-scheduling + bottlenecks)
 *    - 'curriculum' : Follows official TKVM K2024 semester grouping mapped onto upcoming terms
 *    - 'manual'     : Blank drag-and-drop sandbox (only user-pinned courses in terms; all others in Dock)
 * 4. Custom Summer terms (`extraSemesters`), `startSemester`, 2-way Drag-and-Drop (`unscheduledCodes`),
 *    and complete Official Electives Catalog (Group A / B / C / Free) with live credit progress.
 */

const {
  COURSES,
  CAREER_TRACKS,
  ELECTIVE_RULES,
  getCourseByCode,
  evaluateEligibility,
  computeBottleneckScore,
} = require('./curriculum-data');

const DEFAULT_LEARNING_PROFILE = Object.freeze({
  roadmapMode: 'ai', // 'ai' | 'curriculum' | 'manual'
  startSemester: '', // e.g. 'HK252' (empty = auto-detect from valid synced semesters)
  targetCreditsMainTerm: 16,
  enableSummerTerm: false,
  targetCreditsSummer: 6,
  genEdStrategy: 'flexible', // 'defer' | 'spread' | 'early' | 'flexible'
  graduationGoal: 'standard', // 'standard' | 'early' | 'high_gpa'
  maxHeavyPerTerm: 2,
  autoSyncOnStartup: false,
  customNotes: '',
});

const DEFAULT_ROADMAP_RULES = Object.freeze({
  pinnedCourses: {}, // { [COURSE_CODE]: 'HK252' | 'HK253 (Hè)' | ... }
  unscheduledCodes: [], // courses dragged out of roadmap into the bottom Dock
  extraSemesters: [], // user-added summer or extra semesters, e.g. ['HK253 (Hè)', 'HK263 (Hè)']
  removedSemesters: [], // user-removed empty semesters
  priorityNextTerm: [], // string[]
  excludedCodes: [], // string[]
  retakeCodes: [], // string[]
  customCourses: [], // [{ code, name, credits, targetSemester }]
});

const VALID_ROADMAP_MODES = new Set(['ai', 'curriculum', 'manual']);
const VALID_GEN_ED_STRATEGIES = new Set(['defer', 'spread', 'early', 'flexible']);
const VALID_GRADUATION_GOALS = new Set(['standard', 'early', 'high_gpa']);

const DOMAIN_LABELS = {
  math_science: 'Toán & Khoa học cơ bản',
  digital_ic: 'Vi mạch số, RTL & SoC',
  analog_ee: 'Điện tử, Mạch & Analog/RF',
  cs_embedded: 'Lập trình & Hệ thống nhúng',
  labs_projects: 'Thí nghiệm & Đồ án',
  general_ed: 'Đại cương, Chính trị & Kỹ năng',
  other: 'Môn ngoài khung / Tự chọn tự do',
};

function normalizeCode(code) {
  return String(code || '').trim().toUpperCase();
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Strictly parses a valid HCMUT semester tag (2020–2035, term 1/2/3).
 * Returns { year: 25, term: 2, id: 'HK252', label: 'HK252' | 'HK253 (Hè)', sortKey: 252, isSummer: false } or null.
 */
function isNonGpaCourse(code, courseObj) {
  const norm = normalizeCode(code || (courseObj && courseObj.code));
  if (!norm) return true;
  if (/^(PE|MI|SA|SK)\d/i.test(norm)) return true;
  const cat = getCourseByCode(norm);
  if (cat && (cat.category === 'non_credit' || Number(cat.credits || 0) <= 0)) return true;
  if (courseObj && Number(courseObj.credits || 0) <= 0) return true;
  return false;
}

function parseValidHcmutSemester(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return null;

  let year = null;
  let term = null;

  // Match explicit HK252, HK253 (Hè), 252, 20252, or Vietnamese "Học kỳ 1 năm học 2024 - 2025"
  const mHk = s.match(/(?:^|[^A-Z0-9])HK\s*(2\d|3[0-5])([123])(?=$|[^0-9])/);
  if (mHk) {
    year = Number(mHk[1]);
    term = Number(mHk[2]);
  } else {
    const mBare = s.match(/^(2\d|3[0-5])([123])(?:\s*\(H[ÈE]\))?$/);
    if (mBare) {
      year = Number(mBare[1]);
      term = Number(mBare[2]);
    } else {
      const mFull = s.match(/(?:^|[^0-9])(20[2-3]\d)([123])(?=$|[^0-9])/);
      if (mFull) {
        year = Number(mFull[1]) - 2000;
        term = Number(mFull[2]);
      } else {
        const folded = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const mVn = folded.match(/(?:HOC\s*KY|HK|SEMESTER)\s*(?:\(\s*SEMESTER\s*\)\s*)?([123]|HE|SUMMER)\s*(?:NAM\s*HOC\s*)?[-/(\s]*(20[2-3]\d)\s*[-–/]\s*(20[2-3]\d)\)?/);
        if (mVn) {
          year = Number(mVn[2]) - 2000;
          term = (mVn[1] === 'HE' || mVn[1] === 'SUMMER') ? 3 : Number(mVn[1]);
        } else {
          const mYf = folded.match(/(20[2-3]\d)\s*[-–/]\s*(20[2-3]\d)\s*[-/(\s]*(?:HOC\s*KY|HK)\s*([123]|HE|SUMMER)\b/);
          if (mYf) {
            year = Number(mYf[1]) - 2000;
            term = (mYf[3] === 'HE' || mYf[3] === 'SUMMER') ? 3 : Number(mYf[3]);
          }
        }
      }
    }
  }

  if (year == null || term == null || year < 20 || year > 35 || term < 1 || term > 3) {
    return null;
  }

  const id = `HK${year}${term}`;
  const isSummer = term === 3;
  return {
    year,
    term,
    id,
    label: isSummer ? `${id} (Hè)` : id,
    sortKey: year * 10 + term,
    isSummer,
  };
}

function resolveTrack(trackId) {
  const id = String(trackId || 'balanced').trim();
  if (Array.isArray(CAREER_TRACKS)) {
    return CAREER_TRACKS.find((t) => t && t.id === id) || CAREER_TRACKS[0] || { id: 'balanced', label: 'Cân bằng' };
  }
  if (CAREER_TRACKS && typeof CAREER_TRACKS === 'object') {
    return CAREER_TRACKS[id] || CAREER_TRACKS.balanced || Object.values(CAREER_TRACKS)[0] || { id: 'balanced', label: 'Cân bằng' };
  }
  return { id: 'balanced', label: 'Cân bằng' };
}

function normalizeLearningProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const parsedStart = parseValidHcmutSemester(src.startSemester);
  return {
    roadmapMode: VALID_ROADMAP_MODES.has(src.roadmapMode)
      ? src.roadmapMode
      : DEFAULT_LEARNING_PROFILE.roadmapMode,
    startSemester: parsedStart ? parsedStart.id : '',
    targetCreditsMainTerm: clampInt(src.targetCreditsMainTerm, 10, 24, DEFAULT_LEARNING_PROFILE.targetCreditsMainTerm),
    enableSummerTerm: src.enableSummerTerm !== undefined ? Boolean(src.enableSummerTerm) : DEFAULT_LEARNING_PROFILE.enableSummerTerm,
    targetCreditsSummer: clampInt(src.targetCreditsSummer, 2, 12, DEFAULT_LEARNING_PROFILE.targetCreditsSummer),
    genEdStrategy: VALID_GEN_ED_STRATEGIES.has(src.genEdStrategy)
      ? src.genEdStrategy
      : DEFAULT_LEARNING_PROFILE.genEdStrategy,
    graduationGoal: VALID_GRADUATION_GOALS.has(src.graduationGoal)
      ? src.graduationGoal
      : DEFAULT_LEARNING_PROFILE.graduationGoal,
    maxHeavyPerTerm: clampInt(src.maxHeavyPerTerm, 1, 5, DEFAULT_LEARNING_PROFILE.maxHeavyPerTerm),
    autoSyncOnStartup: src.autoSyncOnStartup !== undefined ? Boolean(src.autoSyncOnStartup) : DEFAULT_LEARNING_PROFILE.autoSyncOnStartup,
    customNotes: typeof src.customNotes === 'string' ? src.customNotes.trim().slice(0, 1000) : '',
  };
}

function normalizeRoadmapRules(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pinnedCourses = {};
  if (src.pinnedCourses && typeof src.pinnedCourses === 'object') {
    for (const [k, v] of Object.entries(src.pinnedCourses)) {
      const code = normalizeCode(k);
      const rawSem = String(v || '').trim();
      if (!code || !rawSem) continue;
      // Clean up legacy bogus HK8xx pins from earlier buggy semester parser
      if (/^HK[789]\d{2}/i.test(rawSem)) continue;
      const parsed = parseValidHcmutSemester(rawSem);
      pinnedCourses[code] = parsed ? parsed.label : rawSem;
    }
  }
  const uniqCodes = (arr) =>
    Array.from(new Set((Array.isArray(arr) ? arr : []).map(normalizeCode).filter(Boolean)));

  const normalizeSemList = (arr) => {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(arr) ? arr : []) {
      const parsed = parseValidHcmutSemester(item);
      const lbl = parsed ? parsed.label : String(item || '').trim();
      if (!lbl || /^HK[789]\d{2}/i.test(lbl)) continue;
      const key = lbl.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(lbl);
      }
    }
    return out;
  };

  const customCourses = [];
  const seenCustom = new Set();
  for (const item of Array.isArray(src.customCourses) ? src.customCourses : []) {
    if (!item || typeof item !== 'object') continue;
    const code = normalizeCode(item.code);
    if (!code || seenCustom.has(code)) continue;
    seenCustom.add(code);
    const parsedSem = parseValidHcmutSemester(item.targetSemester);
    customCourses.push({
      code,
      name: String(item.name || code).trim().slice(0, 120),
      credits: clampInt(item.credits, 0, 10, 3),
      targetSemester: parsedSem ? parsedSem.label : String(item.targetSemester || '').trim(),
    });
  }

  return {
    pinnedCourses,
    unscheduledCodes: uniqCodes(src.unscheduledCodes),
    extraSemesters: normalizeSemList(src.extraSemesters),
    removedSemesters: normalizeSemList(src.removedSemesters),
    priorityNextTerm: uniqCodes(src.priorityNextTerm),
    excludedCodes: uniqCodes(src.excludedCodes),
    retakeCodes: uniqCodes(src.retakeCodes),
    customCourses,
  };
}

function isSummerSemesterTag(semTag) {
  const parsed = parseValidHcmutSemester(semTag);
  if (parsed) return parsed.isSummer;
  const s = String(semTag || '').trim().toUpperCase();
  return /HÈ|HE\b|SUMMER/.test(s);
}

function parseSemesterSortKey(semTag) {
  const parsed = parseValidHcmutSemester(semTag);
  return parsed ? parsed.sortKey : 0;
}

function isGenEdOrPolitics(course) {
  const code = normalizeCode(course && course.code);
  if (!code) return false;
  if (/^(SP|MI|PE|LA|IM|EN|ME)\d/.test(code)) return true;
  const cat = String((course && course.category) || '').toLowerCase();
  return /đại cương|chính trị|thể chất|quốc phòng|ngoại ngữ|quản lý|kỹ năng/.test(cat);
}

function isHeavyCourse(course) {
  if (!course) return false;
  const code = normalizeCode(course.code);
  const name = String(course.name || '').toLowerCase();
  const credits = Number(course.credits || 0);
  if (/đồ án|luận văn|thực tập tốt nghiệp|capstone|thesis/.test(name)) return true;
  if (/^EE(3201|3203|3205|3207|3209|3211|4201|4203|4205|4299|4345|4349)/.test(code)) return true;
  if (credits >= 4 && !isGenEdOrPolitics(course)) return true;
  return false;
}

function classifyCourseDomain(course) {
  const code = normalizeCode(course && course.code);
  const name = String((course && course.name) || '').toLowerCase();
  if (!code) return 'other';
  if (/thí nghiệm|thực hành|đồ án|luận văn|lab|project/.test(name)) return 'labs_projects';
  if (isGenEdOrPolitics(course)) return 'general_ed';
  if (/^(MT|PH|CH)\d/.test(code)) return 'math_science';
  if (/^(CO|CS)\d/.test(code) || /nhúng|embedded|vi xử lý|lập trình|python|c\+\+/.test(name)) return 'cs_embedded';
  if (/^EE32\d{2}|^EE42\d{2}|^EE43\d{2}/.test(code) || /vi mạch|vlsi|verilog|rtl|fpga|soc|ic\b|cmos|digital/.test(name)) {
    return 'digital_ic';
  }
  if (/^EE\d/.test(code)) return 'analog_ee';
  return 'other';
}

function grade10To4Fallback(g10) {
  if (typeof g10 !== 'number' || !Number.isFinite(g10)) return null;
  if (g10 >= 8.5) return 4.0;
  if (g10 >= 8.0) return 3.5;
  if (g10 >= 7.0) return 3.0;
  if (g10 >= 6.5) return 2.5;
  if (g10 >= 5.5) return 2.0;
  if (g10 >= 5.0) return 1.5;
  if (g10 >= 4.0) return 1.0;
  return 0.0;
}

function collectEffectiveStatuses(academicState = {}) {
  const coursesMap = academicState.courses && typeof academicState.courses === 'object'
    ? academicState.courses
    : {};
  const completedSet = new Set();
  const inProgressSet = new Set();
  let latestSemTag = '';
  let latestSortKey = 0;

  const trackLatest = (rawSem) => {
    const parsed = parseValidHcmutSemester(rawSem);
    if (parsed && parsed.sortKey > latestSortKey) {
      latestSortKey = parsed.sortKey;
      latestSemTag = parsed.id;
    }
  };

  for (const [code, entry] of Object.entries(coursesMap)) {
    const norm = normalizeCode(code);
    if (!entry || typeof entry !== 'object') continue;
    if (entry.status === 'completed') completedSet.add(norm);
    else if (entry.status === 'in_progress') inProgressSet.add(norm);
    trackLatest(entry.semesterTaken || entry.semester);
  }

  for (const lc of Array.isArray(academicState.lmsCourses) ? academicState.lmsCourses : []) {
    const code = normalizeCode(lc && (lc.courseCode || lc.code));
    if (/^[A-Z]{2}\d{4}$/.test(code) && !completedSet.has(code)) {
      inProgressSet.add(code);
    }
    trackLatest(lc && lc.semester);
  }

  for (const tt of Array.isArray(academicState.timetable) ? academicState.timetable : []) {
    const code = normalizeCode(tt && (tt.courseCode || tt.code));
    if (/^[A-Z]{2}\d{4}$/.test(code) && !completedSet.has(code)) {
      inProgressSet.add(code);
    }
    trackLatest(tt && tt.semester);
  }

  return { completedSet, inProgressSet, latestSemTag };
}

function analyzeLearningStyle(academicState = {}) {
  const coursesMap = academicState.courses && typeof academicState.courses === 'object'
    ? academicState.courses
    : {};
  const entries = Object.values(coursesMap).filter((c) => c && typeof c === 'object');

  const completed = entries.filter((c) => c.status === 'completed');
  const failed = entries.filter(
    (c) =>
      c.status === 'failed' &&
      !(!c.semesterTaken && !c.semester && !c.manualOverride)
  );
  const { completedSet, inProgressSet } = collectEffectiveStatuses(academicState);

  const officialTerms = academicState.termSummaries && typeof academicState.termSummaries === 'object'
    ? academicState.termSummaries
    : {};

  const creditsByTerm = new Map();
  const termBuckets = new Map();
  const detectedSummerTerms = [];
  const unassignedGpaCourses = [];

  // Seed termBuckets from official MyBK termSummaries so terms with official GPA always appear
  for (const [semKey, summary] of Object.entries(officialTerms)) {
    if (!summary || typeof summary !== 'object') continue;
    const parsed = parseValidHcmutSemester(summary.semester || semKey);
    if (!parsed) continue;
    if (parsed.isSummer && !detectedSummerTerms.includes(parsed.id)) {
      detectedSummerTerms.push(parsed.id);
    }
    if (!termBuckets.has(parsed.id)) {
      termBuckets.set(parsed.id, {
        semester: parsed.id,
        label: parsed.label,
        sortKey: parsed.sortKey,
        isSummer: parsed.isSummer,
        sum10: 0,
        sum4: 0,
        gpaCredits: 0,
        totalCredits: 0,
        courses: [],
      });
    }
  }

  for (const c of [...completed, ...failed]) {
    const code = normalizeCode(c.code);
    const nonGpa = isNonGpaCourse(code, c);
    const parsed = parseValidHcmutSemester(c.semesterTaken || c.semester);
    const semKey = parsed ? parsed.id : 'KHAC';
    const semLabel = parsed ? parsed.label : 'Chưa rõ HK';
    const sortKey = parsed ? parsed.sortKey : 9999;
    const cat = getCourseByCode(code);
    const tc = nonGpa ? 0 : Number((c.credits != null && Number(c.credits) > 0 ? c.credits : (cat && cat.credits)) || 0);

    if (parsed && parsed.isSummer && !detectedSummerTerms.includes(parsed.id)) {
      detectedSummerTerms.push(parsed.id);
    }
    if (parsed && c.status === 'completed' && !nonGpa && tc > 0) {
      creditsByTerm.set(parsed.id, (creditsByTerm.get(parsed.id) || 0) + tc);
    }

    // Ignore PE/MI/SA/SK & 0-credit courses from GPA buckets entirely
    if (nonGpa) continue;

    const bucket = termBuckets.get(semKey) || {
      semester: semKey,
      label: semLabel,
      sortKey,
      isSummer: Boolean(parsed && parsed.isSummer),
      sum10: 0,
      sum4: 0,
      gpaCredits: 0,
      totalCredits: 0,
      courses: [],
    };

    const g10 = typeof c.grade10 === 'number' && Number.isFinite(c.grade10) ? c.grade10 : null;
    const g4 = typeof c.grade4 === 'number' && Number.isFinite(c.grade4) ? c.grade4 : grade10To4Fallback(g10);

    if (tc > 0 && c.status === 'completed') {
      bucket.totalCredits += tc;
    }
    // Only courses with credits > 0 and numeric grades (excluding creditless/pass-only "Đã đạt")
    // contribute to weighted semester GPA (including real failed courses in that semester).
    if (tc > 0 && g10 !== null && g4 !== null) {
      bucket.sum10 += g10 * tc;
      bucket.sum4 += g4 * tc;
      bucket.gpaCredits += tc;
      if (!parsed) {
        unassignedGpaCourses.push({
          code,
          name: c.name || (cat && cat.name) || code,
          credits: tc,
          grade10: g10,
          grade4: g4,
        });
      }
    }
    bucket.courses.push({
      code,
      name: c.name || (cat && cat.name) || code,
      credits: tc,
      grade10: g10,
      grade4: g4,
      letter: c.letter || '',
      status: c.status,
    });
    termBuckets.set(semKey, bucket);
  }

  const mainTerms = Array.from(creditsByTerm.entries())
    .filter(([sem]) => !isSummerSemesterTag(sem))
    .sort((a, b) => parseSemesterSortKey(a[0]) - parseSemesterSortKey(b[0]));

  const avgCreditsPerMainTerm = mainTerms.length > 0
    ? Math.round((mainTerms.reduce((s, [, tc]) => s + tc, 0) / mainTerms.length) * 10) / 10
    : null;

  // Build full chronological GPA chart series (per-term + cumulative GPA 4.0 & 10.0)
  const orderedBuckets = Array.from(termBuckets.values())
    .filter((b) => b.gpaCredits > 0 || (officialTerms[b.semester] && officialTerms[b.semester].termGpa4 != null))
    .sort((a, b) => a.sortKey - b.sortKey);

  let runningSum10 = 0;
  let runningSum4 = 0;
  let runningCredits = 0;

  const gpaHistory = orderedBuckets.map((b) => {
    runningSum10 += b.sum10;
    runningSum4 += b.sum4;
    runningCredits += b.gpaCredits;
    const off = officialTerms[b.semester] || null;
    const calcGpa10 = b.gpaCredits > 0 ? Math.round((b.sum10 / b.gpaCredits) * 100) / 100 : null;
    const calcGpa4 = b.gpaCredits > 0 ? Math.round((b.sum4 / b.gpaCredits) * 100) / 100 : null;
    const termGpa4 = (off && typeof off.termGpa4 === 'number' && Number.isFinite(off.termGpa4))
      ? Math.round(off.termGpa4 * 100) / 100
      : calcGpa4;
    const cumGpa4 = (off && typeof off.cumulativeGpa4 === 'number' && Number.isFinite(off.cumulativeGpa4))
      ? Math.round(off.cumulativeGpa4 * 100) / 100
      : (runningCredits > 0 ? Math.round((runningSum4 / runningCredits) * 100) / 100 : termGpa4);
    const termGpa10 = calcGpa10 != null
      ? calcGpa10
      : (termGpa4 != null ? Math.round(termGpa4 * 2.5 * 100) / 100 : 0);
    const cumGpa10 = runningCredits > 0
      ? Math.round((runningSum10 / runningCredits) * 100) / 100
      : termGpa10;

    return {
      semester: b.semester,
      label: b.label,
      isSummer: b.isSummer,
      termCredits: (off && off.termCredits > 0) ? off.termCredits : (b.totalCredits || b.gpaCredits),
      gpaCredits: b.gpaCredits || (off && off.termCredits > 0 ? off.termCredits : 0),
      gpa10: termGpa10,
      gpa4: termGpa4 != null ? termGpa4 : 0,
      cumulativeGpa10: cumGpa10,
      cumulativeGpa4: cumGpa4 != null ? cumGpa4 : 0,
      cumulativeCredits: (off && off.cumulativeCredits > 0) ? off.cumulativeCredits : runningCredits,
      courses: b.courses,
    };
  });

  const termGpas = gpaHistory
    .filter((t) => !t.isSummer && t.semester !== 'KHAC')
    .map((t) => ({ semester: t.semester, gpa10: t.gpa10, gpa4: t.gpa4 }));

  let gpaTrend = 'insufficient';
  if (termGpas.length >= 2) {
    const delta = termGpas[termGpas.length - 1].gpa10 - termGpas[0].gpa10;
    if (delta >= 0.35) gpaTrend = 'improving';
    else if (delta <= -0.35) gpaTrend = 'declining';
    else gpaTrend = 'stable';
  }

  const domainAgg = new Map();
  for (const c of completed) {
    if (isNonGpaCourse(c.code, c)) continue;
    if (typeof c.grade10 !== 'number' || !Number.isFinite(c.grade10)) continue;
    const cat = getCourseByCode(c.code) || c;
    const domain = classifyCourseDomain(cat);
    const cur = domainAgg.get(domain) || { sum: 0, count: 0 };
    cur.sum += c.grade10;
    cur.count += 1;
    domainAgg.set(domain, cur);
  }

  const domainStrengths = Array.from(domainAgg.entries())
    .map(([domain, agg]) => ({
      domain,
      label: DOMAIN_LABELS[domain] || domain,
      avg10: Math.round((agg.sum / agg.count) * 100) / 100,
      count: agg.count,
    }))
    .sort((a, b) => b.avg10 - a.avg10);

  const activeSet = new Set([...completedSet, ...inProgressSet]);
  const completedCredits = completed.reduce((sum, c) => sum + Number(c.credits || 0), 0);
  const estimatedTermNum = Math.max(1, Math.min(8, Math.floor(completedCredits / 16) + 1));

  const acceleratedCourses = [];
  const deferredCourses = [];
  let deferredGenEdCount = 0;
  let completedGenEdCount = 0;

  for (const cat of COURSES) {
    const semNum = Number(String(cat.semester || '').replace('HK', '')) || 0;
    if (!semNum) continue;
    if (activeSet.has(cat.code)) {
      if (isGenEdOrPolitics(cat)) completedGenEdCount += 1;
      if (semNum >= estimatedTermNum + 2) {
        acceleratedCourses.push({ code: cat.code, name: cat.name, catalogSemester: cat.semester });
      }
    } else if (semNum < estimatedTermNum && !cat.electiveGroup && cat.credits > 0) {
      deferredCourses.push({ code: cat.code, name: cat.name, catalogSemester: cat.semester });
      if (isGenEdOrPolitics(cat)) deferredGenEdCount += 1;
    }
  }

  let inferredGenEdStrategy = 'flexible';
  if (deferredGenEdCount >= 2) inferredGenEdStrategy = 'defer';
  else if (completedGenEdCount >= 4 && deferredGenEdCount === 0) inferredGenEdStrategy = 'early';
  else if (completedGenEdCount >= 2) inferredGenEdStrategy = 'spread';

  const nonCurriculumCourses = entries
    .filter((c) => !getCourseByCode(c.code) && !isNonGpaCourse(c.code, c))
    .map((c) => ({
      code: normalizeCode(c.code),
      name: c.name || c.code,
      credits: Number(c.credits || 0),
      status: c.status,
      grade10: c.grade10 ?? null,
      letter: c.letter || '',
      semester: c.semesterTaken || c.semester || '',
    }));

  const retakeCandidates = [...failed, ...completed]
    .filter((c) => {
      if (isNonGpaCourse(c.code, c)) return false;
      if (c.status === 'failed') return true;
      const letter = String(c.letter || '').toUpperCase();
      if (letter === 'F' || letter === 'D' || letter === 'D+' || letter === 'C') return true;
      if (typeof c.grade10 === 'number' && Number.isFinite(c.grade10) && c.grade10 < 5.5) return true;
      return false;
    })
    .map((c) => ({
      code: normalizeCode(c.code),
      name: c.name || (getCourseByCode(c.code) && getCourseByCode(c.code).name) || c.code,
      credits: Number(c.credits || (getCourseByCode(c.code) && getCourseByCode(c.code).credits) || 0),
      grade10: c.grade10 ?? null,
      letter: c.letter || (c.status === 'failed' ? 'F' : ''),
      status: c.status,
      reason: c.status === 'failed' ? 'Chưa đạt (cần học lại)' : 'Điểm thấp (gợi ý học cải thiện)',
    }))
    .sort((a, b) => (a.grade10 ?? -1) - (b.grade10 ?? -1));

  const insights = [];
  if (inProgressSet.size > 0) {
    insights.push(`Đang theo học ${inProgressSet.size} môn kỳ hiện tại (${Array.from(inProgressSet).slice(0, 5).join(', ')}).`);
  }
  if (avgCreditsPerMainTerm != null) {
    insights.push(`Nhịp học thực tế của bạn khoảng ${avgCreditsPerMainTerm} TC/học kỳ chính (${mainTerms.length} học kỳ đã có điểm).`);
  } else {
    insights.push('Chưa có bảng điểm nhiều kỳ — app đang dùng nhịp 16 TC/kỳ chính, bạn có thể chỉnh trực tiếp ở tab Lộ trình.');
  }
  if (detectedSummerTerms.length > 0) {
    insights.push(`Bạn có thói quen học Học kỳ Hè (${detectedSummerTerms.join(', ')}), phù hợp để rải môn đại cương hoặc giảm tải.`);
  }
  if (acceleratedCourses.length > 0) {
    insights.push(`Bạn đang học vượt ${acceleratedCourses.length} môn (${acceleratedCourses.slice(0, 3).map((x) => x.code).join(', ')}).`);
  }
  if (deferredGenEdCount >= 2) {
    insights.push(`Bạn có xu hướng đẩy lùi ${deferredGenEdCount} môn đại cương/chính trị để ưu tiên môn chuyên ngành trước.`);
  }
  if (domainStrengths.length > 0) {
    const top = domainStrengths[0];
    insights.push(`Thế mạnh nổi bật: ${top.label} (TB ${top.avg10}/10 qua ${top.count} môn).`);
  }
  if (retakeCandidates.length > 0) {
    insights.push(`Có ${retakeCandidates.length} môn gợi ý học lại/cải thiện điểm (${retakeCandidates.slice(0, 3).map((x) => x.code).join(', ')}).`);
  }
  if (nonCurriculumCourses.length > 0) {
    insights.push(`Phát hiện ${nonCurriculumCourses.length} môn ngoài khung TKVM K2024 — đã được giữ nguyên trong hồ sơ.`);
  }

  return {
    estimatedTermNum,
    completedMainTerms: mainTerms.length,
    avgCreditsPerMainTerm,
    usesSummerTerm: detectedSummerTerms.length > 0,
    detectedSummerTerms,
    gpaTrend,
    termGpas,
    gpaHistory,
    unassignedGpaCourses,
    totalGpaCredits: runningCredits,
    inferredGenEdStrategy,
    domainStrengths,
    strongestDomain: domainStrengths[0] || null,
    weakestDomain: domainStrengths.length > 1 ? domainStrengths[domainStrengths.length - 1] : null,
    acceleratedCourses,
    deferredCourses,
    nonCurriculumCourses,
    retakeCandidates,
    insights,
  };
}

function inferDefaultStartSemester(latestSemTag, enableSummerTerm) {
  const parsed = parseValidHcmutSemester(latestSemTag);
  if (parsed) {
    let year = parsed.year;
    let term = parsed.term + 1;
    if (term > (enableSummerTerm ? 3 : 2)) {
      year += 1;
      term = 1;
    }
    return `HK${year}${term}`;
  }
  // Safe default based on Vietnam academic calendar (2025-2026 -> HK252 / HK261)
  const now = new Date();
  const y = Math.max(24, Math.min(32, now.getFullYear() % 100));
  const month = now.getMonth() + 1;
  if (month >= 11 || month <= 3) return `HK${month >= 11 ? y : y - 1}2`;
  if (month >= 4 && month <= 6) return enableSummerTerm ? `HK${y - 1}3` : `HK${y}1`;
  return `HK${y}1`;
}

function generateFutureSemesterLabels(startSemTag, count, enableSummerTerm, extraSemesters = [], removedSemesters = []) {
  const parsedStart = parseValidHcmutSemester(startSemTag) || parseValidHcmutSemester('HK252');
  let year = parsedStart.year;
  let term = parsedStart.term;
  if (term === 3 && !enableSummerTerm) {
    // Keep explicit HKx3 start if user specifically chose a summer term as start!
  }

  const removedSet = new Set(removedSemesters.map((s) => s.toUpperCase()));
  const slotMap = new Map();

  const addSlot = (y, t) => {
    const id = `HK${y}${t}`;
    const isSummer = t === 3;
    const label = isSummer ? `${id} (Hè)` : id;
    if (removedSet.has(id) || removedSet.has(label.toUpperCase())) return;
    if (!slotMap.has(id)) {
      slotMap.set(id, { id, label, isSummer, sortKey: y * 10 + t });
    }
  };

  let generated = 0;
  let guard = 0;
  while (generated < count && guard < 40) {
    guard += 1;
    if (term === 3) {
      if (enableSummerTerm || (generated === 0 && parsedStart.term === 3)) {
        addSlot(year, 3);
        generated += 1;
      }
      year += 1;
      term = 1;
    } else {
      addSlot(year, term);
      generated += 1;
      term += 1;
    }
  }

  // Merge user-added extra semesters (e.g. "+ Thêm kỳ Hè" -> HK253 (Hè), HK263 (Hè)) in exact chronological order!
  for (const rawExtra of extraSemesters || []) {
    const p = parseValidHcmutSemester(rawExtra);
    if (p) {
      if (!slotMap.has(p.id)) {
        slotMap.set(p.id, { id: p.id, label: p.label, isSummer: p.isSummer, sortKey: p.sortKey, isExtra: true });
      } else {
        slotMap.get(p.id).isExtra = true;
      }
    } else if (rawExtra && String(rawExtra).trim()) {
      const lbl = String(rawExtra).trim();
      const key = lbl.toUpperCase();
      if (!slotMap.has(key)) {
        slotMap.set(key, { id: lbl, label: lbl, isSummer: isSummerSemesterTag(lbl), sortKey: 9999, isExtra: true });
      }
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => a.sortKey - b.sortKey);
}

function buildElectiveCatalog(academicState = {}, plannedCodesSet = new Set()) {
  const { completedSet, inProgressSet } = collectEffectiveStatuses(academicState);
  const customCourses = (academicState.customRoadmapRules && academicState.customRoadmapRules.customCourses) || [];

  const buildGroup = (rule, labelOverride) => {
    const codes = Array.isArray(rule.codes) ? rule.codes : [];
    let completedCredits = 0;
    let inProgressCredits = 0;
    let plannedCredits = 0;

    const courses = codes
      .map((code) => getCourseByCode(code))
      .filter(Boolean)
      .map((cat) => {
        let status = 'available';
        if (completedSet.has(cat.code)) {
          status = 'completed';
          completedCredits += cat.credits;
        } else if (inProgressSet.has(cat.code)) {
          status = 'in_progress';
          inProgressCredits += cat.credits;
        } else if (plannedCodesSet.has(cat.code)) {
          status = 'planned';
          plannedCredits += cat.credits;
        }
        return {
          code: cat.code,
          name: cat.name,
          credits: cat.credits,
          semester: cat.semester,
          electiveGroup: rule.group,
          prerequisites: cat.prerequisites || [],
          status,
        };
      });

    return {
      id: rule.id,
      group: rule.group,
      label: labelOverride || rule.label,
      requiredCredits: rule.requiredCredits,
      completedCredits,
      inProgressCredits,
      plannedCredits,
      courses,
    };
  };

  // Free electives: include non-curriculum completed/in-progress courses + user custom courses + remaining Group A options
  let freeCompleted = 0;
  let freeInProg = 0;
  let freePlanned = 0;
  const freeItems = [];
  const seenFree = new Set();

  for (const [code, rec] of Object.entries(academicState.courses || {})) {
    const norm = normalizeCode(code);
    if (isNonGpaCourse(norm, rec)) continue;
    if (!getCourseByCode(norm) && rec && (rec.status === 'completed' || rec.status === 'in_progress')) {
      seenFree.add(norm);
      const tc = Number(rec.credits || 3);
      if (rec.status === 'completed') freeCompleted += tc;
      else freeInProg += tc;
      freeItems.push({
        code: norm,
        name: rec.name || norm,
        credits: tc,
        semester: rec.semesterTaken || rec.semester || 'Ngoài khung',
        electiveGroup: 'FREE',
        prerequisites: [],
        status: rec.status,
      });
    }
  }
  for (const c of customCourses) {
    if (seenFree.has(c.code)) continue;
    seenFree.add(c.code);
    const status = plannedCodesSet.has(c.code) ? 'planned' : 'available';
    if (status === 'planned') freePlanned += Number(c.credits || 0);
    freeItems.push({
      code: c.code,
      name: c.name,
      credits: c.credits,
      semester: c.targetSemester || 'Tự do',
      electiveGroup: 'FREE',
      prerequisites: [],
      status,
      isCustom: true,
    });
  }

  return {
    groupA: buildGroup(ELECTIVE_RULES.groupA, 'Tự chọn chuyên ngành (Nhóm A — 9 TC)'),
    groupB: buildGroup(ELECTIVE_RULES.groupB, 'Tự chọn Quản lý / Khởi nghiệp (Nhóm B — 3 TC)'),
    groupC: buildGroup(ELECTIVE_RULES.groupC, 'Tự chọn Môi trường / Kỹ năng (Nhóm C — 3 TC)'),
    free: {
      id: 'free',
      group: 'FREE',
      label: 'Tự chọn tự do / Môn ngoài khung (9 TC)',
      requiredCredits: ELECTIVE_RULES.free.requiredCredits || 9,
      completedCredits: freeCompleted,
      inProgressCredits: freeInProg,
      plannedCredits: freePlanned,
      courses: freeItems,
    },
  };
}

function buildPersonalizedRoadmap(academicState = {}, options = {}) {
  const profile = normalizeLearningProfile({
    ...(academicState.learningProfile || {}),
    ...(options.learningProfile || {}),
  });
  const rules = normalizeRoadmapRules({
    ...(academicState.customRoadmapRules || {}),
    ...(options.customRoadmapRules || {}),
  });

  const mode = VALID_ROADMAP_MODES.has(options.mode) ? options.mode : profile.roadmapMode;
  const trackId = options.track || (academicState.roadmap && academicState.roadmap.track) || 'balanced';
  const trackInfo = resolveTrack(trackId);
  const { completedSet, inProgressSet, latestSemTag } = collectEffectiveStatuses(academicState);
  const alreadyCoveredSet = new Set([...completedSet, ...inProgressSet]);

  const effectiveStartSem = profile.startSemester || inferDefaultStartSemester(latestSemTag, profile.enableSummerTerm);

  const excludedSet = new Set(rules.excludedCodes);
  const unscheduledByUserSet = new Set(rules.unscheduledCodes);
  const prioritySet = new Set(rules.priorityNextTerm);
  const retakeSet = new Set(rules.retakeCodes);

  // Remaining elective credit quotas
  const sumCredits = (codesList) => {
    let total = 0;
    for (const c of codesList) {
      if (alreadyCoveredSet.has(c)) {
        const cat = getCourseByCode(c);
        total += Number((cat && cat.credits) || 0);
      }
    }
    return total;
  };

  const remGroupB = Math.max(0, (ELECTIVE_RULES.groupB.requiredCredits || 3) - sumCredits(ELECTIVE_RULES.groupB.codes));
  const remGroupC = Math.max(0, (ELECTIVE_RULES.groupC.requiredCredits || 3) - sumCredits(ELECTIVE_RULES.groupC.codes));
  const remGroupA = Math.max(0, (ELECTIVE_RULES.groupA.requiredCredits || 9) - sumCredits(ELECTIVE_RULES.groupA.codes));

  let coveredFreeCredits = 0;
  for (const [code, entry] of Object.entries(academicState.courses || {})) {
    const norm = normalizeCode(code);
    if (isNonGpaCourse(norm, entry)) continue;
    if (!getCourseByCode(norm) && alreadyCoveredSet.has(norm)) {
      coveredFreeCredits += Number((entry && entry.credits) || 0);
    }
  }
  const remFree = Math.max(0, (ELECTIVE_RULES.free.requiredCredits || 9) - coveredFreeCredits);

  const selectedElectiveCodes = new Set();
  // First include any electives explicitly pinned by user
  for (const pinnedCode of Object.keys(rules.pinnedCourses)) {
    const cat = getCourseByCode(pinnedCode);
    if (cat && cat.electiveGroup) selectedElectiveCodes.add(pinnedCode);
  }

  const pickElectives = (preferredList, fallbackList, neededCredits, countExisting = true) => {
    let acc = 0;
    if (countExisting) {
      for (const code of selectedElectiveCodes) {
        const cat = getCourseByCode(code);
        if (cat && (fallbackList || []).includes(code)) acc += Number(cat.credits || 0);
      }
    }
    const ordered = [...(preferredList || []), ...(fallbackList || [])].map(normalizeCode);
    for (const code of ordered) {
      if (acc >= neededCredits) break;
      if (!code || excludedSet.has(code) || alreadyCoveredSet.has(code) || selectedElectiveCodes.has(code) || unscheduledByUserSet.has(code)) {
        continue;
      }
      const cat = getCourseByCode(code);
      if (!cat) continue;
      selectedElectiveCodes.add(code);
      acc += Number(cat.credits || 3);
    }
  };

  pickElectives(trackInfo.recommendedGroupB, ELECTIVE_RULES.groupB.codes, remGroupB, true);
  pickElectives(trackInfo.recommendedGroupC, ELECTIVE_RULES.groupC.codes, remGroupC, true);
  pickElectives(trackInfo.recommendedGroupA, ELECTIVE_RULES.groupA.codes, remGroupA, true);

  let customFreeCredits = 0;
  for (const custom of rules.customCourses) {
    if (!alreadyCoveredSet.has(custom.code) && !excludedSet.has(custom.code) && !unscheduledByUserSet.has(custom.code)) {
      customFreeCredits += Number(custom.credits || 0);
    }
  }
  pickElectives(trackInfo.recommendedFree, ELECTIVE_RULES.groupA.codes, Math.max(0, remFree - customFreeCredits), false);

  // Build full pool of remaining courses
  const poolMap = new Map();
  const allRemainingCompulsory = [];

  for (const cat of COURSES) {
    const code = normalizeCode(cat.code);
    if (excludedSet.has(code)) continue;
    const isCovered = alreadyCoveredSet.has(code);
    if (isCovered && !retakeSet.has(code)) continue;
    if (cat.credits === 0 && cat.electiveGroup) continue;

    const item = {
      code,
      name: cat.name,
      credits: Number(cat.credits || 0),
      catalogSemester: cat.semester || 'HK7',
      catalogSemesterNum: Number(String(cat.semester || '').replace('HK', '')) || 7,
      isGenEd: isGenEdOrPolitics(cat),
      isHeavy: isHeavyCourse(cat),
      isRetake: retakeSet.has(code),
      isCustom: false,
      electiveGroup: cat.electiveGroup || null,
      prerequisites: Array.isArray(cat.prerequisites) ? cat.prerequisites : [],
      bottleneckScore: computeBottleneckScore(code, Array.from(completedSet)),
    };

    const isCompulsory = !cat.electiveGroup;
    if (isCompulsory) allRemainingCompulsory.push(item);

    const isChosenElective =
      selectedElectiveCodes.has(code) ||
      Boolean(rules.pinnedCourses[code]) ||
      prioritySet.has(code) ||
      retakeSet.has(code);

    if (isCompulsory || isChosenElective) {
      poolMap.set(code, item);
    }
  }

  for (const custom of rules.customCourses) {
    if (completedSet.has(custom.code) && !retakeSet.has(custom.code)) continue;
    if (excludedSet.has(custom.code)) continue;
    if (!poolMap.has(custom.code)) {
      poolMap.set(custom.code, {
        code: custom.code,
        name: custom.name,
        credits: custom.credits,
        catalogSemester: 'Tự do',
        catalogSemesterNum: 6,
        isGenEd: isGenEdOrPolitics(custom),
        isHeavy: false,
        isRetake: retakeSet.has(custom.code),
        isCustom: true,
        electiveGroup: 'FREE',
        prerequisites: [],
        bottleneckScore: 0,
      });
    }
  }

  const slotCount = mode === 'manual'
    ? Math.max(6, profile.enableSummerTerm ? 9 : 6)
    : (profile.enableSummerTerm ? 15 : 11);

  const termSlots = generateFutureSemesterLabels(
    effectiveStartSem,
    slotCount,
    profile.enableSummerTerm,
    rules.extraSemesters,
    rules.removedSemesters
  );

  const labelToIndex = new Map();
  termSlots.forEach((slot, idx) => {
    labelToIndex.set(slot.label.toUpperCase(), idx);
    labelToIndex.set(slot.id.toUpperCase(), idx);
  });

  const pinnedBySlot = new Map();
  const pinWarnings = [];

  const registerPin = (code, rawTarget) => {
    // Allow pinning ANY official course (even elective not in default track) or custom course!
    let course = poolMap.get(code);
    if (!course) {
      const cat = getCourseByCode(code);
      if (!cat) return;
      course = {
        code: cat.code,
        name: cat.name,
        credits: Number(cat.credits || 0),
        catalogSemester: cat.semester || 'HK7',
        catalogSemesterNum: Number(String(cat.semester || '').replace('HK', '')) || 7,
        isGenEd: isGenEdOrPolitics(cat),
        isHeavy: isHeavyCourse(cat),
        isRetake: retakeSet.has(cat.code),
        isCustom: false,
        electiveGroup: cat.electiveGroup || null,
        prerequisites: Array.isArray(cat.prerequisites) ? cat.prerequisites : [],
        bottleneckScore: computeBottleneckScore(cat.code, Array.from(completedSet)),
      };
      poolMap.set(cat.code, course);
    }
    const targetKey = String(rawTarget || '').trim().toUpperCase();
    let idx = labelToIndex.get(targetKey);
    if (idx === undefined) {
      const parsed = parseValidHcmutSemester(rawTarget);
      const lbl = parsed ? parsed.label : rawTarget.trim();
      const id = parsed ? parsed.id : lbl;
      idx = termSlots.length;
      termSlots.push({
        id,
        label: lbl,
        isSummer: parsed ? parsed.isSummer : isSummerSemesterTag(lbl),
        sortKey: parsed ? parsed.sortKey : 9999,
        isExtra: true,
      });
      labelToIndex.set(lbl.toUpperCase(), idx);
      labelToIndex.set(id.toUpperCase(), idx);
    }
    const list = pinnedBySlot.get(idx) || [];
    if (!list.some((x) => x.code === course.code)) {
      list.push(course);
      pinnedBySlot.set(idx, list);
    }
  };

  for (const [rawCode, rawTarget] of Object.entries(rules.pinnedCourses)) {
    const c = normalizeCode(rawCode);
    if (!unscheduledByUserSet.has(c)) {
      registerPin(c, rawTarget);
    }
  }
  for (const custom of rules.customCourses) {
    if (custom.targetSemester && !rules.pinnedCourses[custom.code] && !unscheduledByUserSet.has(custom.code)) {
      registerPin(custom.code, custom.targetSemester);
    }
  }

  const scheduledSet = new Set();
  const simulatedCompleted = new Set([...completedSet, ...inProgressSet]);
  const rawSemesters = [];
  const warnings = [];

  const mainCap = profile.graduationGoal === 'early'
    ? Math.min(23, profile.targetCreditsMainTerm + 2)
    : profile.graduationGoal === 'high_gpa'
      ? Math.max(13, profile.targetCreditsMainTerm - 1)
      : profile.targetCreditsMainTerm;
  const softMainMax = mainCap + 1;
  const heavyCap = profile.graduationGoal === 'high_gpa'
    ? Math.min(profile.maxHeavyPerTerm, 2)
    : profile.maxHeavyPerTerm;

  const scoreCandidate = (c, idx, isSummer) => {
    if (mode === 'curriculum') {
      // Strictly follow official TKVM K2024 semester sequence
      return (10 - c.catalogSemesterNum) * 200 + (c.isRetake ? 150 : 0) - (c.electiveGroup ? 10 : 0);
    }
    let s = 0;
    if (idx === 0 && prioritySet.has(c.code)) s += 500;
    if (c.isRetake) s += 130;
    s += Math.min(180, (c.bottleneckScore || 0) * 2.2);

    if (isSummer) {
      if (c.isHeavy) s -= 320;
      if (c.isGenEd || c.isRetake || c.isCustom) s += 160;
      if (c.credits <= 3) s += 45;
    } else {
      if (profile.genEdStrategy === 'defer') s += c.isGenEd ? -110 : 65;
      else if (profile.genEdStrategy === 'early') s += c.isGenEd ? 115 : 0;
      else if (profile.genEdStrategy === 'spread') s += c.isGenEd ? 15 : 45;
    }
    s += (10 - c.catalogSemesterNum) * 10;
    return s;
  };

  for (let idx = 0; idx < termSlots.length; idx++) {
    const slot = termSlots[idx];
    const cap = slot.isSummer ? profile.targetCreditsSummer : mainCap;
    const maxAllowed = slot.isSummer ? cap : softMainMax;
    const termCourses = [];
    let termCredits = 0;
    let heavyCount = 0;
    let genEdCount = 0;

    // 1. Place pinned courses first & validate TQ/SHT
    const pinnedHere = pinnedBySlot.get(idx) || [];
    const currentCodesSet = new Set(pinnedHere.map((c) => c.code));

    for (const c of pinnedHere) {
      if (scheduledSet.has(c.code)) continue;
      if (!c.isCustom) {
        const prereqCheck = evaluateEligibility(
          c.code,
          Array.from(simulatedCompleted),
          Array.from(currentCodesSet)
        );
        if (!prereqCheck.eligible) {
          const missingStr = [
            ...(prereqCheck.blockedByTQ || []).map((m) => `${m} (TQ)`),
            ...(prereqCheck.missingSHT || []).map((m) => `${m} (SHT)`),
          ].join(', ');
          const msg = `⚠️ Môn ghim ${c.code} tại ${slot.label} đang thiếu điều kiện: ${missingStr}`;
          pinWarnings.push({ code: c.code, semester: slot.label, message: msg });
          warnings.push(msg);
        }
      }
      termCourses.push({ ...c, pinned: true });
      scheduledSet.add(c.code);
      termCredits += c.credits;
      if (c.isHeavy) heavyCount += 1;
      if (c.isGenEd) genEdCount += 1;
    }

    // 2. Auto-fill remaining eligible courses (skipped in 'manual' sandbox mode!)
    if (mode !== 'manual') {
      for (const relaxSoftCaps of [false, true]) {
        if (relaxSoftCaps && (slot.isSummer || termCredits >= Math.min(13, cap - 2))) break;

        let addedInRound = true;
        while (addedInRound) {
          addedInRound = false;
          const remainingUnpinned = Array.from(poolMap.values()).filter(
            (c) => !scheduledSet.has(c.code) && !rules.pinnedCourses[c.code] && !unscheduledByUserSet.has(c.code)
          );

          const eligibleNow = [];
          for (const c of remainingUnpinned) {
            if (c.isCustom) {
              eligibleNow.push(c);
              continue;
            }
            const check = evaluateEligibility(c.code, Array.from(simulatedCompleted), Array.from(currentCodesSet));
            if (check.eligible) eligibleNow.push(c);
          }

          eligibleNow.sort((a, b) => {
            const diff = scoreCandidate(b, idx, slot.isSummer) - scoreCandidate(a, idx, slot.isSummer);
            if (diff !== 0) return diff;
            return a.code.localeCompare(b.code);
          });

          for (const c of eligibleNow) {
            if (scheduledSet.has(c.code)) continue;
            if (slot.isSummer && c.isHeavy) continue;

            const effectiveMax = termCredits < Math.min(13, cap - 2) ? maxAllowed : cap;
            if (c.credits > 0 && termCredits + c.credits > effectiveMax) continue;

            if (!relaxSoftCaps && mode === 'ai') {
              if (!slot.isSummer && c.isHeavy && heavyCount >= heavyCap) continue;
              if (!slot.isSummer && profile.genEdStrategy === 'spread' && c.isGenEd && genEdCount >= 2) continue;
            }

            termCourses.push({ ...c, pinned: false });
            scheduledSet.add(c.code);
            currentCodesSet.add(c.code);
            termCredits += c.credits;
            if (c.isHeavy) heavyCount += 1;
            if (c.isGenEd) genEdCount += 1;
            addedInRound = true;
            break;
          }
        }
      }
    }

    // Keep slot if it has courses OR if it's in manual mode OR if user explicitly added it as an extra/summer semester
    if (termCourses.length > 0 || mode === 'manual' || slot.isExtra) {
      for (const c of termCourses) {
        simulatedCompleted.add(c.code);
      }
      rawSemesters.push({
        id: slot.id,
        semester: slot.label,
        isSummer: slot.isSummer,
        isExtra: Boolean(slot.isExtra),
        courseDetails: termCourses,
        totalCredits: termCredits,
      });
    }

    if (mode !== 'manual' && scheduledSet.size >= poolMap.size - unscheduledByUserSet.size) {
      // Still include any remaining explicitly added extra semesters after auto-scheduling finishes
      for (let rest = idx + 1; rest < termSlots.length; rest += 1) {
        if (termSlots[rest].isExtra && !rawSemesters.some((s) => s.id === termSlots[rest].id)) {
          rawSemesters.push({
            id: termSlots[rest].id,
            semester: termSlots[rest].label,
            isSummer: termSlots[rest].isSummer,
            isExtra: true,
            courseDetails: [],
            totalCredits: 0,
          });
        }
      }
      break;
    }
  }

  // 3. Anti-Fragmentation Post-Pass (for 'ai' and 'curriculum' modes)
  if (mode !== 'manual') {
    const canMoveToTerm = (course, targetIdx, terms) => {
      if (course.pinned || course.isCustom) return !course.pinned;
      const completedBefore = new Set([...completedSet, ...inProgressSet]);
      for (let k = 0; k < targetIdx; k++) {
        for (const tc of terms[k].courseDetails) completedBefore.add(tc.code);
      }
      const enrolledInTarget = new Set(terms[targetIdx].courseDetails.map((x) => x.code));
      enrolledInTarget.add(course.code);
      const check = evaluateEligibility(course.code, Array.from(completedBefore), Array.from(enrolledInTarget));
      return check.eligible;
    };

    for (let i = 0; i < rawSemesters.length - 1; i++) {
      const sem = rawSemesters[i];
      if (sem.isSummer || sem.courseDetails.length === 0) continue;
      if (sem.totalCredits >= Math.min(13, mainCap - 2)) continue;

      for (let j = i + 1; j < rawSemesters.length; j++) {
        const later = rawSemesters[j];
        for (let k = 0; k < later.courseDetails.length; k++) {
          const cand = later.courseDetails[k];
          if (cand.pinned) continue;
          if (sem.totalCredits + cand.credits > softMainMax) continue;
          if (canMoveToTerm(cand, i, rawSemesters)) {
            later.courseDetails.splice(k, 1);
            later.totalCredits -= cand.credits;
            sem.courseDetails.push(cand);
            sem.totalCredits += cand.credits;
            k -= 1;
            if (sem.totalCredits >= mainCap) break;
          }
        }
        if (sem.totalCredits >= mainCap) break;
      }
    }
  }

  const semesters = rawSemesters
    .filter((s) => s.courseDetails.length > 0 || mode === 'manual' || s.isExtra)
    .map((s) => {
      const heavyCount = s.courseDetails.filter((c) => c.isHeavy).length;
      const notes = [];
      if (s.isSummer) notes.push('Học kỳ Hè');
      if (s.courseDetails.some((c) => c.pinned)) notes.push('Có môn tự ghim');
      if (heavyCount > 0) notes.push(`${heavyCount} môn chuyên sâu/đồ án`);
      if (s.courseDetails.length === 0) notes.push('Kéo thả môn từ Kho môn ở dưới vào đây');

      return {
        id: s.id,
        semester: s.semester,
        isSummer: s.isSummer,
        isExtra: s.isExtra,
        courses: s.courseDetails.map((c) => c.code),
        courseDetails: s.courseDetails.map((c) => ({
          code: c.code,
          name: c.name,
          credits: c.credits,
          pinned: Boolean(c.pinned),
          isGenEd: Boolean(c.isGenEd),
          isHeavy: Boolean(c.isHeavy),
          isRetake: Boolean(c.isRetake),
          isCustom: Boolean(c.isCustom),
          electiveGroup: c.electiveGroup || null,
        })),
        totalCredits: s.totalCredits,
        notes: notes.join(' • ') || (mode === 'curriculum' ? 'Theo khung CTĐT TKVM K2024' : 'Tối ưu theo phong cách học của bạn'),
      };
    });

  // Build Dock Compulsory (all remaining compulsory courses NOT currently scheduled in semesters)
  const dockCompulsory = allRemainingCompulsory
    .filter((c) => !scheduledSet.has(c.code))
    .map((c) => ({
      code: c.code,
      name: c.name,
      credits: c.credits,
      catalogSemester: c.catalogSemester,
      prerequisites: c.prerequisites,
      isRetake: c.isRetake,
    }));

  const electiveCatalog = buildElectiveCatalog(academicState, scheduledSet);

  const unscheduled = Array.from(poolMap.values())
    .filter((c) => !scheduledSet.has(c.code) && !unscheduledByUserSet.has(c.code))
    .map((c) => c.code);
  if (mode !== 'manual' && unscheduled.length > 0) {
    warnings.push(`Còn ${unscheduled.length} môn chưa xếp được (kiểm tra lại điều kiện TQ): ${unscheduled.slice(0, 6).join(', ')}`);
  }

  return {
    mode,
    startSemester: effectiveStartSem,
    track: trackInfo.id || trackId,
    profile,
    rules,
    semesters,
    dockCompulsory,
    electiveCatalog,
    pinWarnings,
    warnings,
    unscheduled,
    generatedAt: new Date().toISOString(),
  };
}

module.exports = {
  DEFAULT_LEARNING_PROFILE,
  DEFAULT_ROADMAP_RULES,
  VALID_ROADMAP_MODES,
  VALID_GEN_ED_STRATEGIES,
  VALID_GRADUATION_GOALS,
  parseValidHcmutSemester,
  isNonGpaCourse,
  normalizeLearningProfile,
  normalizeRoadmapRules,
  isGenEdOrPolitics,
  isHeavyCourse,
  classifyCourseDomain,
  analyzeLearningStyle,
  buildPersonalizedRoadmap,
};
