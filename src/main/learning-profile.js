'use strict';

/**
 * Personalized Learning Style Analyzer & Flexible Roadmap Optimizer (v4.1.0)
 *
 * 1. Infers real student habits from synced transcript/timetable data:
 *    - Actual credit pace per main semester & summer-semester usage (HKx3)
 *    - Accelerated vs deferred courses relative to default TKVM K2024 sequence
 *    - Subject-domain strengths & weaknesses
 *    - Non-curriculum / free-elective courses preserved from transcript
 *    - Grade-improvement / retake candidates (F, D, D+, C or < 5.5/10)
 * 2. Builds a deterministic, prerequisite-safe (TQ/SHT) custom roadmap honoring:
 *    - Gen-ed/politics/PE strategy (defer / spread / early / flexible)
 *    - Optional summer terms (HKx3 - Hè)
 *    - Graduation goal (standard / early / high_gpa) & maxHeavyPerTerm cap
 *    - User-pinned courses, next-term priorities, retake courses, and custom non-curriculum courses
 */

const {
  COURSES,
  CAREER_TRACKS,
  getCourseByCode,
  evaluateEligibility,
} = require('./curriculum-data');

const DEFAULT_LEARNING_PROFILE = Object.freeze({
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
  pinnedCourses: {}, // { [COURSE_CODE]: 'HK1' | 'HK253 (Hè)' | ... }
  priorityNextTerm: [], // string[]
  excludedCodes: [], // string[]
  retakeCodes: [], // string[]
  customCourses: [], // [{ code, name, credits, targetSemester }]
});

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

function normalizeLearningProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    targetCreditsMainTerm: clampInt(src.targetCreditsMainTerm, 9, 25, DEFAULT_LEARNING_PROFILE.targetCreditsMainTerm),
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
      const sem = String(v || '').trim();
      if (code && sem) pinnedCourses[code] = sem;
    }
  }
  const uniqCodes = (arr) =>
    Array.from(new Set((Array.isArray(arr) ? arr : []).map(normalizeCode).filter(Boolean)));

  const customCourses = [];
  const seenCustom = new Set();
  for (const item of Array.isArray(src.customCourses) ? src.customCourses : []) {
    if (!item || typeof item !== 'object') continue;
    const code = normalizeCode(item.code);
    if (!code || seenCustom.has(code)) continue;
    seenCustom.add(code);
    customCourses.push({
      code,
      name: String(item.name || code).trim().slice(0, 120),
      credits: clampInt(item.credits, 0, 10, 3),
      targetSemester: String(item.targetSemester || '').trim(),
    });
  }

  return {
    pinnedCourses,
    priorityNextTerm: uniqCodes(src.priorityNextTerm),
    excludedCodes: uniqCodes(src.excludedCodes),
    retakeCodes: uniqCodes(src.retakeCodes),
    customCourses,
  };
}

function isSummerSemesterTag(semTag) {
  const s = String(semTag || '').trim().toUpperCase();
  if (!s) return false;
  if (/HÈ|HE\b|SUMMER/.test(s)) return true;
  // HCMUT semester format: HK243, 243, 20243 -> ends with 3
  const m = s.match(/(?:HK)?\d{2,4}(\d)$/);
  if (m && m[1] === '3') return true;
  return false;
}

function parseSemesterSortKey(semTag) {
  const s = String(semTag || '').trim().toUpperCase();
  const m = s.match(/(?:HK)?(\d{2})(\d)/);
  if (m) {
    return Number(m[1]) * 10 + Number(m[2]);
  }
  const m4 = s.match(/(20\d{2})(\d)/);
  if (m4) {
    return (Number(m4[1]) - 2000) * 10 + Number(m4[2]);
  }
  return 0;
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
  if (/^EE(3201|3203|3205|3207|3209|3211|4201|4203|4205|4299)/.test(code)) return true;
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
  if (/^EE32\d{2}|^EE42\d{2}/.test(code) || /vi mạch|vlsi|verilog|rtl|fpga|soc|ic\b|cmos|digital/.test(name)) {
    return 'digital_ic';
  }
  if (/^EE\d/.test(code)) return 'analog_ee';
  return 'other';
}

function analyzeLearningStyle(academicState = {}) {
  const coursesMap = academicState.courses && typeof academicState.courses === 'object'
    ? academicState.courses
    : {};
  const entries = Object.values(coursesMap).filter((c) => c && typeof c === 'object');

  const completed = entries.filter((c) => c.status === 'completed');
  const failed = entries.filter((c) => c.status === 'failed');
  const inProgress = entries.filter((c) => c.status === 'in_progress');

  // Group completed courses by semester tag to infer pace & summer usage
  const creditsByTerm = new Map();
  const gradesByTerm = new Map();
  const detectedSummerTerms = [];

  for (const c of completed) {
    const sem = String(c.semester || '').trim().toUpperCase();
    const tc = Number(c.credits || 0);
    if (sem) {
      if (tc > 0) {
        creditsByTerm.set(sem, (creditsByTerm.get(sem) || 0) + tc);
      }
      if (isSummerSemesterTag(sem) && !detectedSummerTerms.includes(sem)) {
        detectedSummerTerms.push(sem);
      }
      if (typeof c.grade10 === 'number' && Number.isFinite(c.grade10) && tc > 0) {
        const g = gradesByTerm.get(sem) || { weightedSum: 0, credits: 0 };
        g.weightedSum += c.grade10 * tc;
        g.credits += tc;
        gradesByTerm.set(sem, g);
      }
    }
  }

  const mainTerms = Array.from(creditsByTerm.entries())
    .filter(([sem]) => !isSummerSemesterTag(sem))
    .sort((a, b) => parseSemesterSortKey(a[0]) - parseSemesterSortKey(b[0]));

  const avgCreditsPerMainTerm = mainTerms.length > 0
    ? Math.round((mainTerms.reduce((s, [, tc]) => s + tc, 0) / mainTerms.length) * 10) / 10
    : null;

  // GPA trend across chronological terms
  const termGpas = Array.from(gradesByTerm.entries())
    .filter(([sem, g]) => !isSummerSemesterTag(sem) && g.credits > 0)
    .sort((a, b) => parseSemesterSortKey(a[0]) - parseSemesterSortKey(b[0]))
    .map(([sem, g]) => ({ semester: sem, gpa10: Math.round((g.weightedSum / g.credits) * 100) / 100 }));

  let gpaTrend = 'insufficient';
  if (termGpas.length >= 2) {
    const delta = termGpas[termGpas.length - 1].gpa10 - termGpas[0].gpa10;
    if (delta >= 0.35) gpaTrend = 'improving';
    else if (delta <= -0.35) gpaTrend = 'declining';
    else gpaTrend = 'stable';
  }

  // Domain strengths & weaknesses
  const domainAgg = new Map();
  for (const c of completed) {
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

  // Detect accelerated vs deferred courses vs default TKVM K2024 semester order
  const completedSet = new Set(completed.map((c) => normalizeCode(c.code)));
  const activeSet = new Set([...completedSet, ...inProgress.map((c) => normalizeCode(c.code))]);

  // Estimate student's current effective term number (1..8) from completed credits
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

  // Non-curriculum courses (present in student's transcript but not in TKVM K2024 catalog)
  const nonCurriculumCourses = entries
    .filter((c) => !getCourseByCode(c.code))
    .map((c) => ({
      code: normalizeCode(c.code),
      name: c.name || c.code,
      credits: Number(c.credits || 0),
      status: c.status,
      grade10: c.grade10 ?? null,
      letter: c.letter || '',
      semester: c.semester || '',
    }));

  // Retake / grade-improvement candidates
  const retakeCandidates = [...failed, ...completed]
    .filter((c) => {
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

  // Build concise Vietnamese insights
  const insights = [];
  if (avgCreditsPerMainTerm != null) {
    insights.push(`Nhịp học thực tế của bạn khoảng ${avgCreditsPerMainTerm} TC/học kỳ chính (${mainTerms.length} học kỳ đã có điểm).`);
  } else {
    insights.push('Chưa đủ dữ liệu bảng điểm nhiều kỳ — app đang dùng nhịp chuẩn 16 TC/kỳ, bạn có thể tùy chỉnh bên dưới.');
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

function generateFutureSemesterLabels(startSemTag, count, enableSummerTerm) {
  let year = 25;
  let term = 2;
  const m = String(startSemTag || '').toUpperCase().match(/(?:HK)?(\d{2})(\d)/);
  if (m) {
    year = Number(m[1]);
    term = Number(m[2]) + 1;
    if (term > (enableSummerTerm ? 3 : 2)) {
      year += 1;
      term = 1;
    }
  } else {
    const now = new Date();
    year = now.getFullYear() % 100;
    const month = now.getMonth() + 1;
    term = month >= 8 ? 1 : (month >= 1 && month <= 5 ? 2 : 3);
    if (term === 3 && !enableSummerTerm) {
      year += 1;
      term = 1;
    }
  }

  const labels = [];
  while (labels.length < count) {
    if (term === 3) {
      if (enableSummerTerm) {
        labels.push({ id: `HK${year}3`, label: `HK${year}3 (Hè)`, isSummer: true });
      }
      year += 1;
      term = 1;
    } else {
      labels.push({ id: `HK${year}${term}`, label: `HK${year}${term}`, isSummer: false });
      term += 1;
    }
  }
  return labels;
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

  const trackId = options.track || (academicState.roadmap && academicState.roadmap.track) || 'balanced';
  const trackInfo = CAREER_TRACKS[trackId] || CAREER_TRACKS.balanced || { recommendedElectives: [] };
  const recommendedElectives = new Set((trackInfo.recommendedElectives || []).map(normalizeCode));

  const coursesMap = academicState.courses && typeof academicState.courses === 'object'
    ? academicState.courses
    : {};
  const completedSet = new Set();
  const inProgressSet = new Set();
  let latestSemTag = '';
  let latestSortKey = 0;

  for (const [code, entry] of Object.entries(coursesMap)) {
    const norm = normalizeCode(code);
    if (!entry || typeof entry !== 'object') continue;
    if (entry.status === 'completed') completedSet.add(norm);
    if (entry.status === 'in_progress') inProgressSet.add(norm);
    const sk = parseSemesterSortKey(entry.semester);
    if (sk > latestSortKey) {
      latestSortKey = sk;
      latestSemTag = entry.semester;
    }
  }

  const excludedSet = new Set(rules.excludedCodes);
  const prioritySet = new Set(rules.priorityNextTerm);
  const retakeSet = new Set(rules.retakeCodes);

  // Build candidate pool: remaining compulsory courses + recommended electives + retake courses + custom courses
  const poolMap = new Map();

  for (const cat of COURSES) {
    const code = normalizeCode(cat.code);
    if (excludedSet.has(code)) continue;
    const isCompleted = completedSet.has(code);
    const isInProg = inProgressSet.has(code);
    if (isCompleted && !retakeSet.has(code)) continue;
    if (isInProg && !retakeSet.has(code)) continue;

    // Include compulsory courses, recommended electives for chosen track, or explicitly pinned/prioritized electives
    const isCompulsory = !cat.electiveGroup;
    const isChosenElective =
      recommendedElectives.has(code) ||
      Boolean(rules.pinnedCourses[code]) ||
      prioritySet.has(code) ||
      retakeSet.has(code);

    if (!isCompulsory && !isChosenElective) continue;

    poolMap.set(code, {
      code,
      name: cat.name,
      credits: Number(cat.credits || 0),
      catalogSemesterNum: Number(String(cat.semester || '').replace('HK', '')) || 8,
      isGenEd: isGenEdOrPolitics(cat),
      isHeavy: isHeavyCourse(cat),
      isRetake: retakeSet.has(code),
      isCustom: false,
      prerequisites: Array.isArray(cat.prerequisites) ? cat.prerequisites : [],
    });
  }

  // Add user's custom non-curriculum / free-elective courses
  for (const custom of rules.customCourses) {
    if (completedSet.has(custom.code) && !retakeSet.has(custom.code)) continue;
    if (excludedSet.has(custom.code)) continue;
    if (!poolMap.has(custom.code)) {
      poolMap.set(custom.code, {
        code: custom.code,
        name: custom.name,
        credits: custom.credits,
        catalogSemesterNum: 6,
        isGenEd: isGenEdOrPolitics(custom),
        isHeavy: false,
        isRetake: retakeSet.has(custom.code),
        isCustom: true,
        prerequisites: [],
      });
    }
  }

  const termSlots = generateFutureSemesterLabels(latestSemTag, profile.enableSummerTerm ? 12 : 9, profile.enableSummerTerm);

  // Ensure any custom pinned semester label exists in termSlots
  const labelToIndex = new Map();
  termSlots.forEach((slot, idx) => {
    labelToIndex.set(slot.label.toUpperCase(), idx);
    labelToIndex.set(slot.id.toUpperCase(), idx);
  });

  const pinnedBySlot = new Map(); // slotIdx -> course[]
  const pinWarnings = [];

  for (const [rawCode, rawTarget] of Object.entries(rules.pinnedCourses)) {
    const code = normalizeCode(rawCode);
    const course = poolMap.get(code);
    if (!course) continue;
    const targetKey = String(rawTarget || '').trim().toUpperCase();
    let idx = labelToIndex.get(targetKey);
    if (idx === undefined) {
      // Append custom term label
      const isSummer = isSummerSemesterTag(rawTarget);
      idx = termSlots.length;
      termSlots.push({ id: rawTarget.trim(), label: rawTarget.trim(), isSummer });
      labelToIndex.set(targetKey, idx);
    }
    const list = pinnedBySlot.get(idx) || [];
    list.push(course);
    pinnedBySlot.set(idx, list);
  }

  // Also map customCourses with targetSemester into pinnedBySlot if not already pinned
  for (const custom of rules.customCourses) {
    if (!custom.targetSemester || rules.pinnedCourses[custom.code]) continue;
    const course = poolMap.get(custom.code);
    if (!course) continue;
    const targetKey = custom.targetSemester.toUpperCase();
    let idx = labelToIndex.get(targetKey);
    if (idx === undefined) {
      idx = termSlots.length;
      termSlots.push({
        id: custom.targetSemester,
        label: custom.targetSemester,
        isSummer: isSummerSemesterTag(custom.targetSemester),
      });
      labelToIndex.set(targetKey, idx);
    }
    const list = pinnedBySlot.get(idx) || [];
    if (!list.some((x) => x.code === course.code)) {
      list.push(course);
      pinnedBySlot.set(idx, list);
    }
  }

  const scheduledSet = new Set();
  const simulatedCompleted = new Set([...completedSet, ...inProgressSet]);
  const semesters = [];
  const warnings = [];

  // Target credit adjustments for graduation goal
  const mainCap = profile.graduationGoal === 'early'
    ? Math.min(24, profile.targetCreditsMainTerm + 2)
    : profile.graduationGoal === 'high_gpa'
      ? Math.max(12, profile.targetCreditsMainTerm - 2)
      : profile.targetCreditsMainTerm;
  const heavyCap = profile.graduationGoal === 'high_gpa'
    ? Math.min(profile.maxHeavyPerTerm, 2)
    : profile.maxHeavyPerTerm;

  for (let idx = 0; idx < termSlots.length; idx++) {
    const slot = termSlots[idx];
    const cap = slot.isSummer ? profile.targetCreditsSummer : mainCap;
    const termCourses = [];
    let termCredits = 0;
    let heavyCount = 0;
    let genEdCount = 0;

    // 1. Place pinned courses for this slot first & validate TQ/SHT
    const pinnedHere = pinnedBySlot.get(idx) || [];
    const pinnedCodesHere = new Set(pinnedHere.map((c) => c.code));

    for (const c of pinnedHere) {
      if (scheduledSet.has(c.code)) continue;
      if (!c.isCustom) {
        const prereqCheck = evaluateEligibility(
          c.code,
          Array.from(simulatedCompleted),
          Array.from(pinnedCodesHere)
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

    // 2. Score and fill remaining eligible unpinned courses
    const remainingUnpinned = Array.from(poolMap.values()).filter(
      (c) => !scheduledSet.has(c.code) && !rules.pinnedCourses[c.code]
    );

    const eligibleNow = [];
    const currentCodesSet = new Set(termCourses.map((c) => c.code));

    for (const c of remainingUnpinned) {
      if (c.isCustom) {
        eligibleNow.push(c);
        continue;
      }
      const check = evaluateEligibility(c.code, Array.from(simulatedCompleted), Array.from(currentCodesSet));
      if (check.eligible) {
        eligibleNow.push(c);
      }
    }

    // Sort candidates according to personalized learning style
    eligibleNow.sort((a, b) => {
      const score = (c) => {
        let s = 0;
        // User explicit priority for next term
        if (idx === 0 && prioritySet.has(c.code)) s += 500;
        if (c.isRetake) s += 120;

        // Summer term prefers gen-ed, retake, or lighter courses; avoids heavy capstones
        if (slot.isSummer) {
          if (c.isHeavy) s -= 300;
          if (c.isGenEd || c.isRetake || c.isCustom) s += 140;
          if (c.credits <= 3) s += 40;
        } else {
          // Apply genEdStrategy
          if (profile.genEdStrategy === 'defer') {
            s += c.isGenEd ? -120 : 60;
          } else if (profile.genEdStrategy === 'early') {
            s += c.isGenEd ? 110 : 0;
          } else if (profile.genEdStrategy === 'spread') {
            s += c.isGenEd ? 20 : 40;
          }
        }

        // Earlier catalog semesters slightly preferred to unblock chains, without forcing rigid order
        s += (10 - c.catalogSemesterNum) * 12;
        return s;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return a.code.localeCompare(b.code);
    });

    for (const c of eligibleNow) {
      if (scheduledSet.has(c.code)) continue;
      if (slot.isSummer && c.isHeavy) continue;
      if (c.credits > 0 && termCredits + c.credits > cap) continue;
      if (!slot.isSummer && c.isHeavy && heavyCount >= heavyCap) continue;
      if (!slot.isSummer && profile.genEdStrategy === 'spread' && c.isGenEd && genEdCount >= 2) continue;

      termCourses.push({ ...c, pinned: false });
      scheduledSet.add(c.code);
      termCredits += c.credits;
      if (c.isHeavy) heavyCount += 1;
      if (c.isGenEd) genEdCount += 1;
    }

    if (termCourses.length > 0) {
      for (const c of termCourses) {
        simulatedCompleted.add(c.code);
      }
      const notes = [];
      if (slot.isSummer) notes.push('Kỳ Hè giảm tải / cải thiện');
      if (termCourses.some((c) => c.pinned)) notes.push('Có môn bạn tự ghim');
      if (heavyCount > 0) notes.push(`${heavyCount} môn nặng/đồ án`);

      semesters.push({
        semester: slot.label,
        isSummer: slot.isSummer,
        courses: termCourses.map((c) => c.code),
        courseDetails: termCourses.map((c) => ({
          code: c.code,
          name: c.name,
          credits: c.credits,
          pinned: c.pinned,
          isGenEd: c.isGenEd,
          isHeavy: c.isHeavy,
          isRetake: c.isRetake,
          isCustom: c.isCustom,
        })),
        totalCredits: termCredits,
        notes: notes.join(' • ') || 'Tối ưu theo phong cách học của bạn',
      });
    }

    if (scheduledSet.size >= poolMap.size) break;
  }

  const unscheduled = Array.from(poolMap.values())
    .filter((c) => !scheduledSet.has(c.code))
    .map((c) => c.code);
  if (unscheduled.length > 0) {
    warnings.push(`Còn ${unscheduled.length} môn chưa xếp được trong khung kỳ dự kiến (kiểm tra lại điều kiện TQ): ${unscheduled.slice(0, 6).join(', ')}`);
  }

  return {
    track: trackId,
    profile,
    rules,
    semesters,
    pinWarnings,
    warnings,
    unscheduled,
    generatedAt: new Date().toISOString(),
  };
}

module.exports = {
  DEFAULT_LEARNING_PROFILE,
  DEFAULT_ROADMAP_RULES,
  VALID_GEN_ED_STRATEGIES,
  VALID_GRADUATION_GOALS,
  normalizeLearningProfile,
  normalizeRoadmapRules,
  isGenEdOrPolitics,
  isHeavyCourse,
  classifyCourseDomain,
  analyzeLearningStyle,
  buildPersonalizedRoadmap,
};
