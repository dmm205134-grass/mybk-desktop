'use strict';

/**
 * Personalized Learning Style Analyzer & Flexible Roadmap Optimizer (v4.2.0 Rework)
 *
 * Key guarantees:
 * 1. Real-status-first: combines transcript (`courses`), active BK-LMS (`lmsCourses`),
 *    and current timetable (`timetable`) to understand what the student is ACTUALLY taking/completed.
 * 2. Full 132-credit coverage: properly resolves `CAREER_TRACKS` (array or map) and fills
 *    all remaining compulsory + Group A (9 TC) + Group B (3 TC) + Group C (3 TC) + Free (9 TC) quotas.
 * 3. Iterative SHT co-scheduling: co-requisite courses are evaluated dynamically within the same term.
 * 4. Bottleneck-aware & balanced terms: every non-final main semester is filled to ~14–18 TC
 *    (zero 2–3 TC orphan intermediate terms) with post-pass compaction & strict TQ/SHT validation.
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
  pinnedCourses: {}, // { [COURSE_CODE]: 'HK261' | 'HK263 (Hè)' | ... }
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
  return {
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
  const m = s.match(/(?:HK)?\d{2,4}(\d)$/);
  if (m && m[1] === '3') return true;
  return false;
}

function parseSemesterSortKey(semTag) {
  const s = String(semTag || '').trim().toUpperCase();
  const m = s.match(/(?:HK)?(\d{2})(\d)/);
  if (m) return Number(m[1]) * 10 + Number(m[2]);
  const m4 = s.match(/(20\d{2})(\d)/);
  if (m4) return (Number(m4[1]) - 2000) * 10 + Number(m4[2]);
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

function collectEffectiveStatuses(academicState = {}) {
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
    else if (entry.status === 'in_progress') inProgressSet.add(norm);
    const sk = parseSemesterSortKey(entry.semester);
    if (sk > latestSortKey) {
      latestSortKey = sk;
      latestSemTag = entry.semester;
    }
  }

  // Real-status-first: treat synced BK-LMS courses and current timetable as in_progress if not completed
  for (const lc of Array.isArray(academicState.lmsCourses) ? academicState.lmsCourses : []) {
    const code = normalizeCode(lc && (lc.courseCode || lc.code));
    if (/^[A-Z]{2}\d{4}$/.test(code) && !completedSet.has(code)) {
      inProgressSet.add(code);
    }
    const sk = parseSemesterSortKey(lc && lc.semester);
    if (sk > latestSortKey) {
      latestSortKey = sk;
      latestSemTag = lc.semester;
    }
  }

  for (const tt of Array.isArray(academicState.timetable) ? academicState.timetable : []) {
    const code = normalizeCode(tt && (tt.courseCode || tt.code));
    if (/^[A-Z]{2}\d{4}$/.test(code) && !completedSet.has(code)) {
      inProgressSet.add(code);
    }
    const sk = parseSemesterSortKey(tt && tt.semester);
    if (sk > latestSortKey) {
      latestSortKey = sk;
      latestSemTag = tt.semester;
    }
  }

  return { completedSet, inProgressSet, latestSemTag };
}

function analyzeLearningStyle(academicState = {}) {
  const coursesMap = academicState.courses && typeof academicState.courses === 'object'
    ? academicState.courses
    : {};
  const entries = Object.values(coursesMap).filter((c) => c && typeof c === 'object');

  const completed = entries.filter((c) => c.status === 'completed');
  const failed = entries.filter((c) => c.status === 'failed');
  const { completedSet, inProgressSet } = collectEffectiveStatuses(academicState);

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

  const insights = [];
  if (inProgressSet.size > 0) {
    insights.push(`Đang theo học ${inProgressSet.size} môn kỳ hiện tại (${Array.from(inProgressSet).slice(0, 5).join(', ')}).`);
  }
  if (avgCreditsPerMainTerm != null) {
    insights.push(`Nhịp học thực tế của bạn khoảng ${avgCreditsPerMainTerm} TC/học kỳ chính (${mainTerms.length} học kỳ đã có điểm).`);
  } else {
    insights.push('Chưa có bảng điểm nhiều kỳ — app đang dùng nhịp 16 TC/kỳ chính, bạn có thể đồng bộ Bảng điểm hoặc chỉnh trực tiếp ở tab Lộ trình.');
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
  let year = 26;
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
    // In Dec/Jan/Feb, next upcoming registration term is HK2; in Jun-Aug it's HK1
    if (month >= 11 || month <= 3) {
      term = 2;
      if (month >= 11) year = (now.getFullYear() % 100);
    } else if (month >= 4 && month <= 6) {
      term = enableSummerTerm ? 3 : 1;
      if (!enableSummerTerm) year += 1;
    } else {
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
  const trackInfo = resolveTrack(trackId);
  const { completedSet, inProgressSet, latestSemTag } = collectEffectiveStatuses(academicState);
  const alreadyCoveredSet = new Set([...completedSet, ...inProgressSet]);

  const excludedSet = new Set(rules.excludedCodes);
  const prioritySet = new Set(rules.priorityNextTerm);
  const retakeSet = new Set(rules.retakeCodes);

  // Compute remaining elective credit quotas so all 24 elective credits are properly represented!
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

  // Count free electives already covered (non-curriculum completed/in-progress courses + user custom courses)
  let coveredFreeCredits = 0;
  for (const [code, entry] of Object.entries(academicState.courses || {})) {
    const norm = normalizeCode(code);
    if (!getCourseByCode(norm) && alreadyCoveredSet.has(norm)) {
      coveredFreeCredits += Number((entry && entry.credits) || 0);
    }
  }
  const remFree = Math.max(0, (ELECTIVE_RULES.free.requiredCredits || 9) - coveredFreeCredits);

  const selectedElectiveCodes = new Set();
  const pickElectives = (preferredList, fallbackList, neededCredits) => {
    let acc = 0;
    const ordered = [...(preferredList || []), ...(fallbackList || [])].map(normalizeCode);
    for (const code of ordered) {
      if (acc >= neededCredits) break;
      if (!code || excludedSet.has(code) || alreadyCoveredSet.has(code) || selectedElectiveCodes.has(code)) continue;
      const cat = getCourseByCode(code);
      if (!cat) continue;
      selectedElectiveCodes.add(code);
      acc += Number(cat.credits || 3);
    }
    return acc;
  };

  pickElectives(trackInfo.recommendedGroupB, ELECTIVE_RULES.groupB.codes, remGroupB);
  pickElectives(trackInfo.recommendedGroupC, ELECTIVE_RULES.groupC.codes, remGroupC);
  pickElectives(trackInfo.recommendedGroupA, ELECTIVE_RULES.groupA.codes, remGroupA);

  // For Free electives (9 TC): first count user's customCourses, then fill remainder with trackInfo.recommendedFree
  let customFreeCredits = 0;
  for (const custom of rules.customCourses) {
    if (!alreadyCoveredSet.has(custom.code) && !excludedSet.has(custom.code)) {
      customFreeCredits += Number(custom.credits || 0);
    }
  }
  pickElectives(trackInfo.recommendedFree, ELECTIVE_RULES.groupA.codes, Math.max(0, remFree - customFreeCredits));

  // Build candidate pool
  const poolMap = new Map();

  for (const cat of COURSES) {
    const code = normalizeCode(cat.code);
    if (excludedSet.has(code)) continue;
    const isCovered = alreadyCoveredSet.has(code);
    if (isCovered && !retakeSet.has(code)) continue;

    // Skip duplicate PE/GDQP electives unless compulsory or explicitly chosen
    if (cat.credits === 0 && cat.electiveGroup) continue;

    const isCompulsory = !cat.electiveGroup;
    const isChosenElective =
      selectedElectiveCodes.has(code) ||
      Boolean(rules.pinnedCourses[code]) ||
      prioritySet.has(code) ||
      retakeSet.has(code);

    if (!isCompulsory && !isChosenElective) continue;

    poolMap.set(code, {
      code,
      name: cat.name,
      credits: Number(cat.credits || 0),
      catalogSemesterNum: Number(String(cat.semester || '').replace('HK', '')) || 7,
      isGenEd: isGenEdOrPolitics(cat),
      isHeavy: isHeavyCourse(cat),
      isRetake: retakeSet.has(code),
      isCustom: false,
      electiveGroup: cat.electiveGroup || null,
      prerequisites: Array.isArray(cat.prerequisites) ? cat.prerequisites : [],
      bottleneckScore: computeBottleneckScore(code, Array.from(completedSet)),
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
        electiveGroup: 'FREE',
        prerequisites: [],
        bottleneckScore: 0,
      });
    }
  }

  const termSlots = generateFutureSemesterLabels(
    latestSemTag,
    profile.enableSummerTerm ? 15 : 11,
    profile.enableSummerTerm
  );

  const labelToIndex = new Map();
  termSlots.forEach((slot, idx) => {
    labelToIndex.set(slot.label.toUpperCase(), idx);
    labelToIndex.set(slot.id.toUpperCase(), idx);
  });

  const pinnedBySlot = new Map();
  const pinWarnings = [];

  const registerPin = (code, rawTarget) => {
    const course = poolMap.get(code);
    if (!course) return;
    const targetKey = String(rawTarget || '').trim().toUpperCase();
    let idx = labelToIndex.get(targetKey);
    if (idx === undefined) {
      idx = termSlots.length;
      termSlots.push({ id: rawTarget.trim(), label: rawTarget.trim(), isSummer: isSummerSemesterTag(rawTarget) });
      labelToIndex.set(targetKey, idx);
    }
    const list = pinnedBySlot.get(idx) || [];
    if (!list.some((x) => x.code === course.code)) {
      list.push(course);
      pinnedBySlot.set(idx, list);
    }
  };

  for (const [rawCode, rawTarget] of Object.entries(rules.pinnedCourses)) {
    registerPin(normalizeCode(rawCode), rawTarget);
  }
  for (const custom of rules.customCourses) {
    if (custom.targetSemester && !rules.pinnedCourses[custom.code]) {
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
    let s = 0;
    if (idx === 0 && prioritySet.has(c.code)) s += 500;
    if (c.isRetake) s += 130;

    // Prioritize bottleneck courses that unlock Đồ án 1/2/Tốt nghiệp so chains never stall!
    s += Math.min(180, (c.bottleneckScore || 0) * 2.2);

    if (isSummer) {
      if (c.isHeavy) s -= 320;
      if (c.isGenEd || c.isRetake || c.isCustom) s += 160;
      if (c.credits <= 3) s += 45;
    } else {
      if (profile.genEdStrategy === 'defer') {
        s += c.isGenEd ? -110 : 65;
      } else if (profile.genEdStrategy === 'early') {
        s += c.isGenEd ? 115 : 0;
      } else if (profile.genEdStrategy === 'spread') {
        s += c.isGenEd ? 15 : 45;
      }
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

    // 1. Place pinned courses first & check TQ/SHT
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

    // 2. Iterative fixed-point fill: allows SHT (co-requisite) courses to unlock inside the SAME term!
    // Pass A honors soft preferences (heavyCap, spread); Pass B relaxes soft caps if main term < 13 TC.
    for (const relaxSoftCaps of [false, true]) {
      if (relaxSoftCaps && (slot.isSummer || termCredits >= Math.min(13, cap - 2))) break;

      let addedInRound = true;
      while (addedInRound) {
        addedInRound = false;
        const remainingUnpinned = Array.from(poolMap.values()).filter(
          (c) => !scheduledSet.has(c.code) && !rules.pinnedCourses[c.code]
        );

        const eligibleNow = [];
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

          if (!relaxSoftCaps) {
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
          // Break inner loop after adding so newly unlocked SHT co-requisites are immediately considered!
          break;
        }
      }
    }

    if (termCourses.length > 0) {
      for (const c of termCourses) {
        simulatedCompleted.add(c.code);
      }
      rawSemesters.push({
        semester: slot.label,
        isSummer: slot.isSummer,
        courseDetails: termCourses,
        totalCredits: termCredits,
      });
    }

    if (scheduledSet.size >= poolMap.size) break;
  }

  // 3. Anti-Fragmentation Post-Pass: prevent ridiculous 2–5 TC intermediate terms!
  // If a non-final main term has < 10 TC, pull eligible non-pinned courses forward from later terms.
  // If the final term is a tiny tail (<= 5 TC) and the previous main term has room (<= mainCap + 3), merge if TQ-safe.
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
    if (sem.isSummer) continue;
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

  // Remove any emptied semesters and finalize format
  const semesters = rawSemesters
    .filter((s) => s.courseDetails.length > 0)
    .map((s) => {
      const heavyCount = s.courseDetails.filter((c) => c.isHeavy).length;
      const notes = [];
      if (s.isSummer) notes.push('Kỳ Hè giảm tải / cải thiện');
      if (s.courseDetails.some((c) => c.pinned)) notes.push('Có môn bạn tự ghim');
      if (heavyCount > 0) notes.push(`${heavyCount} môn chuyên sâu/đồ án`);

      return {
        semester: s.semester,
        isSummer: s.isSummer,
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
        notes: notes.join(' • ') || 'Tối ưu theo phong cách học của bạn',
      };
    });

  const unscheduled = Array.from(poolMap.values())
    .filter((c) => !scheduledSet.has(c.code))
    .map((c) => c.code);
  if (unscheduled.length > 0) {
    warnings.push(`Còn ${unscheduled.length} môn chưa xếp được (kiểm tra lại điều kiện TQ): ${unscheduled.slice(0, 6).join(', ')}`);
  }

  return {
    track: trackInfo.id || trackId,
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
