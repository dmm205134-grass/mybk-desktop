/**
 * MyBK Desktop v4.0.0 — 5-Tab Academic Study Planner & ĐKMH Assistant (`🎓 Lộ trình & ĐKMH`, Ctrl+7)
 * Tabs:
 * 1. overview  — Tổng quan & Đồng bộ (132 TC, TKB hiện tại, Lịch thi, Deadlines LMS, Sync 3 tầng)
 * 2. courses   — Tóm tắt môn (57+ môn TKVM K2024, trạng thái, Tóm tắt AI cache cục bộ)
 * 3. roadmap   — Lộ trình 8 kỳ (3 định hướng TKVM, cảnh báo nút cổ chai TQ/SHT/KN, AI Roadmap)
 * 4. dkmh      — Xếp lịch ĐKMH (lưới tuần T2–T7 Tiết 1–16, 2–3 phương án, Highlight ĐKMH, Copy, .ics)
 * 5. reminders — Nhắc nhở & Điện thoại (LMS 3d/24h/3h, ĐKMH, giờ yên tĩnh, ntfy.sh & Telegram DPAPI)
 */
function hcmutGrade10To4(g10) {
  const n = Number(g10);
  if (!Number.isFinite(n)) return 0;
  if (n >= 8.5) return 4.0;
  if (n >= 8.0) return 3.5;
  if (n >= 7.0) return 3.0;
  if (n >= 6.5) return 2.5;
  if (n >= 5.5) return 2.0;
  if (n >= 5.0) return 1.5;
  if (n >= 4.0) return 1.0;
  return 0.0;
}

window.simulateRetakeGpa = function simulateRetakeGpa(courses = [], overrides = {}) {
  const list = Array.isArray(courses) ? courses : Object.values(courses || {});
  const ov = overrides && typeof overrides === 'object' ? overrides : {};
  let totalCredits = 0;
  let curSum4 = 0;
  let curSum10 = 0;
  let projSum4 = 0;
  let projSum10 = 0;
  let modifiedCount = 0;

  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    const code = String(c.code || '').trim().toUpperCase();
    if (!code || /^PE\d/i.test(code) || /^MI\d/i.test(code)) continue; // Exclude PE & GDQP
    const credits = Number(c.credits) || 0;
    if (credits <= 0) continue;
    const hasGrade10 = c.grade10 !== null && c.grade10 !== undefined && Number.isFinite(Number(c.grade10));
    const hasGrade4 = c.grade4 !== null && c.grade4 !== undefined && Number.isFinite(Number(c.grade4));
    if (!hasGrade10 && !hasGrade4) continue;
    if (c.status !== 'completed' && c.status !== 'failed') continue;

    const g10 = hasGrade10 ? Number(c.grade10) : Number(c.grade4) * 2.5;
    const g4 = hasGrade4 ? Number(c.grade4) : hcmutGrade10To4(g10);

    totalCredits += credits;
    curSum10 += g10 * credits;
    curSum4 += g4 * credits;

    if (Object.prototype.hasOwnProperty.call(ov, code) && Number.isFinite(Number(ov[code]))) {
      const newG10 = Math.max(0, Math.min(10, Number(ov[code])));
      const newG4 = hcmutGrade10To4(newG10);
      projSum10 += newG10 * credits;
      projSum4 += newG4 * credits;
      modifiedCount += 1;
    } else {
      projSum10 += g10 * credits;
      projSum4 += g4 * credits;
    }
  }

  const currentGpa4 = totalCredits > 0 ? Math.round((curSum4 / totalCredits) * 100) / 100 : 0;
  const currentGpa10 = totalCredits > 0 ? Math.round((curSum10 / totalCredits) * 100) / 100 : 0;
  const projectedGpa4 = totalCredits > 0 ? Math.round((projSum4 / totalCredits) * 100) / 100 : 0;
  const projectedGpa10 = totalCredits > 0 ? Math.round((projSum10 / totalCredits) * 100) / 100 : 0;

  return {
    totalCredits,
    modifiedCount,
    currentGpa4,
    currentGpa10,
    projectedGpa4,
    projectedGpa10,
    delta4: Math.round((projectedGpa4 - currentGpa4) * 100) / 100,
    delta10: Math.round((projectedGpa10 - currentGpa10) * 100) / 100,
  };
};

function parseExamDateTime(ex) {
  if (!ex || typeof ex !== 'object') return null;
  let startDate = null;
  if (ex.startAt) {
    const d = new Date(ex.startAt);
    if (!Number.isNaN(d.getTime())) startDate = d;
  }
  const timeStr = String(ex.time || ex.startTime || '').trim();
  const timeMatches = [...timeStr.matchAll(/(\d{1,2})\s*[:hH]\s*(\d{2})/g)];
  const parsedStartHr = timeMatches[0] ? Number(timeMatches[0][1]) : null;
  const parsedStartMin = timeMatches[0] ? Number(timeMatches[0][2]) : 0;
  const parsedEndHr = timeMatches[1] ? Number(timeMatches[1][1]) : null;
  const parsedEndMin = timeMatches[1] ? Number(timeMatches[1][2]) : 0;

  if (!startDate && ex.date) {
    const ds = String(ex.date).trim();
    const dmy = ds.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    const ymd = ds.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/);
    if (dmy) {
      startDate = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), parsedStartHr ?? 7, parsedStartMin ?? 30, 0, 0);
    } else if (ymd) {
      startDate = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), parsedStartHr ?? 7, parsedStartMin ?? 30, 0, 0);
    }
  }
  if (!startDate || Number.isNaN(startDate.getTime())) return null;

  const startHourFloat = parsedStartHr != null
    ? parsedStartHr + (parsedStartMin || 0) / 60
    : startDate.getHours() + startDate.getMinutes() / 60;
  const endHourFloat = parsedEndHr != null
    ? Math.max(startHourFloat + 0.5, parsedEndHr + (parsedEndMin || 0) / 60)
    : startHourFloat + 1.5;

  return {
    ...ex,
    _startDate: startDate,
    _startMs: startDate.getTime(),
    _startHour: Math.max(6, Math.min(21, startHourFloat)),
    _endHour: Math.max(6.5, Math.min(22, endHourFloat)),
  };
}

window.filterNearExams = function filterNearExams(exams = [], nowMs = Date.now(), maxDaysAhead = 45) {
  const list = Array.isArray(exams) ? exams : [];
  const today = new Date(nowMs);
  const startOfTodayMs = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0).getTime();
  const cutoffMs = startOfTodayMs + Math.max(1, Number(maxDaysAhead) || 45) * 86400000;
  return list
    .map(parseExamDateTime)
    .filter((item) => item && item._startMs >= startOfTodayMs && item._startMs <= cutoffMs)
    .sort((a, b) => a._startMs - b._startMs);
};

window.buildRoadmapSCurveSvgPath = function buildRoadmapSCurveSvgPath(x1, y1, x2, y2) {
  const sx = Math.round(Number(x1) || 0);
  const sy = Math.round(Number(y1) || 0);
  const ex = Math.round(Number(x2) || 0);
  const ey = Math.round(Number(y2) || 0);
  const midY = Math.round((sy + ey) / 2);
  return `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
};

window.buildMindmapBezierSvgPath = function buildMindmapBezierSvgPath(x1, y1, x2, y2) {
  const sx = Math.round(Number(x1) || 0);
  const sy = Math.round(Number(y1) || 0);
  const ex = Math.round(Number(x2) || 0);
  const ey = Math.round(Number(y2) || 0);
  const dx = Math.max(42, Math.round(Math.abs(ex - sx) * 0.48));
  const c1x = sx + (ex >= sx ? dx : -dx);
  const c2x = ex - (ex >= sx ? dx : -dx);
  return `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ey}, ${ex} ${ey}`;
};

window.traceRoadmapDependencyChain = function traceRoadmapDependencyChain(originCode, graph = {}, options = {}) {
  const start = String(originCode || '').trim().toUpperCase();
  const prereqsByCode = graph.prereqsByCode || {};
  const dependentsByCode = graph.dependentsByCode || {};
  const includeKN = Boolean(options && options.includeKN);
  const allowedTypes = includeKN ? new Set(['TQ', 'SHT', 'KN']) : new Set(['TQ', 'SHT']);
  const relatedCodes = new Set();
  const edges = [];
  const seenEdge = new Set();

  if (!start) return { originCode: '', relatedCodes: [], edges: [] };
  relatedCodes.add(start);

  const pushEdge = (from, to, type) => {
    const key = `${from}->${to}:${type}`;
    if (seenEdge.has(key)) return;
    seenEdge.add(key);
    edges.push({ from, to, type });
  };

  // Upstream walk (prerequisites)
  const upQueue = [start];
  const upVisited = new Set([start]);
  while (upQueue.length > 0) {
    const cur = upQueue.shift();
    const reqs = Array.isArray(prereqsByCode[cur]) ? prereqsByCode[cur] : [];
    for (const p of reqs) {
      if (!p || !p.code || !allowedTypes.has(String(p.type || '').toUpperCase())) continue;
      const pCode = String(p.code).trim().toUpperCase();
      const pType = String(p.type).toUpperCase();
      relatedCodes.add(pCode);
      pushEdge(pCode, cur, pType);
      if (!upVisited.has(pCode)) {
        upVisited.add(pCode);
        upQueue.push(pCode);
      }
    }
  }

  // Downstream walk (dependents)
  const downQueue = [start];
  const downVisited = new Set([start]);
  while (downQueue.length > 0) {
    const cur = downQueue.shift();
    const deps = Array.isArray(dependentsByCode[cur]) ? dependentsByCode[cur] : [];
    for (const d of deps) {
      if (!d || !d.code || !allowedTypes.has(String(d.type || '').toUpperCase())) continue;
      const dCode = String(d.code).trim().toUpperCase();
      const dType = String(d.type).toUpperCase();
      relatedCodes.add(dCode);
      pushEdge(cur, dCode, dType);
      if (!downVisited.has(dCode)) {
        downVisited.add(dCode);
        downQueue.push(dCode);
      }
    }
  }

  return {
    originCode: start,
    relatedCodes: Array.from(relatedCodes),
    edges,
  };
};

window.buildRoadmapPathModel = function buildRoadmapPathModel({
  curriculum = {},
  state = {},
  courseMaterials = {},
  personalizedPlan = null,
} = {}) {
  const catalogCourses = Array.isArray(curriculum.courses) ? curriculum.courses : [];
  const stateCourses = (state && state.courses && typeof state.courses === 'object') ? state.courses : {};
  const lmsCourses = (state && Array.isArray(state.lmsCourses)) ? state.lmsCourses : [];
  const timetable = (state && Array.isArray(state.timetable)) ? state.timetable : [];
  const customCourses =
    state && state.customRoadmapRules && Array.isArray(state.customRoadmapRules.customCourses)
      ? state.customRoadmapRules.customCourses
      : [];
  const materialsMap = courseMaterials && typeof courseMaterials === 'object' ? courseMaterials : {};

  const isExcludedNonCredit = (code, cat, credits) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return true;
    if (cat === 'non_credit') return true;
    if (/^(PE|MI|SA|SK)\d/i.test(c)) return true;
    if (Number(credits) <= 0) return true;
    return false;
  };

  // Merge catalog + custom + synced credit-bearing courses
  const courseMap = new Map();
  for (const c of catalogCourses) {
    if (!c || !c.code) continue;
    const code = String(c.code).trim().toUpperCase();
    const sc = stateCourses[code];
    const effectiveCredits =
      sc && sc.manualOverride && Number.isFinite(Number(sc.credits))
        ? Math.max(0, Math.min(15, Math.round(Number(sc.credits))))
        : Number(c.credits) || 0;
    if (isExcludedNonCredit(code, c.category, effectiveCredits)) continue;
    courseMap.set(code, {
      code,
      name: c.name || code,
      nameEn: c.nameEn || '',
      credits: effectiveCredits,
      semester: c.semester || 'ELECTIVE',
      category: c.category || 'compulsory',
      electiveGroup: c.electiveGroup || '',
      color: c.color || '#38bdf8',
      prerequisites: Array.isArray(c.prerequisites) ? c.prerequisites : [],
      isCustom: false,
    });
  }

  for (const cc of customCourses) {
    if (!cc || !cc.code) continue;
    const code = String(cc.code).trim().toUpperCase();
    if (courseMap.has(code) || isExcludedNonCredit(code, 'elective', cc.credits)) continue;
    courseMap.set(code, {
      code,
      name: cc.name || code,
      nameEn: '',
      credits: Number(cc.credits) || 3,
      semester: 'ELECTIVE',
      category: 'elective',
      electiveGroup: 'FREE',
      color: '#34d399',
      prerequisites: [],
      isCustom: true,
    });
  }

  for (const [rawCode, sc] of Object.entries(stateCourses)) {
    const code = String((sc && sc.code) || rawCode || '').trim().toUpperCase();
    if (!code || courseMap.has(code)) continue;
    const credits = Number(sc && sc.credits) || 0;
    if (isExcludedNonCredit(code, sc && sc.category, credits)) continue;
    courseMap.set(code, {
      code,
      name: (sc && sc.name) || code,
      nameEn: '',
      credits,
      semester: 'ELECTIVE',
      category: 'elective',
      electiveGroup: 'FREE',
      color: '#34d399',
      prerequisites: [],
      isCustom: true,
    });
  }

  // Also include active LMS/Timetable credit-bearing courses not yet in courseMap
  const activeHintMap = new Map();
  for (const lc of lmsCourses) {
    const code = String((lc && (lc.courseCode || lc.code)) || '').trim().toUpperCase();
    if (!code || !/^[A-Z]{2}\d{4}$/.test(code)) continue;
    if (!activeHintMap.has(code)) activeHintMap.set(code, { name: (lc && lc.name) || code, source: 'lms' });
  }
  for (const tt of timetable) {
    const code = String((tt && (tt.courseCode || tt.code)) || '').trim().toUpperCase();
    if (!code || !/^[A-Z]{2}\d{4}$/.test(code)) continue;
    if (!activeHintMap.has(code)) activeHintMap.set(code, { name: (tt && (tt.courseName || tt.name)) || code, source: 'timetable' });
  }
  for (const [code, hint] of activeHintMap.entries()) {
    if (courseMap.has(code)) continue;
    const sc = stateCourses[code];
    const credits = Number(sc && sc.credits) > 0 ? Number(sc.credits) : 3;
    if (isExcludedNonCredit(code, sc && sc.category, credits)) continue;
    courseMap.set(code, {
      code,
      name: (sc && sc.name) || hint.name || code,
      nameEn: '',
      credits,
      semester: 'ELECTIVE',
      category: 'elective',
      electiveGroup: 'FREE',
      color: '#34d399',
      prerequisites: [],
      isCustom: true,
    });
  }

  const completedSet = new Set();
  const inProgressSet = new Set();
  const failedSet = new Set();

  for (const [rawCode, sc] of Object.entries(stateCourses)) {
    const code = String((sc && sc.code) || rawCode || '').trim().toUpperCase();
    if (!code || !sc) continue;
    if (sc.status === 'completed') completedSet.add(code);
    else if (sc.status === 'in_progress') inProgressSet.add(code);
    else if (sc.status === 'failed') failedSet.add(code);
  }

  // Reconcile active LMS & Timetable courses as in_progress unless already completed, failed, or manually overridden
  for (const code of activeHintMap.keys()) {
    if (completedSet.has(code) || failedSet.has(code)) continue;
    const sc = stateCourses[code];
    if (sc && sc.manualOverride && sc.status && sc.status !== 'in_progress') continue;
    if (courseMap.has(code)) {
      inProgressSet.add(code);
    }
  }

  const prereqsByCode = {};
  const dependentsByCode = {};
  for (const [code, c] of courseMap.entries()) {
    prereqsByCode[code] = [];
    for (const p of c.prerequisites) {
      if (!p || !p.code) continue;
      const reqCode = String(p.code).trim().toUpperCase();
      const type = String(p.type || 'TQ').toUpperCase();
      prereqsByCode[code].push({ code: reqCode, type });
      if (!dependentsByCode[reqCode]) dependentsByCode[reqCode] = [];
      dependentsByCode[reqCode].push({ code, type });
    }
  }

  // Map upcoming semesters from Drag-and-Drop Board (personalizedPlan) -> Mindmap 2-way sync
  const plannedByCode = new Map();
  const plannedSemesters = [];
  if (personalizedPlan && Array.isArray(personalizedPlan.semesters)) {
    for (const sem of personalizedPlan.semesters) {
      if (!sem || !sem.semester) continue;
      const semId = String(sem.semester).trim();
      const isSummer = Boolean(sem.isSummer) || /3$/.test(semId.slice(0, 5));
      plannedSemesters.push({
        id: semId,
        isSummer,
        totalCredits: Number(sem.totalCredits) || 0,
      });
      const details = Array.isArray(sem.courseDetails)
        ? sem.courseDetails
        : Array.isArray(sem.courses)
          ? sem.courses.map((code) => (typeof code === 'string' ? { code } : code))
          : [];
      for (const item of details) {
        const cCode = String((item && item.code) || '').trim().toUpperCase();
        if (!cCode || plannedByCode.has(cCode)) continue;
        plannedByCode.set(cCode, { plannedSemester: semId, isPlannedSummer: isSummer });
      }
    }
  }

  const nodesByCode = {};
  for (const [code, c] of courseMap.entries()) {
    const reqs = prereqsByCode[code] || [];
    const blockedByTQ = reqs
      .filter((p) => p.type === 'TQ' && !completedSet.has(p.code))
      .map((p) => p.code);
    const shtReqs = reqs.filter((p) => p.type === 'SHT').map((p) => p.code);
    const missingSHT = shtReqs.filter((rc) => !completedSet.has(rc) && !inProgressSet.has(rc));
    const knReqs = reqs.filter((p) => p.type === 'KN').map((p) => p.code);

    // 5 canonical Roadmap node states: completed | in_progress | failed | unlocked | locked
    let nodeState = 'unlocked';
    if (completedSet.has(code)) {
      nodeState = 'completed';
    } else if (inProgressSet.has(code)) {
      nodeState = 'in_progress';
    } else if (failedSet.has(code)) {
      nodeState = 'failed';
    } else if (blockedByTQ.length > 0) {
      nodeState = 'locked';
    } else {
      nodeState = 'unlocked';
    }

    const mat = materialsMap[code];
    const lmsChapterCount = mat && Array.isArray(mat.chapters) ? mat.chapters.length : 0;
    // Completed courses keep their completed state; only upcoming/uncompleted courses sync plannedSemester from Board
    const planInfo = nodeState !== 'completed' ? plannedByCode.get(code) : null;

    nodesByCode[code] = {
      ...c,
      nodeState,
      rawStatus: completedSet.has(code)
        ? 'completed'
        : inProgressSet.has(code)
          ? 'in_progress'
          : failedSet.has(code)
            ? 'failed'
            : 'not_started',
      blockedByTQ,
      shtReqs,
      missingSHT,
      knReqs,
      dependents: dependentsByCode[code] || [],
      isRetake: failedSet.has(code),
      lmsChapterCount,
      plannedSemester: planInfo ? planInfo.plannedSemester : '',
      isPlannedSummer: planInfo ? planInfo.isPlannedSummer : false,
    };
  }

  // Build Semester Units (HK1..HK8) with S-Curve stepping coordinates
  const WAVE_X = [280, 168, 280, 392]; // ViewBox width 560: center -> left -> center -> right
  const ROW_GAP = 108;
  const TOP_PAD = 56;
  const semDefs = (Array.isArray(curriculum.semesters) && curriculum.semesters.length > 0
    ? curriculum.semesters
    : [
        { id: 'HK1', label: 'Học kỳ 1', order: 1 },
        { id: 'HK2', label: 'Học kỳ 2', order: 2 },
        { id: 'HK3', label: 'Học kỳ 3', order: 3 },
        { id: 'HK4', label: 'Học kỳ 4', order: 4 },
        { id: 'HK5', label: 'Học kỳ 5', order: 5 },
        { id: 'HK6', label: 'Học kỳ 6', order: 6 },
        { id: 'HK7', label: 'Học kỳ 7', order: 7 },
        { id: 'HK8', label: 'Học kỳ 8', order: 8 },
      ]
  ).filter((s) => s && s.id !== 'ELECTIVE');

  const units = [];
  for (const sem of semDefs) {
    const unitNodes = Object.values(nodesByCode).filter(
      (n) => n.category === 'compulsory' && n.semester === sem.id
    );
    const totalCredits = unitNodes.reduce((s, n) => s + (n.credits || 0), 0);
    const completedCredits = unitNodes
      .filter((n) => n.nodeState === 'completed')
      .reduce((s, n) => s + (n.credits || 0), 0);
    const inProgressCredits = unitNodes
      .filter((n) => n.nodeState === 'in_progress')
      .reduce((s, n) => s + (n.credits || 0), 0);
    const percent = totalCredits > 0 ? Math.min(100, Math.round((completedCredits / totalCredits) * 100)) : 0;

    const positionedNodes = unitNodes.map((n, idx) => ({
      ...n,
      x: WAVE_X[idx % WAVE_X.length],
      y: TOP_PAD + idx * ROW_GAP,
    }));

    const connectors = [];
    for (let i = 0; i < positionedNodes.length - 1; i += 1) {
      const a = positionedNodes[i];
      const b = positionedNodes[i + 1];
      const solid = a.nodeState === 'completed' || (a.nodeState === 'in_progress' && b.nodeState === 'in_progress');
      connectors.push({
        from: a.code,
        to: b.code,
        solid,
        d: window.buildRoadmapSCurveSvgPath(a.x, a.y, b.x, b.y),
      });
    }

    const stageHeight = positionedNodes.length > 0
      ? TOP_PAD * 2 + (positionedNodes.length - 1) * ROW_GAP
      : 100;

    units.push({
      id: sem.id,
      label: sem.label || sem.id,
      order: sem.order || units.length + 1,
      totalCredits,
      completedCredits,
      inProgressCredits,
      percent,
      hasInProgress: unitNodes.some((n) => n.nodeState === 'in_progress'),
      allCompleted: unitNodes.length > 0 && completedCredits >= totalCredits,
      stageWidth: 560,
      stageHeight,
      nodes: positionedNodes,
      connectors,
    });
  }

  // Determine current unit (last unit with in_progress, or first unit not 100% completed)
  let currentUnitId = '';
  const inProgUnits = units.filter((u) => u.hasInProgress);
  if (inProgUnits.length > 0) {
    currentUnitId = inProgUnits[inProgUnits.length - 1].id;
  } else {
    const firstIncomplete = units.find((u) => !u.allCompleted);
    currentUnitId = firstIncomplete ? firstIncomplete.id : (units[0] ? units[0].id : 'HK1');
  }
  for (const u of units) {
    u.isCurrent = u.id === currentUnitId;
  }

  // Elective branches (Group B, Group C, Group A, Free)
  const rulesMeta = curriculum.electiveRules || {};
  const branchDefs = [
    { key: 'B', id: 'groupB', label: (rulesMeta.groupB && rulesMeta.groupB.label) || 'Tự chọn Nhóm B (Quản lý)', requiredCredits: (rulesMeta.groupB && rulesMeta.groupB.requiredCredits) || 3, hintSemester: 'HK5' },
    { key: 'C', id: 'groupC', label: (rulesMeta.groupC && rulesMeta.groupC.label) || 'Tự chọn Nhóm C (Kỹ năng)', requiredCredits: (rulesMeta.groupC && rulesMeta.groupC.requiredCredits) || 3, hintSemester: 'HK6' },
    { key: 'A', id: 'groupA', label: (rulesMeta.groupA && rulesMeta.groupA.label) || 'Tự chọn chuyên ngành (Nhóm A)', requiredCredits: (rulesMeta.groupA && rulesMeta.groupA.requiredCredits) || 9, hintSemester: 'HK7' },
    { key: 'FREE', id: 'free', label: (rulesMeta.free && rulesMeta.free.label) || 'Tự chọn tự do', requiredCredits: (rulesMeta.free && rulesMeta.free.requiredCredits) || 9, hintSemester: 'HK8' },
  ];

  const electiveBranches = branchDefs.map((b) => {
    const branchNodes = Object.values(nodesByCode).filter(
      (n) => n.category !== 'compulsory' && (n.electiveGroup || 'FREE') === b.key
    );
    const completedCredits = branchNodes
      .filter((n) => n.nodeState === 'completed')
      .reduce((s, n) => s + (n.credits || 0), 0);
    const inProgressCredits = branchNodes
      .filter((n) => n.nodeState === 'in_progress')
      .reduce((s, n) => s + (n.credits || 0), 0);
    const percent = b.requiredCredits > 0
      ? Math.min(100, Math.round((completedCredits / b.requiredCredits) * 100))
      : 0;
    return {
      ...b,
      completedCredits,
      inProgressCredits,
      percent,
      nodes: branchNodes,
    };
  });

  // Capped CTĐT credit reconciliation matching academic-store.js (+ user creditOverrides)
  const rawOverrides = state && state.creditOverrides && typeof state.creditOverrides === 'object'
    ? state.creditOverrides
    : {};
  const defaultRequired = (curriculum.meta && Number(curriculum.meta.totalRequiredCredits)) || 132;
  const targetCredits =
    rawOverrides.targetCredits !== undefined && rawOverrides.targetCredits !== null && Number.isFinite(Number(rawOverrides.targetCredits))
      ? Math.max(60, Math.min(240, Math.round(Number(rawOverrides.targetCredits))))
      : defaultRequired;
  const completedAdjustment =
    rawOverrides.completedAdjustment !== undefined && rawOverrides.completedAdjustment !== null && Number.isFinite(Number(rawOverrides.completedAdjustment))
      ? Math.max(-100, Math.min(100, Math.round(Number(rawOverrides.completedAdjustment))))
      : 0;
  const manualCompletedCredits =
    rawOverrides.manualCompletedCredits !== undefined && rawOverrides.manualCompletedCredits !== null && rawOverrides.manualCompletedCredits !== '' && Number.isFinite(Number(rawOverrides.manualCompletedCredits))
      ? Math.max(0, Math.min(240, Math.round(Number(rawOverrides.manualCompletedCredits))))
      : null;
  const creditOverrides = { targetCredits, completedAdjustment, manualCompletedCredits };

  const totalRequiredCredits = targetCredits;
  const allNodes = Object.values(nodesByCode);
  const countedCompletedCourses = allNodes
    .filter((n) => n.nodeState === 'completed')
    .sort((a, b) => a.code.localeCompare(b.code));
  const countedInProgressCourses = allNodes
    .filter((n) => n.nodeState === 'in_progress')
    .sort((a, b) => a.code.localeCompare(b.code));

  const compulsoryDone = countedCompletedCourses
    .filter((n) => n.category === 'compulsory')
    .reduce((s, n) => s + (n.credits || 0), 0);
  const elecByKey = new Map(electiveBranches.map((b) => [b.key, b]));
  const rawB = (elecByKey.get('B') && elecByKey.get('B').completedCredits) || 0;
  const rawC = (elecByKey.get('C') && elecByKey.get('C').completedCredits) || 0;
  const rawA = (elecByKey.get('A') && elecByKey.get('A').completedCredits) || 0;
  const rawFree = (elecByKey.get('FREE') && elecByKey.get('FREE').completedCredits) || 0;
  const reqB = (elecByKey.get('B') && elecByKey.get('B').requiredCredits) || 3;
  const reqC = (elecByKey.get('C') && elecByKey.get('C').requiredCredits) || 3;
  const reqA = (elecByKey.get('A') && elecByKey.get('A').requiredCredits) || 9;
  const reqFree = (elecByKey.get('FREE') && elecByKey.get('FREE').requiredCredits) || 9;

  const countedB = Math.min(reqB, rawB);
  const countedC = Math.min(reqC, rawC);
  const countedA = Math.min(reqA, rawA);
  const overflowToFree = Math.max(0, rawB - reqB) + Math.max(0, rawC - reqC) + Math.max(0, rawA - reqA);
  const countedFree = Math.min(reqFree, rawFree + overflowToFree);

  const rawCompletedCredits = countedCompletedCourses.reduce((s, n) => s + (n.credits || 0), 0);
  const autoCompletedCredits = compulsoryDone + countedB + countedC + countedA + countedFree;
  const totalCompletedCredits =
    manualCompletedCredits !== null
      ? manualCompletedCredits
      : Math.max(0, autoCompletedCredits + completedAdjustment);
  const totalInProgressCredits = countedInProgressCourses.reduce((s, n) => s + (n.credits || 0), 0);

  return {
    totalRequiredCredits,
    totalCompletedCredits,
    autoCompletedCredits,
    rawCompletedCredits,
    creditOverrides,
    totalInProgressCredits,
    countedCompletedCourses,
    countedInProgressCourses,
    plannedSemesters,
    overallPercent: totalRequiredCredits > 0 ? Math.min(100, Math.round((totalCompletedCredits / totalRequiredCredits) * 100)) : 0,
    currentUnitId,
    units,
    electiveBranches,
    nodesByCode,
    graph: { prereqsByCode, dependentsByCode },
  };
};

window.buildRoadmapMindmapModel = function buildRoadmapMindmapModel({
  curriculum = {},
  state = {},
  courseMaterials = {},
  personalizedPlan = null,
} = {}) {
  const base = window.buildRoadmapPathModel({ curriculum, state, courseMaterials, personalizedPlan });
  const nodesByCode = base.nodesByCode || {};
  const prereqsByCode = (base.graph && base.graph.prereqsByCode) || {};

  const DOMAIN_BRANCHES = [
    { id: 'foundation', label: 'Toán · Lý · Hóa · Anh văn', icon: '📐', color: '#38bdf8' },
    { id: 'core_ee', label: 'Nền tảng Điện – Điện tử', icon: '⚡', color: '#818cf8' },
    { id: 'digital_ic', label: 'Số · Vi xử lý · Vi mạch (IC)', icon: '💻', color: '#c084fc' },
    { id: 'capstone', label: 'Đồ án & Thực tập TKVM', icon: '🏆', color: '#f472b6' },
    { id: 'electives', label: 'Tự chọn chuyên ngành & Mở rộng', icon: '🌿', color: '#34d399' },
    { id: 'politics', label: 'Chính trị & Pháp luật', icon: '🏛️', color: '#fbbf24' },
  ];

  const DIGITAL_IC_CODES = new Set(['EE1009', 'EE2081', 'EE2039', 'EE3201', 'EE3203', 'EE3117', 'EE3207']);
  const CAPSTONE_CODES = new Set(['EE3211', 'EE3209', 'EE4345', 'EE4349']);

  const classifyBranch = (node) => {
    const code = node.code;
    if (CAPSTONE_CODES.has(code)) return 'capstone';
    if (node.category !== 'compulsory') return 'electives';
    if (/^SP\d/i.test(code)) return 'politics';
    if (/^(MT|PH|CH|LA)\d/i.test(code)) return 'foundation';
    if (DIGITAL_IC_CODES.has(code)) return 'digital_ic';
    return 'core_ee';
  };

  // Compute topological prerequisite depth across in-graph TQ/SHT/KN edges (cycle-safe)
  const depthMemo = new Map();
  const computeDepth = (code, visiting = new Set()) => {
    if (depthMemo.has(code)) return depthMemo.get(code);
    if (visiting.has(code)) return 0;
    visiting.add(code);
    const reqs = Array.isArray(prereqsByCode[code]) ? prereqsByCode[code] : [];
    let best = 0;
    for (const r of reqs) {
      if (!r || !r.code || !nodesByCode[r.code]) continue;
      const parentDepth = computeDepth(r.code, visiting);
      if (parentDepth + 1 > best) best = parentDepth + 1;
    }
    visiting.delete(code);
    depthMemo.set(code, best);
    return best;
  };

  for (const code of Object.keys(nodesByCode)) {
    computeDepth(code);
  }

  const NODE_W = 196;
  const NODE_H = 78;
  const COL_GAP = 74;
  const ROW_GAP = 20;
  const LANE_PAD_X = 28;
  const LANE_HEAD_H = 44;
  const LANE_PAD_B = 24;
  const LANE_GAP_Y = 26;
  const START_X = 36;
  let curY = 28;

  const lanes = [];
  const positionedNodes = {};
  let maxCanvasX = 1120;

  for (const br of DOMAIN_BRANCHES) {
    const brNodes = Object.values(nodesByCode).filter((n) => classifyBranch(n) === br.id);
    if (brNodes.length === 0) continue;

    // Group by topological depth column inside the branch
    const colMap = new Map();
    for (const n of brNodes) {
      let col = depthMemo.get(n.code) || 0;
      // Keep free electives / Group B / C from piling all on column 0 by spreading slightly
      if (br.id === 'electives' && col === 0) {
        if (n.electiveGroup === 'B') col = 0;
        else if (n.electiveGroup === 'C') col = 1;
        else if (n.electiveGroup === 'A') col = 2;
        else col = 3;
      }
      if (!colMap.has(col)) colMap.set(col, []);
      colMap.get(col).push(n);
    }

    const sortedCols = Array.from(colMap.keys()).sort((a, b) => a - b);
    // Compact column indices cleanly while preserving left->right depth ordering
    const maxRowsInLane = Math.max(1, ...sortedCols.map((c) => colMap.get(c).length));
    const laneHeight = LANE_HEAD_H + maxRowsInLane * NODE_H + Math.max(0, maxRowsInLane - 1) * ROW_GAP + LANE_PAD_B;

    const laneNodes = [];
    for (let ci = 0; ci < sortedCols.length; ci += 1) {
      const colKey = sortedCols[ci];
      const list = colMap.get(colKey).sort((a, b) => a.code.localeCompare(b.code));
      // Use true topological column so cross-lane arrows flow left->right cleanly
      const visualCol = Math.max(ci, colKey);
      const colX = START_X + LANE_PAD_X + visualCol * (NODE_W + COL_GAP);
      for (let ri = 0; ri < list.length; ri += 1) {
        const node = list[ri];
        const y = curY + LANE_HEAD_H + ri * (NODE_H + ROW_GAP);
        const placed = {
          ...node,
          branchId: br.id,
          depthCol: colKey,
          x: colX,
          y,
          width: NODE_W,
          height: NODE_H,
          cx: colX + NODE_W / 2,
          cy: y + NODE_H / 2,
        };
        positionedNodes[node.code] = placed;
        laneNodes.push(placed);
        if (colX + NODE_W + 70 > maxCanvasX) {
          maxCanvasX = colX + NODE_W + 70;
        }
      }
    }

    const doneTc = brNodes.filter((n) => n.nodeState === 'completed').reduce((s, n) => s + (n.credits || 0), 0);
    const totalTc = brNodes.reduce((s, n) => s + (n.credits || 0), 0);
    lanes.push({
      ...br,
      x: START_X,
      y: curY,
      height: laneHeight,
      completedCredits: doneTc,
      totalCredits: totalTc,
      nodeCount: brNodes.length,
      nodes: laneNodes,
    });
    curY += laneHeight + LANE_GAP_Y;
  }

  for (const lane of lanes) {
    lane.width = maxCanvasX - START_X * 2;
  }

  // Build all directed edges (TQ, SHT, KN) between placed nodes
  const edges = [];
  const seenEdge = new Set();
  for (const toNode of Object.values(positionedNodes)) {
    const reqs = Array.isArray(prereqsByCode[toNode.code]) ? prereqsByCode[toNode.code] : [];
    for (const r of reqs) {
      if (!r || !r.code) continue;
      const fromNode = positionedNodes[r.code];
      if (!fromNode) continue;
      const type = String(r.type || 'TQ').toUpperCase();
      const key = `${fromNode.code}->${toNode.code}:${type}`;
      if (seenEdge.has(key)) continue;
      seenEdge.add(key);

      const x1 = fromNode.x + fromNode.width;
      const y1 = fromNode.cy;
      const x2 = toNode.x;
      const y2 = toNode.cy;
      edges.push({
        from: fromNode.code,
        to: toNode.code,
        type,
        satisfied: fromNode.nodeState === 'completed' || (type === 'SHT' && fromNode.nodeState === 'in_progress'),
        d: window.buildMindmapBezierSvgPath(x1, y1, x2, y2),
      });
    }
  }

  return {
    ...base,
    canvasWidth: maxCanvasX,
    canvasHeight: Math.max(540, curY + 28),
    lanes,
    mindmapNodes: positionedNodes,
    edges,
  };
};

window.createStudyPlanner = function createStudyPlanner({
  showToast,
  onAskCopilot = null,
  onOpenPortal = null,
  onOpenSplitNotes = null,
  onOpenExamSubject = null,
  onOpenApiKeySettings = null,
} = {}) {
  const dom = {
    root: document.getElementById('planner-studio'),
    tabBar: document.getElementById('planner-tab-bar'),
    content: document.getElementById('planner-tab-content'),
    syncBadge: document.getElementById('planner-sync-badge'),
    syncMenuWrap: document.getElementById('planner-sync-menu-wrap'),
    btnSyncMenu: document.getElementById('btn-planner-sync-menu'),
    syncMenu: document.getElementById('planner-sync-menu'),
    lblToggleSyncWin: document.getElementById('lbl-toggle-sync-win'),
    chkMenuAutoSync: document.getElementById('chk-menu-auto-sync'),
    btnOpenManual: document.getElementById('btn-planner-open-manual'),
    btnSyncAll: document.getElementById('btn-planner-sync-all'),
    btnSyncDeep: document.getElementById('btn-planner-sync-deep'),
    btnResetSync: document.getElementById('btn-planner-reset-sync'),
    btnToggleSyncWin: document.getElementById('btn-planner-toggle-sync-win'),
    btnCaptureSync: document.getElementById('btn-planner-capture-sync'),
    btnCaptureSyncInline: document.getElementById('btn-planner-capture-sync-inline'),
    btnPauseSync: document.getElementById('btn-planner-pause-sync'),
    btnAiExtract: document.getElementById('btn-planner-ai-extract'),
    btnExportIcs: document.getElementById('btn-planner-export-ics'),
    syncProgress: document.getElementById('planner-sync-progress'),
    syncProgressLabel: document.getElementById('planner-sync-progress-label'),
    syncProgressPct: document.getElementById('planner-sync-progress-pct'),
    syncProgressBar: document.getElementById('planner-sync-progress-bar'),
    syncPortalPills: document.getElementById('planner-sync-portal-pills'),
    btnCancelSync: document.getElementById('btn-planner-cancel-sync'),
    selectorVersionBadge: document.getElementById('planner-selector-version-badge'),
    btnRefreshSelectors: document.getElementById('btn-planner-refresh-selectors'),
  };

  const ui = {
    activeTab: 'overview',
    prevTab: 'overview',
    tabDirection: 'right',
    data: null,
    overviewPanel: '', // '' | 'timetable' | 'exams' | 'insights' | 'manual'
    roadmapView: 'map', // 'map' (Mindmap TQ/SHT/KN Pan & Zoom) | 'board' (Drag-Drop + Side-by-Side CTĐT)
    roadmapStatusFilter: 'all', // 'all' | 'completed' | 'in_progress' | 'unlocked' | 'locked' | 'failed'
    roadmapCollapsedUnits: {},
    selectedRoadmapCourse: '',
    showCreditAudit: false,
    boardCompareCtdt: true,
    mindmap: {
      zoom: 0.85,
      panX: 16,
      panY: 16,
      showTQ: true,
      showSHT: true,
      showKN: true,
      showAllEdges: false,
      semFilter: 'all',
      search: '',
      initialized: false,
    },
    roadmapDrawer: '', // '' | 'settings' | 'dock'
    deadlineFilter: 'upcoming', // 'upcoming' | 'past'
    timetableView: 'calendar', // 'calendar' | 'list'
    selectedWeek: null, // null (auto) | number (ISO week) | 'all'
    selectedTtId: '',
    examView: 'calendar', // 'calendar' | 'list'
    selectedExamWeek: null, // null (auto) | 'YYYY-MM-DD' (Monday key)
    selectedExamId: '',
    movingCourseCode: '',
    dockTab: 'compulsory', // 'compulsory' | 'electives'
    syncPaused: false,
    syncWinVisible: false,
    dkmhResult: null,
    dkmhActiveOptionIdx: 0,
    dkmhAiAdvice: null,
    dkmhTargets: [],
    dkmhPrefs: {
      avoidPeriod1: true,
      avoidSaturday: true,
      compactDays: true,
      preferredCampus: 'ANY',
    },
    courseHub: {
      courses: {},
      selectedCode: '',
      search: '',
      viewMode: 'category', // 'category' (AI 5 categories) | 'chapter' (LMS sections)
      expanded: {},
      busyScan: false,
      busyBatch: false,
      busyAi: false,
      scanProgress: null,
    },
    busy: false,
  };

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      ...(sameYear ? {} : { year: 'numeric' }),
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function daysLeftLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffMs = d.getTime() - Date.now();
    if (diffMs < 0) return 'Quá hạn';
    const hrs = Math.floor(diffMs / 3600000);
    if (hrs < 1) return '< 1 giờ';
    if (hrs < 24) return `${hrs} giờ nữa`;
    return `${Math.ceil(hrs / 24)} ngày nữa`;
  }

  function isValidHcmutCode(code) {
    return /^[A-Z]{2}\d{4}$/.test(String(code || '').trim().toUpperCase());
  }

  function periodStartClock(p) {
    const hr = 5 + Number(p || 1);
    return `${String(hr).padStart(2, '0')}:00`;
  }

  function periodEndClock(p) {
    const hr = 5 + Number(p || 1);
    return `${String(hr).padStart(2, '0')}:50`;
  }

  const GCAL_PALETTE = [
    { bg: 'rgba(59, 130, 246, 0.2)', border: '#60a5fa', text: '#dbeafe' },
    { bg: 'rgba(16, 185, 129, 0.2)', border: '#34d399', text: '#d1fae5' },
    { bg: 'rgba(139, 92, 246, 0.22)', border: '#a78bfa', text: '#ede9fe' },
    { bg: 'rgba(245, 158, 11, 0.2)', border: '#fbbf24', text: '#fef3c7' },
    { bg: 'rgba(236, 72, 153, 0.2)', border: '#f472b6', text: '#fce7f3' },
    { bg: 'rgba(6, 182, 212, 0.2)', border: '#22d3ee', text: '#cffafe' },
    { bg: 'rgba(249, 115, 22, 0.2)', border: '#fb923c', text: '#ffedd5' },
    { bg: 'rgba(99, 102, 241, 0.22)', border: '#818cf8', text: '#e0e7ff' },
  ];

  function colorForCourse(code) {
    const str = String(code || 'XX');
    let h = 0;
    for (let i = 0; i < str.length; i += 1) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return GCAL_PALETTE[Math.abs(h) % GCAL_PALETTE.length];
  }

  // --- ISO Week & HCMUT Weekly Timetable Helpers ---
  function getIsoWeekInfo(date = new Date()) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return { week, year: d.getUTCFullYear() };
  }

  function getIsoWeekDateRange(week, year) {
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const dayOfWeek = jan4.getUTCDay() || 7;
    const week1Mon = new Date(jan4);
    week1Mon.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1);
    const mon = new Date(week1Mon);
    mon.setUTCDate(week1Mon.getUTCDate() + (week - 1) * 7);
    const sun = new Date(mon);
    sun.setUTCDate(mon.getUTCDate() + 6);
    const fmt = (dt) => `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    return { startStr: fmt(mon), endStr: fmt(sun), mondayDate: mon };
  }

  function inferWeekYear(weekNum, timetable) {
    const fallbackYear = getIsoWeekInfo().year;
    for (const slot of timetable || []) {
      const m = String(slot.semester || '').toUpperCase().match(/HK(2\d|3[0-5])([123])/);
      if (m) {
        const acYear = 2000 + Number(m[1]);
        const term = Number(m[2]);
        if (term === 1) return weekNum >= 25 ? acYear : acYear + 1;
        return acYear + 1;
      }
    }
    return fallbackYear;
  }

  function isSlotActiveInWeek(slot, weekChoice) {
    if (weekChoice === 'all') return true;
    const wks = Array.isArray(slot.weeks) ? slot.weeks.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
    if (wks.length === 0) return true;
    return wks.includes(Number(weekChoice));
  }

  function getTimetableWeekMeta(timetable) {
    const validSlots = (timetable || []).filter((s) => Number(s.day) >= 2 && Number(s.day) <= 7 && Number(s.startPeriod) >= 1);
    const { week: currentWeek } = getIsoWeekInfo();
    const weekSet = new Set();
    for (const s of validSlots) {
      if (Array.isArray(s.weeks)) {
        for (const w of s.weeks) {
          const n = Number(w);
          if (Number.isInteger(n) && n >= 1 && n <= 53) weekSet.add(n);
        }
      }
    }
    const activeWeeks = Array.from(weekSet).sort((a, b) => a - b);
    const hasWeekData = activeWeeks.length > 0;
    let fullRange = [];
    if (hasWeekData) {
      const minW = activeWeeks[0];
      const maxW = activeWeeks[activeWeeks.length - 1];
      if (maxW - minW <= 30) {
        for (let w = minW; w <= maxW; w += 1) fullRange.push(w);
      } else {
        fullRange = activeWeeks;
      }
    }

    let resolvedWeek = ui.selectedWeek;
    if (resolvedWeek === null) {
      if (!hasWeekData) {
        resolvedWeek = 'all';
      } else if (fullRange.includes(currentWeek)) {
        resolvedWeek = currentWeek;
      } else {
        const upcoming = activeWeeks.find((w) => w >= currentWeek);
        resolvedWeek = upcoming != null ? upcoming : activeWeeks[0];
      }
    }

    const filteredSlots = validSlots.filter((s) => isSlotActiveInWeek(s, resolvedWeek));
    return {
      validSlots,
      currentWeek,
      hasWeekData,
      activeWeeks,
      fullRange,
      resolvedWeek,
      filteredSlots,
    };
  }

  function formatWeeksCompact(weeks) {
    if (!Array.isArray(weeks) || weeks.length === 0) return '';
    const sorted = [...new Set(weeks.map(Number).filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
    if (sorted.length <= 4) return sorted.join(', ');
    const ranges = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
    return ranges.join(', ');
  }

  function renderTodayClassesStrip(timetable) {
    const validSlots = (timetable || []).filter((s) => Number(s.day) >= 2 && Number(s.day) <= 7 && Number(s.startPeriod) >= 1);
    if (validSlots.length === 0) return '';

    const now = new Date();
    const { week: curWeek } = getIsoWeekInfo(now);
    const jsDay = now.getDay();
    const todayBkDay = jsDay === 0 ? 8 : jsDay + 1;
    const nowMin = now.getHours() * 60 + now.getMinutes();

    const todaySlots = validSlots
      .filter((s) => Number(s.day) === todayBkDay && isSlotActiveInWeek(s, curWeek))
      .sort((a, b) => (Number(a.startPeriod) || 1) - (Number(b.startPeriod) || 1));

    if (todaySlots.length === 0) {
      return `
        <button type="button" class="today-strip-btn" id="btn-today-open-tt">
          <span class="today-pill rest">Tuần ${curWeek}</span>
          <span class="today-main">Hôm nay không có lịch học</span>
          <span class="today-action">Xem lịch tuần ›</span>
        </button>`;
    }

    let focusSlot = null;
    let statusBadge = '';
    let badgeCls = 'upcoming';

    for (const s of todaySlots) {
      const startMin = (5 + Number(s.startPeriod)) * 60;
      const endMin = (5 + Number(s.endPeriod)) * 60 + 50;
      if (nowMin >= startMin && nowMin <= endMin) {
        focusSlot = s;
        statusBadge = 'Đang học';
        badgeCls = 'live';
        break;
      }
      if (nowMin < startMin) {
        focusSlot = s;
        const diff = startMin - nowMin;
        statusBadge = diff < 60 ? `Còn ${diff} phút` : `Còn ${Math.floor(diff / 60)}g${diff % 60 ? ` ${diff % 60}p` : ''}`;
        badgeCls = 'upcoming';
        break;
      }
    }

    if (!focusSlot) {
      const last = todaySlots[todaySlots.length - 1];
      return `
        <button type="button" class="today-strip-btn" id="btn-today-open-tt">
          <span class="today-pill done">Tuần ${curWeek}</span>
          <span class="today-main">Đã xong ${todaySlots.length} buổi hôm nay (cuối: <strong>${esc(last.courseCode)}</strong>)</span>
          <span class="today-action">Xem lịch tuần ›</span>
        </button>`;
    }

    const othersCount = todaySlots.length - 1;
    return `
      <button type="button" class="today-strip-btn" id="btn-today-open-tt">
        <span class="today-pill ${badgeCls}">${esc(statusBadge)}</span>
        <span class="today-main">
          <strong>${esc(focusSlot.courseCode)}</strong>${focusSlot.courseName || focusSlot.name ? ` · ${esc(focusSlot.courseName || focusSlot.name)}` : ''}
          <span class="muted">(${periodStartClock(focusSlot.startPeriod)}–${periodEndClock(focusSlot.endPeriod)}${focusSlot.room ? ` · ${esc(focusSlot.room)}` : ''})</span>
        </span>
        <span class="today-action">${othersCount > 0 ? `+${othersCount} buổi · ` : ''}Tuần ${curWeek} ›</span>
      </button>`;
  }

  function getMondayKey(d) {
    const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = (dt.getDay() + 6) % 7; // Mon=0 .. Sun=6
    dt.setDate(dt.getDate() - diff);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function formatExamHour(hrFloat) {
    const h = Math.floor(hrFloat);
    const m = Math.round((hrFloat - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function getExamWeekMeta(exams) {
    const nearExams = window.filterNearExams(exams, Date.now(), 45);
    const weekMap = new Map();
    for (const ex of nearExams) {
      const mk = getMondayKey(ex._startDate);
      if (!weekMap.has(mk)) {
        const [y, m, day] = mk.split('-').map(Number);
        const mon = new Date(y, m - 1, day);
        const sun = new Date(y, m - 1, day + 6);
        const fmt = (dt) => `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
        weekMap.set(mk, {
          key: mk,
          monday: mon,
          label: `${fmt(mon)} – ${fmt(sun)}`,
          items: [],
        });
      }
      weekMap.get(mk).items.push(ex);
    }
    const weeks = Array.from(weekMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    const resolvedKey = ui.selectedExamWeek && weekMap.has(ui.selectedExamWeek)
      ? ui.selectedExamWeek
      : (weeks[0] ? weeks[0].key : null);
    const activeWeek = resolvedKey ? weekMap.get(resolvedKey) : null;
    return { nearExams, weeks, resolvedKey, activeWeek };
  }

  function renderExamsScheduleCard(exams) {
    const meta = getExamWeekMeta(exams);
    const nearExams = meta.nearExams;
    const activeWeek = meta.activeWeek;
    const shownExams = activeWeek ? activeWeek.items : [];
    const weekIdx = meta.resolvedKey ? meta.weeks.findIndex((w) => w.key === meta.resolvedKey) : -1;
    const hasPrev = weekIdx > 0;
    const hasNext = weekIdx >= 0 && weekIdx < meta.weeks.length - 1;

    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

    const hoursUsed = shownExams.flatMap((ex) => [Math.floor(ex._startHour), Math.ceil(ex._endHour)]);
    const minH = hoursUsed.length ? Math.max(6, Math.min(7, ...hoursUsed)) : 7;
    const maxH = hoursUsed.length ? Math.min(21, Math.max(18, ...hoursUsed)) : 18;
    const totalRows = Math.max(1, maxH - minH + 1);
    const rowHeight = 46;

    const nowHourFloat = today.getHours() + today.getMinutes() / 60;
    const showNowLine = nowHourFloat >= minH && nowHourFloat <= maxH + 1;
    const nowTopPx = (nowHourFloat - minH) * rowHeight;

    const selectedExam = nearExams.find((ex) => String(ex.id || `${ex.courseCode || ex.code}-${ex._startMs}`) === ui.selectedExamId) || null;
    const gridColsStyle = 'grid-template-columns: 64px repeat(7, minmax(96px, 1fr));';

    return `
      <div class="planner-reveal-panel gcal-card" id="panel-exams-schedule">
        <div class="planner-card-head">
          <div>
            <h3>Lịch thi sắp tới${activeWeek ? ` · ${esc(activeWeek.label)}` : ''} (${nearExams.length} môn gần đây)</h3>
          </div>
          <div class="planner-btn-row">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.examView === 'calendar' ? 'active' : ''} btn-exam-view" data-view="calendar">Lịch tuần</button>
              <button type="button" class="seg-btn ${ui.examView === 'list' ? 'active' : ''} btn-exam-view" data-view="list">Danh sách</button>
            </div>
            <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
          </div>
        </div>

        ${meta.weeks.length > 1 && ui.examView === 'calendar' ? `
          <div class="gcal-week-nav">
            <div class="gcal-week-stepper">
              <button type="button" class="ghost-btn small-btn" id="btn-exam-prev-week" ${hasPrev ? '' : 'disabled'} title="Tuần thi trước">‹</button>
              <select id="exam-week-select" class="split-select">
                ${meta.weeks.map((w) => `<option value="${esc(w.key)}" ${w.key === meta.resolvedKey ? 'selected' : ''}>Tuần ${esc(w.label)} · ${w.items.length} môn</option>`).join('')}
              </select>
              <button type="button" class="ghost-btn small-btn" id="btn-exam-next-week" ${hasNext ? '' : 'disabled'} title="Tuần thi sau">›</button>
            </div>
          </div>` : ''}

        ${nearExams.length === 0
          ? '<div class="clean-empty">Không có lịch thi nào trong 45 ngày tới.</div>'
          : ui.examView === 'list'
            ? `<div class="clean-list">${nearExams.map((ex) => {
                const code = ex.courseCode || ex.code || '';
                const whenParts = [ex.date || `${String(ex._startDate.getDate()).padStart(2, '0')}/${String(ex._startDate.getMonth() + 1).padStart(2, '0')}/${ex._startDate.getFullYear()}`, ex.time || ex.startTime || formatExamHour(ex._startHour)].filter(Boolean).join(' · ');
                const whereParts = [ex.room ? `Phòng ${ex.room}` : '', ex.campus, ex.group ? `Nhóm ${ex.group}` : '', ex.seat ? `Ghế ${ex.seat}` : ''].filter(Boolean).join(' · ');
                const sub = [whenParts, whereParts].filter(Boolean).join(' — ');
                const badgeText = ex.examType || daysLeftLabel(ex._startDate.toISOString());
                return `
                  <div class="clean-list-row">
                    <div class="clean-list-main">
                      ${code ? `<span class="code-mono">${esc(code)}</span>` : ''}
                      <span><strong>${esc(ex.name || code || 'Môn thi')}</strong>${sub ? ` <span class="muted">· ${esc(sub)}</span>` : ''}</span>
                    </div>
                    <div class="clean-list-meta">
                      <span class="clean-badge warn">${esc(badgeText)}</span>
                    </div>
                  </div>`;
              }).join('')}</div>`
            : `
              <div class="gcal-wrap">
                <div class="gcal-header-row" style="${gridColsStyle}">
                  <div class="gcal-time-col-head">Giờ</div>
                  ${Array.from({ length: 7 }, (_, i) => {
                    const colDate = new Date(activeWeek.monday.getFullYear(), activeWeek.monday.getMonth(), activeWeek.monday.getDate() + i);
                    const colKey = `${colDate.getFullYear()}-${String(colDate.getMonth() + 1).padStart(2, '0')}-${String(colDate.getDate()).padStart(2, '0')}`;
                    const isToday = colKey === todayKey;
                    const dateLabel = `${String(colDate.getDate()).padStart(2, '0')}/${String(colDate.getMonth() + 1).padStart(2, '0')}`;
                    return `<div class="gcal-day-head ${isToday ? 'today' : ''}">${dayLabels[i]} · ${dateLabel}${isToday ? ' ★' : ''}</div>`;
                  }).join('')}
                </div>
                <div class="gcal-body" style="${gridColsStyle}height:${totalRows * rowHeight}px;">
                  <div class="gcal-time-axis">
                    ${Array.from({ length: totalRows }, (_, i) => minH + i).map((hr) => `
                      <div class="gcal-time-slot" style="height:${rowHeight}px;">
                        <strong>${String(hr).padStart(2, '0')}:00</strong>
                      </div>`).join('')}
                  </div>
                  ${Array.from({ length: 7 }, (_, i) => {
                    const colDate = new Date(activeWeek.monday.getFullYear(), activeWeek.monday.getMonth(), activeWeek.monday.getDate() + i);
                    const colKey = `${colDate.getFullYear()}-${String(colDate.getMonth() + 1).padStart(2, '0')}-${String(colDate.getDate()).padStart(2, '0')}`;
                    const isToday = colKey === todayKey;
                    const dayExams = shownExams.filter((ex) => {
                      const d = ex._startDate;
                      return d.getFullYear() === colDate.getFullYear() && d.getMonth() === colDate.getMonth() && d.getDate() === colDate.getDate();
                    });
                    return `
                      <div class="gcal-day-col ${isToday ? 'today' : ''}">
                        ${Array.from({ length: totalRows }, () => `<div class="gcal-hour-cell" style="height:${rowHeight}px;"></div>`).join('')}
                        ${isToday && showNowLine ? `<div class="gcal-now-line" style="top:${nowTopPx.toFixed(1)}px;"><span class="gcal-now-dot"></span></div>` : ''}
                        ${dayExams.map((ex, idx) => {
                          const topPx = (ex._startHour - minH) * rowHeight + 2;
                          const heightPx = Math.max(rowHeight - 4, (ex._endHour - ex._startHour) * rowHeight - 4);
                          const code = ex.courseCode || ex.code || 'THI';
                          const clr = colorForCourse(code);
                          const evId = String(ex.id || `${code}-${ex._startMs}`);
                          const isSel = ui.selectedExamId === evId;
                          const laneCount = dayExams.length > 1 ? dayExams.length : 1;
                          const horizStyle = laneCount > 1
                            ? `left:calc(${((idx * 100) / laneCount).toFixed(2)}% + 2px);right:auto;width:calc(${(100 / laneCount).toFixed(2)}% - 4px);`
                            : '';
                          return `
                            <button type="button" class="gcal-event gcal-exam-event ${isSel ? 'selected' : ''}" data-exam-id="${esc(evId)}" style="top:${topPx.toFixed(1)}px;height:${heightPx.toFixed(1)}px;${horizStyle}background:${clr.bg};border-left:3px solid ${clr.border};color:${clr.text};">
                              <div class="gcal-ev-top">
                                <strong>${esc(code)}</strong>
                                ${ex.room ? `<span class="gcal-ev-room">${esc(ex.room)}</span>` : ''}
                              </div>
                              <div class="gcal-ev-name">${esc(ex.name || code)}</div>
                              <div class="gcal-ev-meta">${esc(ex.time || ex.startTime || formatExamHour(ex._startHour))}${ex.examType ? ` · ${esc(ex.examType)}` : ''}</div>
                            </button>`;
                        }).join('')}
                      </div>`;
                  }).join('')}
                </div>
              </div>
              ${selectedExam ? `
                <div class="gcal-event-detail">
                  <div>
                    <strong>${esc(selectedExam.courseCode || selectedExam.code || '')} — ${esc(selectedExam.name || 'Môn thi')}</strong>
                    <div class="muted" style="margin-top:3px;">
                      ${esc(selectedExam.date || `${String(selectedExam._startDate.getDate()).padStart(2, '0')}/${String(selectedExam._startDate.getMonth() + 1).padStart(2, '0')}/${selectedExam._startDate.getFullYear()}`)}
                      · ${esc(selectedExam.time || selectedExam.startTime || formatExamHour(selectedExam._startHour))}
                      ${selectedExam.room ? ` · Phòng ${esc(selectedExam.room)}` : ''}
                      ${selectedExam.campus ? ` · ${esc(selectedExam.campus)}` : ''}
                      ${selectedExam.group ? ` · Nhóm ${esc(selectedExam.group)}` : ''}
                      ${selectedExam.seat ? ` · Ghế ${esc(selectedExam.seat)}` : ''}
                      ${selectedExam.examType ? ` · ${esc(selectedExam.examType)}` : ''}
                    </div>
                  </div>
                  <button type="button" class="ghost-btn small-btn" id="btn-close-exam-detail">✕</button>
                </div>` : ''}`}
      </div>`;
  }

  function layoutDayOverlapLanes(dayEvents, minP, maxP) {
    const items = dayEvents
      .map((ev) => {
        const sP = Math.max(minP, Number(ev.startPeriod) || minP);
        const eP = Math.min(maxP, Math.max(sP, Number(ev.endPeriod) || sP));
        return { ev, sP, eP, lane: 0, laneCount: 1 };
      })
      .sort((a, b) => a.sP - b.sP || b.eP - a.eP);

    // Group connected overlapping clusters and assign side-by-side lanes
    let cluster = [];
    let clusterEnd = -1;
    const finalizeCluster = (grp) => {
      if (grp.length === 0) return;
      const laneEnds = [];
      for (const item of grp) {
        let assigned = -1;
        for (let l = 0; l < laneEnds.length; l += 1) {
          if (item.sP > laneEnds[l]) {
            assigned = l;
            laneEnds[l] = item.eP;
            break;
          }
        }
        if (assigned === -1) {
          assigned = laneEnds.length;
          laneEnds.push(item.eP);
        }
        item.lane = assigned;
      }
      const total = Math.max(1, laneEnds.length);
      for (const item of grp) item.laneCount = total;
    };

    for (const item of items) {
      if (cluster.length === 0 || item.sP <= clusterEnd) {
        cluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.eP);
      } else {
        finalizeCluster(cluster);
        cluster = [item];
        clusterEnd = item.eP;
      }
    }
    finalizeCluster(cluster);
    return items;
  }

  function renderGcalTimetableCard(timetable) {
    const days = [2, 3, 4, 5, 6, 7];
    const dayNames = { 2: 'T2', 3: 'T3', 4: 'T4', 5: 'T5', 6: 'T6', 7: 'T7' };
    const jsDay = new Date().getDay();
    const todayBkDay = jsDay === 0 ? 8 : jsDay + 1;

    const meta = getTimetableWeekMeta(timetable);
    const shownSlots = meta.filteredSlots;
    const isAllWeeks = meta.resolvedWeek === 'all';
    const isCurrentWeek = !isAllWeeks && Number(meta.resolvedWeek) === meta.currentWeek;

    const periodsUsed = shownSlots.flatMap((c) => [Number(c.startPeriod) || 2, Number(c.endPeriod) || 4]);
    const minP = periodsUsed.length ? Math.max(1, Math.min(2, ...periodsUsed)) : 2;
    const maxP = periodsUsed.length ? Math.min(16, Math.max(12, ...periodsUsed)) : 12;
    const totalRows = maxP - minP + 1;
    const rowHeight = 42;

    const now = new Date();
    const nowHourFloat = now.getHours() + now.getMinutes() / 60;
    const startHour = 5 + minP;
    const endHour = 5 + maxP + 1;
    const showNowLine = (isCurrentWeek || isAllWeeks) && nowHourFloat >= startHour && nowHourFloat <= endHour && todayBkDay >= 2 && todayBkDay <= 7;
    const nowTopPx = (nowHourFloat - startHour) * rowHeight;

    const selectedEvent = shownSlots.find((c) => String(c.id || `${c.courseCode}-${c.day}-${c.startPeriod}`) === ui.selectedTtId) || null;

    const weekIdx = isAllWeeks ? -1 : meta.fullRange.indexOf(Number(meta.resolvedWeek));
    const hasPrev = !isAllWeeks && weekIdx > 0;
    const hasNext = !isAllWeeks && weekIdx >= 0 && weekIdx < meta.fullRange.length - 1;
    const activeWeekHeaderLabel = isAllWeeks
      ? `Tất cả các tuần (${shownSlots.length} buổi)`
      : `Tuần ${meta.resolvedWeek} (${getIsoWeekDateRange(Number(meta.resolvedWeek), inferWeekYear(Number(meta.resolvedWeek), timetable)).startStr} – ${getIsoWeekDateRange(Number(meta.resolvedWeek), inferWeekYear(Number(meta.resolvedWeek), timetable)).endStr})`;

    return `
      <div class="planner-reveal-panel gcal-card">
        <div class="planner-card-head">
          <div>
            <h3>Lịch học · ${esc(activeWeekHeaderLabel)}</h3>
          </div>
          <div class="planner-btn-row">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.timetableView === 'calendar' ? 'active' : ''} btn-tt-view" data-view="calendar">Lịch tuần</button>
              <button type="button" class="seg-btn ${ui.timetableView === 'list' ? 'active' : ''} btn-tt-view" data-view="list">Danh sách</button>
            </div>
            <button type="button" class="ghost-btn small-btn" id="btn-open-stinfo-watch">Đọc TKB</button>
            <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
          </div>
        </div>

        ${meta.hasWeekData ? `
          <div class="gcal-week-nav">
            <div class="gcal-week-stepper">
              <button type="button" class="ghost-btn small-btn" id="btn-tt-prev-week" ${hasPrev ? '' : 'disabled'} title="Tuần trước">‹</button>
              <select id="tt-week-select" class="split-select">
                ${meta.fullRange.map((w) => {
                  const rng = getIsoWeekDateRange(w, inferWeekYear(w, timetable));
                  const cnt = meta.validSlots.filter((s) => isSlotActiveInWeek(s, w)).length;
                  const mark = w === meta.currentWeek ? ' ★' : '';
                  return `<option value="${w}" ${!isAllWeeks && Number(meta.resolvedWeek) === w ? 'selected' : ''}>Tuần ${w} (${rng.startStr}–${rng.endStr}) · ${cnt} buổi${mark}</option>`;
                }).join('')}
                <option value="all" ${isAllWeeks ? 'selected' : ''}>Tất cả các tuần (${meta.validSlots.length} buổi)</option>
              </select>
              <button type="button" class="ghost-btn small-btn" id="btn-tt-next-week" ${hasNext ? '' : 'disabled'} title="Tuần sau">›</button>
            </div>
            <div class="planner-btn-row">
              ${!isCurrentWeek && meta.fullRange.includes(meta.currentWeek)
                ? `<button type="button" class="secondary-btn small-btn" id="btn-tt-today-week" data-week="${meta.currentWeek}">Tuần này (T${meta.currentWeek})</button>`
                : ''}
              <button type="button" class="ghost-btn small-btn ${isAllWeeks ? 'active-chip' : ''}" id="btn-tt-toggle-all">${isAllWeeks ? '✓ Đang xem tất cả' : 'Xem tất cả tuần'}</button>
            </div>
          </div>` : ''}

        ${meta.validSlots.length === 0
          ? '<p class="muted">Chưa có TKB. Bấm <strong>Đọc TKB</strong> để mở trang Thông tin SV và đồng bộ.</p>'
          : shownSlots.length === 0
            ? `<div class="gcal-empty-week">🎉 Tuần ${esc(meta.resolvedWeek)} không có lịch học. Bấm <strong>›</strong> để chuyển tuần kế tiếp hoặc chọn <strong>Xem tất cả tuần</strong>.</div>`
            : ui.timetableView === 'list'
              ? `<div class="clean-list">${shownSlots.map((c) => `
                  <div class="clean-list-row">
                    <div class="clean-list-main">
                      <span class="code-mono">${esc(c.courseCode)}</span>
                      <span>${esc(c.courseName || c.name || '')}${c.group ? ` <span class="muted">(${esc(c.group)})</span>` : ''}</span>
                    </div>
                    <div class="clean-list-meta">
                      <span class="clean-badge">Thứ ${c.day} · ${periodStartClock(c.startPeriod)}–${periodEndClock(c.endPeriod)}${c.room ? ` · ${esc(c.room)}` : ''}</span>
                    </div>
                  </div>`).join('')}</div>`
              : `
                <div class="gcal-wrap">
                  <div class="gcal-header-row">
                    <div class="gcal-time-col-head">Giờ</div>
                    ${days.map((d) => `<div class="gcal-day-head ${(isCurrentWeek || isAllWeeks) && d === todayBkDay ? 'today' : ''}">${dayNames[d]}${(isCurrentWeek || isAllWeeks) && d === todayBkDay ? ' · Hôm nay' : ''}</div>`).join('')}
                  </div>
                  <div class="gcal-body" style="height:${totalRows * rowHeight}px;">
                    <div class="gcal-time-axis">
                      ${Array.from({ length: totalRows }, (_, i) => minP + i).map((p) => `
                        <div class="gcal-time-slot" style="height:${rowHeight}px;">
                          <strong>${periodStartClock(p)}</strong>
                          <span>T${p}</span>
                        </div>`).join('')}
                    </div>
                    ${days.map((d) => {
                      const dayEvents = layoutDayOverlapLanes(
                        shownSlots.filter((c) => Number(c.day) === d),
                        minP,
                        maxP
                      );
                      return `
                        <div class="gcal-day-col ${(isCurrentWeek || isAllWeeks) && d === todayBkDay ? 'today' : ''}">
                          ${Array.from({ length: totalRows }, (_, i) => `<div class="gcal-hour-cell" style="height:${rowHeight}px;"></div>`).join('')}
                          ${showNowLine && d === todayBkDay ? `<div class="gcal-now-line" style="top:${nowTopPx.toFixed(1)}px;"><span class="gcal-now-dot"></span></div>` : ''}
                          ${dayEvents.map(({ ev, sP, eP, lane, laneCount }) => {
                            const topPx = (sP - minP) * rowHeight + 2;
                            const heightPx = Math.max(rowHeight - 4, (eP - sP + 1) * rowHeight - 4);
                            const clr = colorForCourse(ev.courseCode);
                            const evId = String(ev.id || `${ev.courseCode}-${ev.day}-${ev.startPeriod}`);
                            const isSel = ui.selectedTtId === evId;
                            const widthPct = 100 / laneCount;
                            const leftPct = lane * widthPct;
                            const horizStyle = laneCount > 1
                              ? `left:calc(${leftPct.toFixed(2)}% + 2px);right:auto;width:calc(${widthPct.toFixed(2)}% - 4px);`
                              : '';
                            return `
                              <button type="button" class="gcal-event ${isSel ? 'selected' : ''}" data-tt-id="${esc(evId)}" style="top:${topPx}px;height:${heightPx}px;${horizStyle}background:${clr.bg};border-left:3px solid ${clr.border};color:${clr.text};">
                                <div class="gcal-ev-top">
                                  <strong>${esc(ev.courseCode)}</strong>
                                  ${ev.room ? `<span class="gcal-ev-room">${esc(ev.room)}</span>` : ''}
                                </div>
                                <div class="gcal-ev-name">${esc(ev.courseName || ev.name || '')}</div>
                                ${heightPx >= 60 ? `<div class="gcal-ev-meta">${periodStartClock(sP)}–${periodEndClock(eP)}${ev.group ? ` · ${esc(ev.group)}` : ''}</div>` : ''}
                              </button>`;
                          }).join('')}
                        </div>`;
                    }).join('')}
                  </div>
                </div>
                ${selectedEvent ? `
                  <div class="gcal-event-detail">
                    <div>
                      <strong>${esc(selectedEvent.courseCode)} — ${esc(selectedEvent.courseName || selectedEvent.name || '')}</strong>
                      <div class="muted" style="margin-top:3px;">
                        Thứ ${selectedEvent.day} · T${selectedEvent.startPeriod}–${selectedEvent.endPeriod} (${periodStartClock(selectedEvent.startPeriod)}–${periodEndClock(selectedEvent.endPeriod)})
                        ${selectedEvent.group ? ` · ${esc(selectedEvent.group)}` : ''}
                        ${selectedEvent.room ? ` · ${esc(selectedEvent.room)}` : ''}
                        ${selectedEvent.lecturer ? ` · ${esc(selectedEvent.lecturer)}` : ''}
                        ${Array.isArray(selectedEvent.weeks) && selectedEvent.weeks.length ? ` · Tuần: ${esc(formatWeeksCompact(selectedEvent.weeks))}` : ''}
                      </div>
                    </div>
                    <button type="button" class="ghost-btn small-btn" id="btn-close-tt-detail">✕</button>
                  </div>` : ''}
              `}
      </div>
    `;
  }

  async function loadCourseMaterials() {
    if (typeof window.mybk.getCourseMaterials !== 'function') return;
    try {
      const res = await window.mybk.getCourseMaterials();
      if (res && res.ok && res.courses && typeof res.courses === 'object') {
        ui.courseHub.courses = res.courses;
        const codes = Object.keys(ui.courseHub.courses);
        if (!ui.courseHub.selectedCode || !ui.courseHub.courses[ui.courseHub.selectedCode]) {
          ui.courseHub.selectedCode = codes[0] || '';
        }
      }
    } catch {
      // Ignore
    }
  }

  async function refresh() {
    const [payload] = await Promise.all([
      window.mybk.plannerGetState(),
      loadCourseMaterials(),
    ]);
    if (payload) {
      ui.data = payload;
      syncMenuStateFromData();
      render();
    }
  }

  function syncMenuStateFromData() {
    if (!ui.data || !ui.data.state) return;
    if (dom.chkMenuAutoSync) {
      dom.chkMenuAutoSync.checked = Boolean(ui.data.state.learningProfile && ui.data.state.learningProfile.autoSyncOnStartup);
    }
  }

  const PLANNER_TAB_ORDER = ['overview', 'coursehub', 'roadmap', 'dkmh', 'reminders'];

  function updateTabIndicator() {
    if (!dom.tabBar) return;
    const indicator = document.getElementById('planner-tab-indicator');
    const activeBtn = dom.tabBar.querySelector('.planner-tab-btn.active');
    if (!indicator || !activeBtn) return;
    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    if (width > 0) {
      indicator.style.width = `${width}px`;
      indicator.style.transform = `translate3d(${left}px, 0, 0)`;
      indicator.style.opacity = '1';
    }
  }

  function renderTabs() {
    if (!dom.tabBar) return;
    for (const btn of dom.tabBar.querySelectorAll('.planner-tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tab === ui.activeTab);
    }
    requestAnimationFrame(updateTabIndicator);
  }

  function setActiveTab(nextTab) {
    if (!PLANNER_TAB_ORDER.includes(nextTab)) return;
    const oldIdx = PLANNER_TAB_ORDER.indexOf(ui.activeTab);
    const newIdx = PLANNER_TAB_ORDER.indexOf(nextTab);
    if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
      ui.tabDirection = newIdx > oldIdx ? 'right' : 'left';
    }
    ui.prevTab = ui.activeTab;
    ui.activeTab = nextTab;
  }

  function render() {
    renderTabs();
    syncMenuStateFromData();
    if (!dom.content || !ui.data) return;
    dom.content.classList.remove('tab-enter', 'tab-slide-left', 'tab-slide-right');
    void dom.content.offsetWidth;
    dom.content.classList.add('tab-enter', ui.tabDirection === 'left' ? 'tab-slide-left' : 'tab-slide-right');
    // Remove animation classes once slide finishes so zero lingering transform breaks position:sticky or Windows GPU tiles
    const onAnimDone = (e) => {
      if (e && e.target !== dom.content) return;
      dom.content.classList.remove('tab-enter', 'tab-slide-left', 'tab-slide-right');
    };
    dom.content.addEventListener('animationend', onAnimDone, { once: true });
    if (ui.activeTab === 'coursehub') renderCourseHub();
    else if (ui.activeTab === 'roadmap') renderRoadmap();
    else if (ui.activeTab === 'dkmh') renderDkmh();
    else if (ui.activeTab === 'reminders') renderReminders();
    else {
      ui.activeTab = 'overview';
      renderOverview();
    }
  }

  const RESOURCE_TYPE_META = {
    pdf: { icon: '📄', label: 'Tài liệu', cls: 'type-pdf' },
    assignment: { icon: '📝', label: 'Bài tập', cls: 'type-assignment' },
    quiz: { icon: '🎯', label: 'Quiz', cls: 'type-quiz' },
    link: { icon: '🔗', label: 'Liên kết', cls: 'type-link' },
    notice: { icon: '📢', label: 'Thông báo', cls: 'type-notice' },
  };

  const CONTENT_CATEGORIES = [
    { key: 'theory', icon: '📘', label: 'Lý thuyết chính & Slide', desc: 'Bài giảng, slide, đề cương, nội dung học chính' },
    { key: 'exercises', icon: '📝', label: 'Bài tập, Lab & Quiz', desc: 'Bài tập về nhà, thí nghiệm/Lab, trắc nghiệm, đồ án' },
    { key: 'reference', icon: '🎬', label: 'Tài liệu tham khảo & Video', desc: 'Tài liệu đọc thêm, video ghi hình, datasheet, link ngoài' },
    { key: 'grades', icon: '📊', label: 'Điểm số & Thi cử', desc: 'Bảng điểm, đề thi mẫu, đáp án chấm, lịch thi' },
    { key: 'notices', icon: '📢', label: 'Thông báo & Khảo sát', desc: 'Thông báo lớp học, diễn đàn, khảo sát, link nhóm' },
  ];

  function inferItemCategoryClient(it, sectionTitle = '') {
    const raw = String((it && it.category) || '').toLowerCase();
    if (CONTENT_CATEGORIES.some((c) => c.key === raw)) return raw;
    const text = `${(it && it.title) || ''} ${sectionTitle || ''} ${(it && it.summary) || ''}`.toLowerCase();
    if (/(điểm|diem|score|grade|đề thi|de thi|đáp án|midterm|final|lịch thi|rubric)/i.test(text)) return 'grades';
    if ((it && (it.type === 'assignment' || it.type === 'quiz')) || /(bài tập|bai tap|assignment|homework|lab|thí nghiệm|quiz|đồ án|project)/i.test(text)) return 'exercises';
    if ((it && it.type === 'notice') || /(thông báo|announcement|forum|diễn đàn|khảo sát|survey|zalo|meet|zoom)/i.test(text)) return 'notices';
    if (/(tham khảo|reference|video|youtube|record|datasheet|manual|github|drive\.google)/i.test(text)) return 'reference';
    if ((it && it.type === 'pdf') || /(slide|bài giảng|lecture|chương|chapter|lý thuyết|giáo trình|syllabus)/i.test(text)) return 'theory';
    return 'reference';
  }

  function formatCourseHubProgress(p) {
    if (!p) return { pct: 0, label: '', isBatch: false };
    const isBatch = Boolean(p.batch || ui.courseHub.busyBatch);
    const pct = p.total > 0 ? Math.min(100, Math.round((p.current / p.total) * 100)) : (isBatch ? 12 : 20);
    if (isBatch) {
      const coursePrefix = p.totalCourses > 0 && p.courseIndex > 0
        ? `Môn ${p.courseIndex}/${p.totalCourses}${p.courseCode ? ` · ${p.courseCode}` : ''} — `
        : '';
      if (p.status === 'discovering') {
        return { pct: 8, label: `🔎 ${p.title || 'Đang tìm danh sách môn kỳ hiện tại trên BK-LMS...'}`, isBatch: true };
      }
      if (p.status === 'ai') {
        return { pct: Math.max(15, pct), label: `✨ ${coursePrefix}${p.title || 'AI đang phân loại tệp vào 5 thể loại...'}`, isBatch: true };
      }
      return {
        pct: Math.max(10, pct),
        label: `⚡ ${coursePrefix}${p.title || 'Đang đọc toàn bộ học liệu kỳ hiện tại...'}`,
        isBatch: true,
      };
    }
    const label = p.status === 'ai'
      ? '✨ AI đang đọc tóm tắt & phân loại từng tệp vào 5 thể loại...'
      : (p.total > 1 ? `📖 Đang đọc tệp ${p.current}/${p.total}: ${p.title || ''}` : (p.title || 'Đang quét học liệu BK-LMS...'));
    return { pct, label, isBatch: false };
  }

  async function triggerScanCurrentLmsCourse() {
    if (ui.courseHub.busyScan || ui.courseHub.busyBatch || typeof window.mybk.scanCurrentLmsCourse !== 'function') return null;
    ui.courseHub.busyScan = true;
    ui.courseHub.scanProgress = { current: 0, total: 1, title: 'Đang kết nối trang BK-LMS...', status: 'scanning' };
    if (ui.activeTab === 'coursehub') renderCourseHub();
    try {
      const res = await window.mybk.scanCurrentLmsCourse();
      if (res && res.ok && res.course) {
        ui.courseHub.courses = res.courses || { ...ui.courseHub.courses, [res.course.courseCode]: res.course };
        ui.courseHub.selectedCode = res.course.courseCode;
        ui.courseHub.expanded = {};
        const aiTag = res.usedAi ? ' · AI đã phân loại nội dung' : ' · Đã phân loại thông minh';
        const readTag = res.inspectedCount > 0 ? ` (đọc sâu ${res.inspectedCount} tệp)` : '';
        showToast(
          `Đã quét ${res.course.courseCode}${readTag}${aiTag}!`,
          'success'
        );
        return res;
      }
      showToast((res && res.error) || 'Không thể quét trang môn học BK-LMS.', 'warning');
      return res;
    } finally {
      ui.courseHub.busyScan = false;
      ui.courseHub.scanProgress = null;
      if (ui.activeTab === 'coursehub') renderCourseHub();
    }
  }

  async function triggerScanAllCurrentLmsCourses() {
    if (ui.courseHub.busyScan || ui.courseHub.busyBatch || typeof window.mybk.scanAllCurrentLmsCourses !== 'function') return null;
    ui.courseHub.busyBatch = true;
    ui.courseHub.scanProgress = {
      batch: true,
      current: 0,
      total: 1,
      courseIndex: 0,
      totalCourses: 0,
      title: 'Đang tìm danh sách môn kỳ hiện tại trên BK-LMS...',
      status: 'discovering',
    };
    if (ui.activeTab === 'coursehub') renderCourseHub();
    try {
      const res = await window.mybk.scanAllCurrentLmsCourses();
      if (res && res.courses) {
        ui.courseHub.courses = res.courses;
      }
      if (res && res.ok) {
        const processed = Number(res.processedCount) || 0;
        const total = Number(res.totalCourses) || processed;
        const files = Number(res.totalFiles) || 0;
        const inspected = Number(res.totalInspected) || 0;
        if (res.cancelled) {
          showToast(
            `Đã dừng theo yêu cầu — đã lưu gọn ${processed}/${total} môn (${files} tệp) vào Course Hub.`,
            'info'
          );
        } else {
          showToast(
            `Đã tự động đọc & xếp gọn ${processed}/${total} môn kỳ này (${files} tệp · đọc sâu ${inspected} tệp)!`,
            'success'
          );
        }
        return res;
      }
      if (res && res.needsLogin) {
        showToast(res.error || 'Hãy đăng nhập SSO trên cổng BK-LMS trước khi đọc tự động.', 'warning');
      } else {
        showToast((res && res.error) || 'Không thể tự động đọc toàn bộ BK-LMS kỳ này.', 'warning');
      }
      return res;
    } finally {
      ui.courseHub.busyBatch = false;
      ui.courseHub.scanProgress = null;
      if (ui.activeTab === 'coursehub') renderCourseHub();
    }
  }

  function renderCourseHub() {
    const chState = ui.courseHub;
    const coursesMap = chState.courses || {};
    const courseList = Object.values(coursesMap).sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
    const isAnyBusy = Boolean(chState.busyScan || chState.busyBatch || chState.busyAi);

    if (!chState.selectedCode || !coursesMap[chState.selectedCode]) {
      chState.selectedCode = courseList[0] ? courseList[0].courseCode : '';
    }
    const activeCourse = chState.selectedCode ? coursesMap[chState.selectedCode] : null;
    const query = String(chState.search || '').trim().toLowerCase();
    const viewMode = chState.viewMode === 'chapter' ? 'chapter' : 'category';

    const progressBannerHtml = chState.scanProgress ? (() => {
      const info = formatCourseHubProgress(chState.scanProgress);
      return `
        <div class="coursehub-progress-banner${info.isBatch ? ' batch-mode' : ''}" id="coursehub-scan-progress">
          <div class="ch-prog-top">
            <span>${esc(info.label)}</span>
            <div class="ch-prog-actions">
              <strong>${info.pct}%</strong>
              ${info.isBatch ? '<button type="button" id="btn-ch-cancel-batch" class="danger-ghost-btn small-btn">✕ Hủy</button>' : ''}
            </div>
          </div>
          <div class="stat-bar"><span style="width:${Math.max(8, info.pct)}%"></span></div>
        </div>`;
    })() : '';

    const coursePillsHtml = courseList
      .map((c) => {
        const totalItems = (c.chapters || []).reduce((s, ch) => s + ((ch.items && ch.items.length) || 0), 0);
        const isSel = activeCourse && activeCourse.courseCode === c.courseCode;
        return `
          <button type="button" class="coursehub-course-pill${isSel ? ' active' : ''}" data-ch-code="${esc(c.courseCode)}">
            <strong>${esc(c.courseCode)}</strong>
            <span>${esc(c.courseName)}</span>
            <small>${totalItems} tệp${c.deepAnalyzed ? ' · 📖 Đã đọc sâu' : ''}${c.organizedByAi ? ' · ✨ AI' : ''}</small>
          </button>
        `;
      })
      .join('');

    const renderFileRowHtml = (it, { showCategorySelect = true } = {}) => {
      const meta = RESOURCE_TYPE_META[it.type] || RESOURCE_TYPE_META.link;
      const safeUrl = it.url ? esc(it.url) : '';
      const ft = it.detectedFileType && it.detectedFileType !== 'link' && it.detectedFileType !== 'html'
        ? String(it.detectedFileType).toUpperCase()
        : meta.label;
      const curCat = inferItemCategoryClient(it, it._sectionTitle || '');
      return `
        <div class="coursehub-item-row">
          <span class="coursehub-type-badge ${meta.cls}">${meta.icon} ${esc(ft)}</span>
          <div class="coursehub-item-main">
            <div class="ch-item-title-line">
              ${safeUrl
                ? `<button type="button" class="coursehub-item-link" data-open-url="${safeUrl}" title="Mở trực tiếp trên BK-LMS">${esc(it.title)}</button>`
                : `<span class="coursehub-item-title">${esc(it.title)}</span>`}
              ${it.chapterTag ? `<span class="ch-chapter-tag">${esc(it.chapterTag)}</span>` : ''}
              ${it.inspected ? '<span class="ch-inspected-dot" title="Đã đọc nội dung thực tế bên trong tệp">✓ Đã đọc</span>' : ''}
              ${it.deadline ? `<span class="coursehub-deadline-pill">⏰ ${esc(it.deadline)}</span>` : ''}
            </div>
            ${it.summary ? `<div class="ch-item-summary">${esc(it.summary)}</div>` : ''}
          </div>
          <div class="ch-item-right">
            ${showCategorySelect ? `
              <select class="split-select ch-cat-override-sel" data-item-url="${safeUrl}" data-item-title="${esc(it.title)}" title="Đổi thể loại cho tệp này" aria-label="Đổi thể loại tệp">
                ${CONTENT_CATEGORIES.map((c) => `<option value="${c.key}" ${curCat === c.key ? 'selected' : ''}>${c.icon} ${c.label.split('&')[0].trim()}</option>`).join('')}
              </select>` : ''}
            ${safeUrl ? `<button type="button" class="ghost-btn small-btn coursehub-open-btn" data-open-url="${safeUrl}" title="Mở trên WebContentsView">Mở ↗</button>` : ''}
          </div>
        </div>
      `;
    };

    let bodyHtml = '';
    if (!activeCourse) {
      bodyHtml = `
        <div class="coursehub-empty-card">
          <div class="coursehub-empty-icon">📚</div>
          <h3>Course Hub — Tự động đọc hết BK-LMS kỳ hiện tại &amp; Xếp gọn bằng AI</h3>
          <p class="muted">
            Chỉ cần bấm <strong>⚡ Đọc hết BK-LMS kỳ hiện tại</strong>, hệ thống sẽ tự tìm tất cả môn đang học kỳ này trên BK-LMS, đọc sâu nội dung từng tệp (PDF/DOCX/Trang bài giảng) và xếp gọn vào 5 nhóm: <em>Lý thuyết chính</em>, <em>Bài tập &amp; Lab</em>, <em>Tham khảo &amp; Video</em>, <em>Điểm &amp; Thi cử</em>, <em>Thông báo</em>.
          </p>
          <div class="planner-btn-row" style="justify-content:center;margin-top:12px;">
            <button type="button" id="btn-ch-scan-all-empty" class="primary-btn" ${isAnyBusy ? 'disabled' : ''}>
              ${chState.busyBatch ? '⏳ Đang đọc tất cả môn kỳ này...' : '⚡ Đọc hết BK-LMS kỳ hiện tại'}
            </button>
            <button type="button" id="btn-ch-open-lms-portal" class="secondary-btn">🏛️ Mở cổng BK-LMS</button>
            <button type="button" id="btn-ch-scan-empty" class="secondary-btn" ${isAnyBusy ? 'disabled' : ''}>
              ${chState.busyScan ? '⏳ Đang quét...' : '🔍 Quét 1 môn đang mở'}
            </button>
          </div>
        </div>
      `;
    } else {
      const chapters = Array.isArray(activeCourse.chapters) ? activeCourse.chapters : [];
      const flatItems = [];
      for (const ch of chapters) {
        for (const it of (ch.items || [])) {
          flatItems.push({ ...it, _sectionTitle: ch.title || '' });
        }
      }

      let accordionHtml = '';
      if (viewMode === 'category') {
        const grouped = new Map(CONTENT_CATEGORIES.map((c) => [c.key, []]));
        for (const it of flatItems) {
          const cat = inferItemCategoryClient(it, it._sectionTitle);
          if (query) {
            const hay = `${it.title || ''} ${it.summary || ''} ${it.chapterTag || ''} ${it._sectionTitle || ''} ${it.deadline || ''}`.toLowerCase();
            if (!hay.includes(query)) continue;
          }
          (grouped.get(cat) || grouped.get('reference')).push(it);
        }

        const sections = CONTENT_CATEGORIES.map((catDef, idx) => {
          const list = grouped.get(catDef.key) || [];
          if (query && list.length === 0) return '';
          const expKey = `${activeCourse.courseCode}:cat:${catDef.key}`;
          const isOpen = query
            ? list.length > 0
            : (Object.prototype.hasOwnProperty.call(chState.expanded, expKey)
                ? Boolean(chState.expanded[expKey])
                : (list.length > 0 && idx < 3));

          return `
            <article class="coursehub-chapter ch-cat-card cat-${catDef.key}${isOpen ? ' open' : ''}${list.length === 0 ? ' empty-cat' : ''}" data-category-key="${catDef.key}">
              <div class="coursehub-chapter-head" data-toggle-chapter="${esc(expKey)}" role="button" tabindex="0" aria-expanded="${isOpen ? 'true' : 'false'}">
                <div class="coursehub-chapter-title-wrap">
                  <span class="coursehub-chapter-num ch-cat-icon">${catDef.icon}</span>
                  <div class="coursehub-chapter-meta">
                    <strong>${esc(catDef.label)}</strong>
                    <small>${esc(catDef.desc)}</small>
                  </div>
                </div>
                <div class="coursehub-chapter-actions">
                  <span class="planner-pill">${list.length} tệp</span>
                  ${list.length > 0 ? `<button type="button" class="secondary-btn small-btn btn-ch-ask-ai-cat" data-ask-category="${catDef.key}" title="Hỏi AI Copilot về toàn bộ nhóm tài liệu này">✨ Hỏi AI</button>` : ''}
                  <span class="coursehub-chevron" aria-hidden="true">▸</span>
                </div>
              </div>
              <div class="ch-acc-collapse${isOpen ? ' open' : ''}">
                <div class="ch-acc-collapse-inner">
                  <div class="coursehub-chapter-body">
                    ${list.length === 0
                      ? '<div class="coursehub-no-items muted">Chưa có tệp nào trong thể loại này. Bạn có thể chuyển tệp từ nhóm khác bằng menu chọn bên phải mỗi mục.</div>'
                      : list.map((it) => renderFileRowHtml(it, { showCategorySelect: true })).join('')}
                  </div>
                </div>
              </div>
            </article>
          `;
        }).filter(Boolean).join('');

        accordionHtml = sections || '<div class="clean-empty">Không tìm thấy tài liệu nào khớp từ khóa.</div>';
      } else {
        const filteredChapters = chapters
          .map((ch) => {
            const items = Array.isArray(ch.items) ? ch.items : [];
            if (!query) return { ...ch, _items: items };
            const chMatch = `${ch.title || ''} ${ch.summary || ''}`.toLowerCase().includes(query);
            const matchedItems = items.filter((it) => {
              const meta = RESOURCE_TYPE_META[it.type] || RESOURCE_TYPE_META.link;
              return `${it.title || ''} ${it.summary || ''} ${it.type || ''} ${meta.label} ${it.deadline || ''}`.toLowerCase().includes(query);
            });
            if (!chMatch && matchedItems.length === 0) return null;
            return { ...ch, _items: chMatch ? items : matchedItems };
          })
          .filter(Boolean);

        accordionHtml = filteredChapters.length === 0
          ? '<div class="clean-empty">Không tìm thấy chương hoặc tài liệu phù hợp với từ khóa tìm kiếm.</div>'
          : filteredChapters
              .map((ch, idx) => {
                const expKey = `${activeCourse.courseCode}:${ch.index}`;
                const isOpen = query
                  ? true
                  : (Object.prototype.hasOwnProperty.call(chState.expanded, expKey)
                      ? Boolean(chState.expanded[expKey])
                      : idx < 2);
                const itemsHtml = (ch._items || []).length === 0
                  ? '<div class="coursehub-no-items muted">Chưa có tệp/hoạt động cụ thể trong mục này.</div>'
                  : ch._items.map((it) => renderFileRowHtml({ ...it, _sectionTitle: ch.title }, { showCategorySelect: true })).join('');

                return `
                  <article class="coursehub-chapter${isOpen ? ' open' : ''}" data-chapter-idx="${ch.index}">
                    <div class="coursehub-chapter-head" data-toggle-chapter="${esc(expKey)}" role="button" tabindex="0" aria-expanded="${isOpen ? 'true' : 'false'}">
                      <div class="coursehub-chapter-title-wrap">
                        <span class="coursehub-chapter-num">Mục ${ch.index}</span>
                        <div class="coursehub-chapter-meta">
                          <strong>${esc(ch.title)}</strong>
                          ${ch.summary ? `<small>${esc(ch.summary)}</small>` : ''}
                        </div>
                      </div>
                      <div class="coursehub-chapter-actions">
                        <span class="planner-pill">${(ch._items || []).length} tệp</span>
                        <button type="button" class="secondary-btn small-btn btn-ch-ask-ai" data-ask-chapter="${ch.index}" title="Mở AI Copilot để hỏi về chương này">✨ Hỏi AI</button>
                        <span class="coursehub-chevron" aria-hidden="true">▸</span>
                      </div>
                    </div>
                    <div class="ch-acc-collapse${isOpen ? ' open' : ''}">
                      <div class="ch-acc-collapse-inner">
                        <div class="coursehub-chapter-body">
                          ${itemsHtml}
                        </div>
                      </div>
                    </div>
                  </article>
                `;
              })
              .join('');
      }

      const inspectedTotal = flatItems.filter((it) => it.inspected).length;

      bodyHtml = `
        <div class="coursehub-active-card">
          <div class="coursehub-active-head">
            <div>
              <h3>${esc(activeCourse.courseCode)} — ${esc(activeCourse.courseName)}</h3>
              <p class="muted" style="font-size:12px;margin-top:2px;">
                ${flatItems.length} tệp · ${chapters.length} mục LMS${inspectedTotal > 0 ? ` · 📖 Đã đọc sâu ${inspectedTotal}/${flatItems.length} tệp` : ''}
                · Cập nhật: ${activeCourse.updatedAt ? esc(new Date(activeCourse.updatedAt).toLocaleString('vi-VN', { hour12: false })) : '—'}
                ${activeCourse.organizedByAi ? ' · ✨ AI phân loại' : ''}
              </p>
            </div>
            <div class="planner-btn-row">
              <div class="segmented-pill-group" role="tablist" aria-label="Kiểu xem học liệu">
                <button type="button" class="seg-btn ${viewMode === 'category' ? 'active' : ''}" data-ch-view="category">📂 5 Thể loại</button>
                <button type="button" class="seg-btn ${viewMode === 'chapter' ? 'active' : ''}" data-ch-view="chapter">📑 Theo chương</button>
              </div>
              <button type="button" id="btn-ch-deep-classify" class="primary-btn small-btn" ${chState.busyAi ? 'disabled' : ''}>
                ${chState.busyAi ? '📖 Đang đọc & phân loại...' : '✨ Đọc từng tệp & Phân loại AI'}
              </button>
              ${viewMode === 'chapter' ? `
                <button type="button" id="btn-ch-ai-organize" class="secondary-btn small-btn" ${chState.busyAi ? 'disabled' : ''} title="Dùng AI gom lại các mục thành Chương 1, 2, 3...">
                  📑 Xếp chương AI
                </button>` : ''}
              ${activeCourse.courseUrl ? `<button type="button" id="btn-ch-open-lms" class="secondary-btn small-btn" data-open-url="${esc(activeCourse.courseUrl)}">↗ BK-LMS</button>` : ''}
              <button type="button" id="btn-ch-delete" class="danger-ghost-btn small-btn" title="Xóa môn này khỏi Course Hub">🗑️</button>
            </div>
          </div>

          <div class="coursehub-search-row">
            <input type="search" id="coursehub-search" class="planner-text-input" placeholder="Tìm nhanh slide, bài tập, đề thi, bảng điểm, tóm tắt AI..." value="${esc(chState.search)}" />
          </div>

          <div class="coursehub-accordion" id="coursehub-accordion">
            ${accordionHtml}
          </div>
        </div>
      `;
    }

    dom.content.innerHTML = `
      <div class="coursehub-layout">
        ${progressBannerHtml}
        <div class="coursehub-top-bar">
          <div class="coursehub-course-strip" id="coursehub-course-strip">
            ${coursePillsHtml || '<span class="muted" style="font-size:12px;">Chưa có môn học nào được quét.</span>'}
          </div>
          <div class="planner-btn-row">
            <button type="button" id="btn-ch-scan-all-current" class="primary-btn small-btn" ${isAnyBusy ? 'disabled' : ''} title="Tự tìm tất cả môn đang học kỳ hiện tại trên BK-LMS, đọc sâu từng tệp và phân loại bằng AI">
              ${chState.busyBatch ? '⏳ Đang đọc tất cả môn...' : '⚡ Đọc hết BK-LMS kỳ hiện tại'}
            </button>
            <button type="button" id="btn-ch-scan" class="secondary-btn small-btn" ${isAnyBusy ? 'disabled' : ''} title="Chỉ quét trang môn học BK-LMS đang mở trên trình duyệt">
              ${chState.busyScan ? '⏳ Đang quét...' : '🔍 Quét 1 môn'}
            </button>
          </div>
        </div>
        ${bodyHtml}
      </div>
    `;

    // Bind Course Hub events
    const btnScanAll = document.getElementById('btn-ch-scan-all-current');
    const btnScanAllEmpty = document.getElementById('btn-ch-scan-all-empty');
    if (btnScanAll) btnScanAll.addEventListener('click', () => triggerScanAllCurrentLmsCourses());
    if (btnScanAllEmpty) btnScanAllEmpty.addEventListener('click', () => triggerScanAllCurrentLmsCourses());

    const btnCancelBatch = document.getElementById('btn-ch-cancel-batch');
    if (btnCancelBatch && typeof window.mybk.cancelCourseHubBatchScan === 'function') {
      btnCancelBatch.addEventListener('click', async () => {
        btnCancelBatch.disabled = true;
        btnCancelBatch.textContent = 'Đang dừng...';
        await window.mybk.cancelCourseHubBatchScan();
      });
    }

    const btnScan = document.getElementById('btn-ch-scan');
    const btnScanEmpty = document.getElementById('btn-ch-scan-empty');
    if (btnScan) btnScan.addEventListener('click', () => triggerScanCurrentLmsCourse());
    if (btnScanEmpty) btnScanEmpty.addEventListener('click', () => triggerScanCurrentLmsCourse());

    const btnOpenPortal = document.getElementById('btn-ch-open-lms-portal');
    if (btnOpenPortal && typeof onOpenPortal === 'function') {
      btnOpenPortal.addEventListener('click', () => onOpenPortal('lms'));
    }

    dom.content.querySelectorAll('.coursehub-course-pill[data-ch-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chState.selectedCode = btn.dataset.chCode;
        chState.search = '';
        renderCourseHub();
      });
    });

    dom.content.querySelectorAll('[data-ch-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chState.viewMode = btn.dataset.chView === 'chapter' ? 'chapter' : 'category';
        renderCourseHub();
      });
    });

    const searchInput = document.getElementById('coursehub-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        chState.search = searchInput.value;
        const caret = searchInput.selectionStart;
        renderCourseHub();
        const nextInp = document.getElementById('coursehub-search');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(caret, caret); } catch {}
        }
      });
    }

    const btnDeepClassify = document.getElementById('btn-ch-deep-classify');
    if (btnDeepClassify && activeCourse) {
      btnDeepClassify.addEventListener('click', async () => {
        if (chState.busyAi || typeof window.mybk.deepClassifyCourseMaterials !== 'function') return;
        chState.busyAi = true;
        chState.scanProgress = { current: 0, total: 1, title: 'Đang mở đọc từng tệp trên BK-LMS...', status: 'reading' };
        renderCourseHub();
        try {
          const res = await window.mybk.deepClassifyCourseMaterials(activeCourse.courseCode);
          if (res && res.ok && res.course) {
            chState.courses = res.courses || { ...chState.courses, [res.course.courseCode]: res.course };
            chState.viewMode = 'category';
            chState.expanded = {};
            const modeMsg = res.usedAi ? 'AI Gemini đã phân loại' : 'Đã phân loại thông minh (offline)';
            showToast(
              `${modeMsg} ${res.totalItems || 0} tệp (đọc sâu ${res.inspectedCount || 0} tệp) cho ${res.course.courseCode}!`,
              'success'
            );
          } else {
            showToast((res && res.error) || 'Không thể đọc sâu & phân loại môn học.', 'error');
          }
        } finally {
          chState.busyAi = false;
          chState.scanProgress = null;
          renderCourseHub();
        }
      });
    }

    const btnAiOrg = document.getElementById('btn-ch-ai-organize');
    if (btnAiOrg && activeCourse) {
      btnAiOrg.addEventListener('click', async () => {
        if (chState.busyAi || typeof window.mybk.aiOrganizeCourseMaterials !== 'function') return;
        chState.busyAi = true;
        renderCourseHub();
        try {
          const res = await window.mybk.aiOrganizeCourseMaterials(activeCourse.courseCode);
          if (res && res.ok && res.course) {
            chState.courses = res.courses || { ...chState.courses, [res.course.courseCode]: res.course };
            chState.expanded = {};
            showToast(`AI đã sắp xếp ${res.course.courseCode} thành ${res.course.chapters.length} chương!`, 'success');
          } else if (res && res.needsApiKey) {
            showToast(res.error, 'warning');
            if (typeof onOpenApiKeySettings === 'function') onOpenApiKeySettings();
          } else {
            showToast((res && res.error) || 'AI không thể sắp xếp chương.', 'error');
          }
        } finally {
          chState.busyAi = false;
          renderCourseHub();
        }
      });
    }

    const btnDel = document.getElementById('btn-ch-delete');
    if (btnDel && activeCourse) {
      btnDel.addEventListener('click', async () => {
        if (!window.confirm(`Xóa tài liệu đã lưu của môn ${activeCourse.courseCode} khỏi Course Hub?`)) return;
        const res = await window.mybk.deleteCourseMaterials(activeCourse.courseCode);
        if (res && res.ok) {
          chState.courses = res.courses || {};
          chState.selectedCode = Object.keys(chState.courses)[0] || '';
          showToast(`Đã xóa ${activeCourse.courseCode} khỏi Course Hub.`, 'info');
          renderCourseHub();
        }
      });
    }

    dom.content.querySelectorAll('.ch-cat-override-sel').forEach((sel) => {
      sel.addEventListener('change', async (e) => {
        e.stopPropagation();
        if (!activeCourse || typeof window.mybk.updateCourseItemCategory !== 'function') return;
        const res = await window.mybk.updateCourseItemCategory(activeCourse.courseCode, {
          url: sel.dataset.itemUrl || '',
          title: sel.dataset.itemTitle || '',
          category: sel.value,
        });
        if (res && res.ok && res.courses) {
          chState.courses = res.courses;
          showToast(`Đã chuyển tệp sang "${sel.options[sel.selectedIndex].textContent}"`, 'success');
          renderCourseHub();
        } else {
          showToast((res && res.error) || 'Không thể đổi thể loại tệp.', 'error');
        }
      });
    });

    dom.content.querySelectorAll('[data-open-url]').forEach((elBtn) => {
      elBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const url = elBtn.dataset.openUrl;
        if (!url || typeof window.mybk.openLmsUrlInApp !== 'function') return;
        const res = await window.mybk.openLmsUrlInApp(url);
        if (res && !res.ok) {
          showToast(res.error || 'Không thể mở liên kết.', 'error');
        }
      });
    });

    // Smooth CSS Grid Accordion toggle without full DOM nuke
    dom.content.querySelectorAll('[data-toggle-chapter]').forEach((head) => {
      const toggle = (e) => {
        if (e.target && e.target.closest && (e.target.closest('.btn-ch-ask-ai') || e.target.closest('.btn-ch-ask-ai-cat'))) return;
        const key = head.dataset.toggleChapter;
        const curExpanded = head.getAttribute('aria-expanded') === 'true';
        const nextOpen = !curExpanded;
        chState.expanded[key] = nextOpen;
        head.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        const card = head.closest('.coursehub-chapter');
        if (card) {
          card.classList.toggle('open', nextOpen);
          const collapse = card.querySelector('.ch-acc-collapse');
          if (collapse) collapse.classList.toggle('open', nextOpen);
        }
      };
      head.addEventListener('click', toggle);
      head.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle(e);
        }
      });
    });

    dom.content.querySelectorAll('.btn-ch-ask-ai-cat[data-ask-category]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!activeCourse || typeof onAskCopilot !== 'function') return;
        const catKey = btn.dataset.askCategory;
        const catDef = CONTENT_CATEGORIES.find((c) => c.key === catKey);
        if (!catDef) return;
        const items = [];
        for (const ch of activeCourse.chapters || []) {
          for (const it of ch.items || []) {
            if (inferItemCategoryClient(it, ch.title) === catKey) items.push(it);
          }
        }
        const itemLines = items
          .slice(0, 18)
          .map((it) => `- ${it.title}${it.chapterTag ? ` [${it.chapterTag}]` : ''}${it.summary ? `: ${it.summary}` : ''}${it.deadline ? ` (Hạn: ${it.deadline})` : ''}`)
          .join('\n');
        onAskCopilot({
          courseId: activeCourse.courseCode,
          text:
            `Hãy tóm tắt trọng tâm & gợi ý cách học hiệu quả cho nhóm **${catDef.label}** của môn **${activeCourse.courseCode} — ${activeCourse.courseName}**.\n` +
            `Danh sách tệp trong nhóm:\n${itemLines}`,
          action: 'chat',
          context: {
            pageTitle: `${activeCourse.courseCode} · ${catDef.label}`,
            pageUrl: activeCourse.courseUrl || '',
          },
        });
      });
    });

    dom.content.querySelectorAll('.btn-ch-ask-ai[data-ask-chapter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!activeCourse || typeof onAskCopilot !== 'function') return;
        const chIdx = Number(btn.dataset.askChapter);
        const chapter = (activeCourse.chapters || []).find((c) => Number(c.index) === chIdx);
        if (!chapter) return;
        const itemLines = (chapter.items || [])
          .slice(0, 15)
          .map((it) => `- [${it.type.toUpperCase()}] ${it.title}${it.deadline ? ` (Hạn: ${it.deadline})` : ''}`)
          .join('\n');
        const prompt =
          `Hãy tóm tắt trọng tâm cần học, các kiến thức quan trọng và gợi ý lộ trình ôn tập cho **${chapter.title}** ` +
          `của môn **${activeCourse.courseCode} — ${activeCourse.courseName}**.\n` +
          (chapter.summary ? `Mô tả chương: ${chapter.summary}\n` : '') +
          (itemLines ? `Danh sách tài liệu/hoạt động trong chương:\n${itemLines}` : '');
        onAskCopilot({
          courseId: activeCourse.courseCode,
          text: prompt,
          action: 'chat',
          context: {
            pageTitle: `${activeCourse.courseCode} · ${chapter.title}`,
            pageUrl: activeCourse.courseUrl || '',
          },
        });
      });
    });
  }

  // --- TAB 1: TỔNG QUAN (GỌN SẠCH — BẤM VÀO THẺ MỚI BUNG MƯỢT) ---
  function renderOverview() {
    const { state, progress, learningAnalysis } = ui.data;
    const la = learningAnalysis || {};
    const pct = Math.min(100, Math.round(((progress.completedCredits || 0) / (progress.totalRequired || 132)) * 100));

    const nowMs = Date.now();
    const allDeadlines = Array.isArray(state.deadlines) ? state.deadlines : [];
    const upcomingDeadlines = allDeadlines
      .filter((d) => !d.completed && d.dueAt && new Date(d.dueAt).getTime() >= nowMs)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
    const pastDeadlines = allDeadlines
      .filter((d) => d.completed || !d.dueAt || new Date(d.dueAt).getTime() < nowMs)
      .sort((a, b) => new Date(b.dueAt || 0).getTime() - new Date(a.dueAt || 0).getTime());
    const shownDeadlines = (ui.deadlineFilter === 'past' ? pastDeadlines : upcomingDeadlines).slice(0, 10);

    const timetable = state.timetable || [];
    const weekMeta = getTimetableWeekMeta(timetable);
    const jsDay = new Date().getDay();
    const todayBkDay = jsDay === 0 ? 8 : jsDay + 1;
    const todayClasses = weekMeta.validSlots.filter((c) => Number(c.day) === todayBkDay && isSlotActiveInWeek(c, weekMeta.currentWeek));
    const thisWeekClasses = weekMeta.filteredSlots;
    const exams = Array.isArray(state.exams) ? state.exams : [];
    const examMeta = getExamWeekMeta(exams);
    const nearExams = examMeta.nearExams;
    const bottlenecks = progress.bottleneckCourses || [];
    const cleanInsights = (la.insights || ['Đồng bộ dữ liệu để phân tích nhịp học thực tế của bạn.'])
      .filter((line) => !/(\bGPA\b|TB\s*\d+(?:[.,]\d+)?\s*\/\s*10|cải thiện điểm)/i.test(String(line || '')));
    const displayedInsights = cleanInsights.length > 0
      ? cleanInsights
      : ['Đồng bộ dữ liệu để phân tích nhịp học thực tế của bạn.'];

    const expandedHtml =
      ui.overviewPanel === 'timetable'
        ? renderGcalTimetableCard(timetable)
        : ui.overviewPanel === 'exams'
          ? renderExamsScheduleCard(exams)
          : ui.overviewPanel === 'insights'
            ? `
              <div class="planner-reveal-panel">
                <div class="planner-card-head">
                  <h3>Phân tích học tập & Nút cổ chai</h3>
                  <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
                </div>
                <ul class="planner-insights-list">
                  ${displayedInsights.map((line) => `<li>${esc(line)}</li>`).join('')}
                </ul>
                ${bottlenecks.length ? `<div class="muted" style="margin-top:10px;font-size:12px;">Môn nút cổ chai cần học sớm: <strong>${bottlenecks.slice(0, 6).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ')}</strong></div>` : ''}
              </div>`
            : ui.overviewPanel === 'manual'
              ? `
                <div class="planner-reveal-panel">
                  <div class="planner-card-head">
                    <h3>Nhập / Dán dữ liệu thủ công</h3>
                    <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
                  </div>
                  <div class="planner-manual-row">
                    <select id="planner-manual-kind" class="split-select">
                      <option value="transcript">Danh sách môn đã học</option>
                      <option value="dkmh">Danh sách lớp ĐKMH</option>
                    </select>
                    <button type="button" id="btn-planner-manual-import" class="primary-btn small-btn">Nhập dữ liệu</button>
                  </div>
                  <textarea id="planner-manual-text" class="planner-textarea" rows="3" placeholder="Dán danh sách môn hoặc bảng nhóm lớp ĐKMH vào đây..."></textarea>
                </div>`
              : '';

    dom.content.innerHTML = `
      <div class="planner-kpi-strip">
        <button type="button" class="kpi-tile ${ui.overviewPanel === 'insights' ? 'active' : ''}" data-open-panel="insights">
          <div class="kpi-tile-head">
            <span class="kpi-label">Tiến độ</span>
            <span class="kpi-chevron">▾</span>
          </div>
          <strong class="kpi-val">${progress.completedCredits || 0} <small>/ ${progress.totalRequired || 132} TC</small></strong>
          <div class="kpi-bar"><span style="width:${pct}%"></span></div>
        </button>

        <button type="button" class="kpi-tile ${ui.overviewPanel === 'timetable' ? 'active' : ''}" data-open-panel="timetable">
          <div class="kpi-tile-head">
            <span class="kpi-label">Lịch học</span>
            <span class="kpi-chevron">▾</span>
          </div>
          <strong class="kpi-val">${todayClasses.length > 0 ? `${todayClasses.length} buổi` : `${thisWeekClasses.length} buổi`}</strong>
          <span class="kpi-sub">${todayClasses.length > 0 ? `Hôm nay (Tuần ${weekMeta.currentWeek})` : (weekMeta.resolvedWeek === 'all' ? 'Tất cả tuần' : `Tuần ${weekMeta.resolvedWeek}`)}</span>
        </button>

        <button type="button" class="kpi-tile ${ui.overviewPanel === 'exams' ? 'active' : ''}" data-open-panel="exams">
          <div class="kpi-tile-head">
            <span class="kpi-label">Lịch thi</span>
            <span class="kpi-chevron">▾</span>
          </div>
          <strong class="kpi-val">${nearExams.length} môn</strong>
          <span class="kpi-sub">${nearExams.length > 0 ? 'Trong 45 ngày tới' : 'Không có lịch gần'}</span>
        </button>

        <div class="kpi-tile static">
          <div class="kpi-tile-head">
            <span class="kpi-label">Deadline</span>
          </div>
          <strong class="kpi-val">${upcomingDeadlines.length}</strong>
          <span class="kpi-sub">${upcomingDeadlines.length > 0 ? 'Sắp tới hạn' : 'Đang trống'}</span>
        </div>
      </div>

      ${renderTodayClassesStrip(timetable)}

      ${expandedHtml}

      <div class="planner-section-clean">
        <div class="planner-section-head">
          <h3>${ui.deadlineFilter === 'past' ? 'Deadline đã qua' : 'Deadline sắp tới'}</h3>
          <div class="planner-btn-row">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.deadlineFilter === 'upcoming' ? 'active' : ''} btn-dl-filter" data-filter="upcoming">Sắp tới (${upcomingDeadlines.length})</button>
              <button type="button" class="seg-btn ${ui.deadlineFilter === 'past' ? 'active' : ''} btn-dl-filter" data-filter="past">Đã qua (${pastDeadlines.length})</button>
            </div>
            ${pastDeadlines.length > 0 ? '<button type="button" class="ghost-btn small-btn" id="btn-clear-deadlines" title="Xóa các bài đã quá hạn">Dọn cũ</button>' : ''}
          </div>
        </div>
        ${shownDeadlines.length === 0
          ? `<div class="clean-empty">${ui.deadlineFilter === 'past' ? 'Không có bài quá hạn.' : 'Không có deadline sắp tới.'}</div>`
          : `<div class="clean-list">${shownDeadlines.map((d) => {
              const validCode = isValidHcmutCode(d.courseCode) ? d.courseCode : '';
              const subLabel = [d.courseName && d.courseName !== d.title ? d.courseName : '', formatDateShort(d.dueAt)].filter(Boolean).join(' · ');
              const diffHrs = d.dueAt ? (new Date(d.dueAt).getTime() - nowMs) / 3600000 : -1;
              const pillCls = diffHrs < 0 ? 'clean-badge danger' : (diffHrs <= 24 ? 'clean-badge warn' : 'clean-badge');
              return `
                <div class="clean-list-row">
                  <div class="clean-list-main">
                    ${validCode ? `<span class="code-mono">${esc(validCode)}</span>` : ''}
                    <span><strong>${esc(d.title)}</strong>${subLabel ? ` <span class="muted">· ${esc(subLabel)}</span>` : ''}</span>
                  </div>
                  <div class="clean-list-meta">
                    <span class="${pillCls}">${daysLeftLabel(d.dueAt)}</span>
                  </div>
                </div>`;
            }).join('')}</div>`}
      </div>
    `;

    // Today strip opens Timetable directly
    const todayBtn = document.getElementById('btn-today-open-tt');
    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        ui.overviewPanel = ui.overviewPanel === 'timetable' ? '' : 'timetable';
        if (ui.overviewPanel === 'timetable' && weekMeta.fullRange.includes(weekMeta.currentWeek)) {
          ui.selectedWeek = weekMeta.currentWeek;
        }
        renderOverview();
      });
    }

    // KPI Tile expand/collapse toggle
    dom.content.querySelectorAll('.kpi-tile[data-open-panel]').forEach((tile) => {
      tile.addEventListener('click', () => {
        const panel = tile.dataset.openPanel;
        ui.overviewPanel = ui.overviewPanel === panel ? '' : panel;
        renderOverview();
      });
    });

    dom.content.querySelectorAll('.btn-close-overview-panel').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.overviewPanel = '';
        renderOverview();
      });
    });

    // Weekly Timetable navigation listeners
    const weekSelect = document.getElementById('tt-week-select');
    if (weekSelect) {
      weekSelect.addEventListener('change', () => {
        ui.selectedWeek = weekSelect.value === 'all' ? 'all' : Number(weekSelect.value);
        ui.selectedTtId = '';
        renderOverview();
      });
    }
    const prevWeekBtn = document.getElementById('btn-tt-prev-week');
    if (prevWeekBtn) {
      prevWeekBtn.addEventListener('click', () => {
        const idx = weekMeta.fullRange.indexOf(Number(weekMeta.resolvedWeek));
        if (idx > 0) {
          ui.selectedWeek = weekMeta.fullRange[idx - 1];
          ui.selectedTtId = '';
          renderOverview();
        }
      });
    }
    const nextWeekBtn = document.getElementById('btn-tt-next-week');
    if (nextWeekBtn) {
      nextWeekBtn.addEventListener('click', () => {
        const idx = weekMeta.fullRange.indexOf(Number(weekMeta.resolvedWeek));
        if (idx >= 0 && idx < weekMeta.fullRange.length - 1) {
          ui.selectedWeek = weekMeta.fullRange[idx + 1];
          ui.selectedTtId = '';
          renderOverview();
        }
      });
    }
    const todayWeekBtn = document.getElementById('btn-tt-today-week');
    if (todayWeekBtn) {
      todayWeekBtn.addEventListener('click', () => {
        ui.selectedWeek = Number(todayWeekBtn.dataset.week);
        ui.selectedTtId = '';
        renderOverview();
      });
    }
    const toggleAllBtn = document.getElementById('btn-tt-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', () => {
        if (weekMeta.resolvedWeek === 'all') {
          ui.selectedWeek = weekMeta.fullRange.includes(weekMeta.currentWeek)
            ? weekMeta.currentWeek
            : (weekMeta.activeWeeks[0] || 'all');
        } else {
          ui.selectedWeek = 'all';
        }
        ui.selectedTtId = '';
        renderOverview();
      });
    }

    dom.content.querySelectorAll('.btn-tt-view').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.timetableView = btn.dataset.view;
        renderOverview();
      });
    });

    dom.content.querySelectorAll('.gcal-event[data-tt-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedTtId = ui.selectedTtId === btn.dataset.ttId ? '' : btn.dataset.ttId;
        renderOverview();
      });
    });

    const closeTtDetail = document.getElementById('btn-close-tt-detail');
    if (closeTtDetail) {
      closeTtDetail.addEventListener('click', () => {
        ui.selectedTtId = '';
        renderOverview();
      });
    }

    // Exam Calendar navigation & detail listeners
    const examWeekSelect = document.getElementById('exam-week-select');
    if (examWeekSelect) {
      examWeekSelect.addEventListener('change', () => {
        ui.selectedExamWeek = examWeekSelect.value || null;
        ui.selectedExamId = '';
        renderOverview();
      });
    }
    const prevExamWeekBtn = document.getElementById('btn-exam-prev-week');
    if (prevExamWeekBtn) {
      prevExamWeekBtn.addEventListener('click', () => {
        const idx = examMeta.weeks.findIndex((w) => w.key === examMeta.resolvedKey);
        if (idx > 0) {
          ui.selectedExamWeek = examMeta.weeks[idx - 1].key;
          ui.selectedExamId = '';
          renderOverview();
        }
      });
    }
    const nextExamWeekBtn = document.getElementById('btn-exam-next-week');
    if (nextExamWeekBtn) {
      nextExamWeekBtn.addEventListener('click', () => {
        const idx = examMeta.weeks.findIndex((w) => w.key === examMeta.resolvedKey);
        if (idx >= 0 && idx < examMeta.weeks.length - 1) {
          ui.selectedExamWeek = examMeta.weeks[idx + 1].key;
          ui.selectedExamId = '';
          renderOverview();
        }
      });
    }
    dom.content.querySelectorAll('.btn-exam-view').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.examView = btn.dataset.view;
        renderOverview();
      });
    });
    dom.content.querySelectorAll('.gcal-exam-event').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedExamId = ui.selectedExamId === btn.dataset.examId ? '' : btn.dataset.examId;
        renderOverview();
      });
    });
    const closeExamDetail = document.getElementById('btn-close-exam-detail');
    if (closeExamDetail) {
      closeExamDetail.addEventListener('click', () => {
        ui.selectedExamId = '';
        renderOverview();
      });
    }

    dom.content.querySelectorAll('.btn-dl-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.deadlineFilter = btn.dataset.filter;
        renderOverview();
      });
    });

    const btnClearDl = document.getElementById('btn-clear-deadlines');
    if (btnClearDl) {
      btnClearDl.addEventListener('click', async () => {
        const res = await window.mybk.plannerClearDeadlines('past');
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã dọn các bài quá hạn.', 'success');
          renderOverview();
        }
      });
    }

    const btnOpenWatch = document.getElementById('btn-open-stinfo-watch');
    if (btnOpenWatch) {
      btnOpenWatch.addEventListener('click', () => toggleSyncWindow(true));
    }

    const btnImport = document.getElementById('btn-planner-manual-import');
    if (btnImport) {
      btnImport.addEventListener('click', async () => {
        const kind = document.getElementById('planner-manual-kind').value;
        const text = document.getElementById('planner-manual-text').value;
        if (!text.trim()) {
          showToast('Hãy dán dữ liệu trước.', 'warning');
          return;
        }
        const res = await window.mybk.plannerImportManual(kind, text);
        if (res.ok) {
          ui.data = res.data;
          ui.overviewPanel = '';
          showToast('Đã nhập dữ liệu thành công!', 'success');
          render();
        } else {
          showToast(res.error || 'Không thể phân tích dữ liệu.', 'error');
        }
      });
    }
  }

  // --- TAB 2: TÓM TẮT MÔN HỌC (2-CỘT MASTER-DETAIL THEO TÌNH TRẠNG HỌC THẬT) ---
  function resolveCredits(...candidates) {
    for (const c of candidates) {
      if (c !== null && c !== undefined && c !== '' && Number.isFinite(Number(c))) {
        return Number(c);
      }
    }
    return 3;
  }

  function cleanUiCourseName(rawName) {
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
        if (dupIdx > 22) n = n.slice(0, dupIdx).trim();
      }
    }
    return n.replace(/\s*(?:\.{3}|…)\s*$/, '').trim();
  }

  function inferUiCredits(code, name, recCredits, catCredits) {
    if (catCredits != null && Number(catCredits) > 0 && (recCredits == null || recCredits === '' || Number(recCredits) <= 0)) {
      return Number(catCredits);
    }
    if (recCredits != null && recCredits !== '' && Number.isFinite(Number(recCredits))) {
      const num = Number(recCredits);
      if (num > 0) return num;
      if (/^(PE|MI|SA|SK)\d/i.test(code)) return 0;
    }
    if (/^(PE|MI|SA|SK)\d/i.test(code)) return 0;
    if (/(?:\(lab\)|thí\s*nghiệm|thực\s*hành)/i.test(String(name || ''))) return 1;
    if (catCredits != null && Number.isFinite(Number(catCredits))) return Number(catCredits);
    return 3;
  }

  function buildMergedCourseList() {
    const { state, curriculum } = ui.data;
    const coursesMap = state.courses || {};
    const lmsCourses = Array.isArray(state.lmsCourses) ? state.lmsCourses : [];
    const timetable = Array.isArray(state.timetable) ? state.timetable : [];
    const catalogList = Array.isArray(curriculum.courses) ? curriculum.courses : [];
    const catalogByCode = new Map(catalogList.map((c) => [c.code, c]));

    const merged = new Map();

    // 1. Add all real courses from transcript/state.courses (including non-curriculum & 0-credit courses)
    for (const [code, rec] of Object.entries(coursesMap)) {
      if (!rec || typeof rec !== 'object') continue;
      const cat = catalogByCode.get(code);
      const cleanName = cleanUiCourseName(rec.name || '');
      const displayName = (cat && cat.name && (!cleanName || cleanName === code || /_[A-Z0-9]{2,}/.test(cleanName)))
        ? cat.name
        : (cleanName || (cat && cat.name) || code);
      const semTag = rec.semesterTaken || rec.semester || (cat && cat.semester) || 'Ngoài khung';
      merged.set(code, {
        code,
        name: displayName,
        credits: inferUiCredits(code, displayName, rec.credits, cat && cat.credits),
        semester: semTag,
        status: rec.status || 'not_started',
        grade10: rec.grade10 ?? null,
        letter: rec.letter || '',
        prerequisites: (cat && cat.prerequisites) || [],
        inCatalog: Boolean(cat),
        lms: null,
      });
    }

    // 2. Merge active BK-LMS courses
    for (const lc of lmsCourses) {
      const code = String(lc.courseCode || lc.code || '').toUpperCase();
      if (!isValidHcmutCode(code)) continue;
      const cat = catalogByCode.get(code);
      const prev = merged.get(code);
      const cleanLmsName = cleanUiCourseName(lc.name || '');
      const prevRealName = prev && prev.name && prev.name !== code ? cleanUiCourseName(prev.name) : '';
      const displayName = (cat && cat.name) || (prevRealName && !/_[A-Z0-9]{2,}/.test(prevRealName) ? prevRealName : '') || cleanLmsName || prevRealName || code;
      const prevRealSem = prev && prev.semester && prev.semester !== 'Ngoài khung' ? prev.semester : '';
      merged.set(code, {
        code,
        name: displayName,
        credits: inferUiCredits(code, displayName, prev && prev.credits, cat && cat.credits),
        semester: lc.semester || prevRealSem || (cat && cat.semester) || 'Kỳ này',
        status: (prev && prev.status === 'completed') ? 'completed' : 'in_progress',
        grade10: prev ? prev.grade10 : null,
        letter: prev ? prev.letter : '',
        prerequisites: (cat && cat.prerequisites) || [],
        inCatalog: Boolean(cat),
        lms: { ...lc, name: cleanLmsName || lc.name },
      });
    }

    // 3. Merge active Timetable courses
    for (const tt of timetable) {
      const code = String(tt.courseCode || tt.code || '').toUpperCase();
      if (!isValidHcmutCode(code)) continue;
      const cat = catalogByCode.get(code);
      const prev = merged.get(code);
      if (!prev) {
        const displayName = (cat && cat.name) || cleanUiCourseName(tt.courseName || tt.name || '') || code;
        merged.set(code, {
          code,
          name: displayName,
          credits: inferUiCredits(code, displayName, null, cat && cat.credits),
          semester: tt.semester || (cat && cat.semester) || 'Kỳ này',
          status: 'in_progress',
          grade10: null,
          letter: '',
          prerequisites: (cat && cat.prerequisites) || [],
          inCatalog: Boolean(cat),
          lms: null,
        });
      }
    }

    // 4. Add remaining catalog courses for 'catalog' filter
    for (const cat of catalogList) {
      if (!merged.has(cat.code)) {
        merged.set(cat.code, {
          code: cat.code,
          name: cat.name,
          credits: resolveCredits(cat.credits, 3),
          semester: cat.semester,
          status: 'not_started',
          grade10: null,
          letter: '',
          prerequisites: cat.prerequisites || [],
          inCatalog: true,
          lms: null,
        });
      }
    }

    return Array.from(merged.values());
  }

  function renderCourses() {
    const { state } = ui.data;
    const summaries = state.summaries || {};
    const allDeadlines = Array.isArray(state.deadlines) ? state.deadlines : [];
    const rawAllCourses = buildMergedCourseList();

    // Detect if student has already passed at least 1 PE1 (Học phần 1) or PE2 (Học phần 2) course
    const isPe1 = (c) => /^PE1\d{3}$/i.test(c.code) || (/^PE\d{4}$/i.test(c.code) && /học\s*phần\s*1/i.test(c.name || ''));
    const isPe2 = (c) => /^PE2\d{3}$/i.test(c.code) || (/^PE\d{4}$/i.test(c.code) && /học\s*phần\s*2/i.test(c.name || ''));
    const hasPassedPe1 = rawAllCourses.some((c) => isPe1(c) && c.status === 'completed');
    const hasPassedPe2 = rawAllCourses.some((c) => isPe2(c) && c.status === 'completed');

    let hiddenPeCount = 0;
    const allCourses = rawAllCourses.filter((c) => {
      const redundantPe =
        c.status !== 'completed' &&
        ((hasPassedPe1 && isPe1(c)) || (hasPassedPe2 && isPe2(c)));
      if (redundantPe && !ui.showHiddenPe) {
        hiddenPeCount += 1;
        return false;
      }
      return true;
    });

    const inProgList = allCourses.filter((c) => c.status === 'in_progress');
    const compList = allCourses.filter((c) => c.status === 'completed' || c.status === 'failed');
    const mineList = allCourses.filter((c) => c.status !== 'not_started');

    // Auto fallback to catalog only on first load if student has 0 synced courses yet
    if (!ui.courseFilterUserSet && ui.courseFilter === 'mine' && mineList.length === 0) {
      ui.courseFilter = 'catalog';
    }

    const statusBadge = (c) => {
      if (c.status === 'in_progress') return '<span class="course-st-badge st-active">Đang học</span>';
      if (c.status === 'completed') return '<span class="course-st-badge st-done">Đã qua</span>';
      if (c.status === 'failed') return '<span class="course-st-badge st-fail">Học lại</span>';
      return '<span class="course-st-badge st-none">Chưa học</span>';
    };

    dom.content.innerHTML = `
      <div class="planner-filter-bar">
        <div class="semester-pills">
          <button type="button" class="semester-pill${ui.courseFilter === 'in_progress' ? ' active' : ''}" data-cfilter="in_progress">🔥 Đang học (${inProgList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'completed' ? ' active' : ''}" data-cfilter="completed">✅ Đã học (${compList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'mine' ? ' active' : ''}" data-cfilter="mine">📚 Của tôi (${mineList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'catalog' ? ' active' : ''}" data-cfilter="catalog">📖 Toàn bộ CTĐT (${allCourses.length})</button>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          ${(hiddenPeCount > 0 || ui.showHiddenPe) ? `<button type="button" id="btn-toggle-hidden-pe" class="clean-link-btn">${ui.showHiddenPe ? 'Ẩn môn TDTT đã đủ' : `Hiện ${hiddenPeCount} môn TDTT đã ẩn`}</button>` : ''}
          <input type="search" id="planner-course-search" class="subject-search-input" value="${esc(ui.courseSearch)}" placeholder="Tìm mã hoặc tên môn..." />
        </div>
      </div>

      <div class="course-master-detail">
        <div class="course-master-list" id="planner-course-master-list"></div>
        <div class="course-detail-pane" id="planner-course-detail-pane"></div>
      </div>
    `;

    const btnTogglePe = document.getElementById('btn-toggle-hidden-pe');
    if (btnTogglePe) {
      btnTogglePe.addEventListener('click', () => {
        ui.showHiddenPe = !ui.showHiddenPe;
        renderCourses();
      });
    }

    const renderMasterAndDetail = () => {
      const listEl = document.getElementById('planner-course-master-list');
      const detailEl = document.getElementById('planner-course-detail-pane');
      if (!listEl || !detailEl) return;

      const q = ui.courseSearch.trim().toLowerCase();
      const baseList =
        ui.courseFilter === 'in_progress'
          ? inProgList
          : ui.courseFilter === 'completed'
            ? compList
            : ui.courseFilter === 'mine'
              ? mineList
              : allCourses;

      const filtered = baseList.filter((c) => {
        if (!q) return true;
        return `${c.code} ${c.name} ${c.semester}`.toLowerCase().includes(q);
      });

      const activeCourse = filtered.find((c) => c.code === ui.selectedCourseCode) || filtered[0] || null;
      if (activeCourse) ui.selectedCourseCode = activeCourse.code;

      listEl.innerHTML = filtered.length === 0
        ? '<div class="muted" style="padding:16px;">Chưa có môn nào trong mục này. Hãy bấm <strong>⚡ Đồng bộ nhanh</strong> hoặc chuyển sang tab <em>Toàn bộ CTĐT</em>.</div>'
        : filtered.map((c) => `
            <button type="button" class="course-list-item${activeCourse && activeCourse.code === c.code ? ' active' : ''}" data-code="${esc(c.code)}">
              <div class="course-list-item-top">
                <span class="course-code-badge">${esc(c.code)}</span>
                ${statusBadge(c)}
              </div>
              <div class="course-list-item-name">${esc(c.name)}</div>
              <div class="muted" style="font-size:11px;">${c.credits} TC · ${esc(c.semester)}${summaries[c.code] ? ' · ✨ Đã có tóm tắt AI' : ''}</div>
            </button>`).join('');

      const activeSum = activeCourse ? summaries[activeCourse.code] : null;
      const activeDeadlines = activeCourse
        ? allDeadlines.filter((d) => d.courseCode === activeCourse.code && !d.completed).slice(0, 5)
        : [];

      detailEl.innerHTML = activeCourse ? `
        <div class="course-detail-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              <span class="course-code-badge">${esc(activeCourse.code)}</span>
              ${statusBadge(activeCourse)}
              ${!activeCourse.inCatalog ? '<span class="planner-pill">Môn ngoài khung CTĐT</span>' : ''}
            </div>
            <h2 style="margin:0;font-size:18px;">${esc(activeCourse.name)}</h2>
            <div class="muted" style="margin-top:4px;">${activeCourse.credits} tín chỉ · ${esc(activeCourse.semester)}${activeCourse.prerequisites.length ? ` · Điều kiện: ${activeCourse.prerequisites.map((p) => `${p.code} (${p.type})`).join(', ')}` : ''}</div>
          </div>
          <div class="planner-btn-row">
            <select class="split-select" id="detail-course-status" data-code="${esc(activeCourse.code)}">
              <option value="not_started" ${activeCourse.status === 'not_started' ? 'selected' : ''}>Chưa học</option>
              <option value="in_progress" ${activeCourse.status === 'in_progress' ? 'selected' : ''}>Đang học</option>
              <option value="completed" ${activeCourse.status === 'completed' ? 'selected' : ''}>Đã qua</option>
              <option value="failed" ${activeCourse.status === 'failed' ? 'selected' : ''}>Chưa đạt / Học lại</option>
            </select>
            <button type="button" class="primary-btn small-btn" id="btn-detail-sum-course" data-code="${esc(activeCourse.code)}">✨ ${activeSum ? 'Cập nhật tóm tắt AI' : 'Tóm tắt môn bằng AI'}</button>
          </div>
        </div>

        ${activeDeadlines.length > 0 ? `
          <div class="course-detail-section">
            <h4>⏰ Deadline sắp tới trên BK-LMS</h4>
            <div class="planner-list">
              ${activeDeadlines.map((d) => `
                <div class="planner-list-row">
                  <span>${esc(d.title)}</span>
                  <span class="planner-pill">${formatDateShort(d.dueAt)} · ${daysLeftLabel(d.dueAt)}</span>
                </div>`).join('')}
            </div>
          </div>` : ''}

        ${activeCourse.lms && Array.isArray(activeCourse.lms.sections) && activeCourse.lms.sections.length > 0 ? `
          <div class="course-detail-section">
            <h4>📂 Nội dung thực tế từ BK-LMS (${activeCourse.lms.sections.length} tuần/chương)</h4>
            <div class="summary-tags">
              ${activeCourse.lms.sections.slice(0, 10).map((sec) => `<span>${esc(sec.title)}</span>`).join('')}
            </div>
          </div>` : ''}

        <div class="course-detail-section">
          <h4>✨ Tóm tắt cốt lõi & Mẹo học tập (AI)</h4>
          ${activeSum ? `
            <div class="course-summary-rich">
              ${activeSum.difficulty ? `<div class="muted" style="margin-bottom:6px;">Độ khó: <strong>${esc(activeSum.difficulty)}</strong></div>` : ''}
              <p class="course-summary-overview">${esc(activeSum.overview || '')}</p>
              ${Array.isArray(activeSum.keyTopics) && activeSum.keyTopics.length ? `
                <div style="margin-top:10px;">
                  <div class="muted" style="margin-bottom:6px;">Chủ đề trọng tâm:</div>
                  <div class="summary-tags">${activeSum.keyTopics.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
                </div>` : ''}
              ${Array.isArray(activeSum.studyTips) && activeSum.studyTips.length ? `
                <div style="margin-top:12px;">
                  <div class="muted" style="margin-bottom:6px;">💡 Mẹo học & ôn thi:</div>
                  <ul class="planner-insights-list">${activeSum.studyTips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>
                </div>` : ''}
            </div>` : '<p class="muted">Chưa có tóm tắt AI cho môn này. Bấm nút <strong>✨ Tóm tắt môn bằng AI</strong> ở góc trên để tạo tóm tắt theo nội dung BK-LMS và đề cương môn học.</p>'}
        </div>
      ` : '<p class="muted">Chọn một môn học ở cột bên trái để xem chi tiết.</p>';

      listEl.querySelectorAll('.course-list-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.selectedCourseCode = btn.dataset.code;
          renderMasterAndDetail();
        });
      });

      const statusSel = document.getElementById('detail-course-status');
      if (statusSel) {
        statusSel.addEventListener('change', async () => {
          const res = await window.mybk.plannerUpdateCourse(statusSel.dataset.code, { status: statusSel.value });
          if (res && res.ok) {
            ui.data = res.data;
            showToast(`Đã cập nhật trạng thái ${statusSel.dataset.code}`, 'success');
            renderCourses();
          } else {
            showToast((res && res.error) || 'Không thể cập nhật môn học.', 'error');
          }
        });
      }

      const sumBtn = document.getElementById('btn-detail-sum-course');
      if (sumBtn) {
        sumBtn.addEventListener('click', async () => {
          const origLabel = sumBtn.textContent;
          sumBtn.disabled = true;
          sumBtn.textContent = '✨ Đang tóm tắt...';
          const res = await window.mybk.plannerSummarizeCourse(sumBtn.dataset.code, []);
          if (res && res.ok) {
            ui.data = res.data;
            showToast(`Đã lưu tóm tắt AI cho ${sumBtn.dataset.code}!`, 'success');
            renderCourses();
          } else {
            sumBtn.disabled = false;
            sumBtn.textContent = origLabel;
            showToast((res && res.error) || 'Không thể tóm tắt môn học.', 'error');
          }
        });
      }
    };

    renderMasterAndDetail();

    dom.content.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.courseFilterUserSet = true;
        ui.courseFilter = btn.dataset.cfilter;
        renderCourses();
      });
    });

    const searchEl = document.getElementById('planner-course-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        ui.courseSearch = searchEl.value;
        renderMasterAndDetail();
      });
    }
  }

  // --- TAB 3: LỘ TRÌNH 132 TC (🗺️ MINDMAP TIÊN QUYẾT TQ/SHT/KN & 📋 BẢNG KÉO-THẢ SONG SONG CTĐT) ---
  function renderCreditAuditPanel(mapModel) {
    if (!ui.showCreditAudit) return '';
    const doneList = Array.isArray(mapModel.countedCompletedCourses) ? mapModel.countedCompletedCourses : [];
    const progList = Array.isArray(mapModel.countedInProgressCourses) ? mapModel.countedInProgressCourses : [];
    const rawTc = Number(mapModel.rawCompletedCredits) || 0;
    const autoTc = Number(mapModel.autoCompletedCredits) || 0;
    const ov = mapModel.creditOverrides || { targetCredits: 132, completedAdjustment: 0, manualCompletedCredits: null };
    const isManualMode = ov.manualCompletedCredits !== null && ov.manualCompletedCredits !== undefined;
    const modeVal = isManualMode ? ov.manualCompletedCredits : (ov.completedAdjustment || 0);
    const hasCustomOverride =
      ov.targetCredits !== 132 || ov.completedAdjustment !== 0 || isManualMode;
    const capNote = isManualMode
      ? ` (đang dùng số TC thủ công · tự động từ môn đạt: ${autoTc} TC)`
      : ov.completedAdjustment !== 0
        ? ` (tự động: ${autoTc} TC ${ov.completedAdjustment > 0 ? `+ ${ov.completedAdjustment}` : `- ${Math.abs(ov.completedAdjustment)}`} TC bù)`
        : rawTc > autoTc
          ? ` (tổng tất cả môn đạt: ${rawTc} TC · giới hạn tự chọn CTĐT: ${autoTc} TC)`
          : '';

    // List uncompleted / not-in-progress credit-bearing courses for quick-add
    const missingCandidates = Object.values(mapModel.nodesByCode || {})
      .filter((n) => n.nodeState !== 'completed' && n.nodeState !== 'in_progress')
      .sort((a, b) => a.code.localeCompare(b.code));

    return `
      <section class="roadmap-credit-audit-panel" id="roadmap-credit-audit-panel" aria-label="Kiểm tra & điều chỉnh tín chỉ">
        <div class="rm-audit-head">
          <div>
            <h4>🔍 Chi tiết &amp; Điều chỉnh tín chỉ (${mapModel.totalCompletedCredits} / ${mapModel.totalRequiredCredits} TC)${esc(capNote)}</h4>
            <p class="muted" style="font-size:12px;margin:2px 0 0;">Chỉnh trực tiếp số TC từng môn, trạng thái môn, hoặc đặt tổng TC tích lũy / mục tiêu tốt nghiệp theo thực tế của bạn. (Môn 0 TC / PE / MI / SA / SK tự loại trừ.)</p>
          </div>
          <button type="button" class="ghost-btn small-btn" id="btn-close-credit-audit">✕ Đóng</button>
        </div>

        <div class="rm-credit-override-bar" id="rm-credit-override-bar">
          <label class="rm-ov-field">
            <span>Mục tiêu tốt nghiệp (TC)</span>
            <input type="number" id="rm-override-target-tc" class="planner-text-input rm-ov-num" min="60" max="240" step="1" value="${ov.targetCredits}" />
          </label>
          <label class="rm-ov-field rm-ov-mode-field">
            <span>Cách tính TC tích lũy</span>
            <select id="rm-override-mode" class="split-select">
              <option value="adj" ${!isManualMode ? 'selected' : ''}>Tự động (${autoTc} TC) + Bù chênh lệch (±)</option>
              <option value="manual" ${isManualMode ? 'selected' : ''}>Nhập trực tiếp tổng TC tích lũy</option>
            </select>
          </label>
          <label class="rm-ov-field">
            <span id="rm-override-val-label">${isManualMode ? 'Tổng TC tích lũy' : 'Bù chênh lệch (± TC)'}</span>
            <input type="number" id="rm-override-val" class="planner-text-input rm-ov-num" min="${isManualMode ? 0 : -100}" max="${isManualMode ? 240 : 100}" step="1" value="${modeVal}" />
          </label>
          <div class="rm-ov-actions">
            <button type="button" id="btn-rm-save-credit-override" class="primary-btn small-btn">💾 Lưu TC</button>
            ${hasCustomOverride ? '<button type="button" id="btn-rm-reset-credit-override" class="ghost-btn small-btn" title="Khôi phục tính tự động 132 TC">↺ Tự động</button>' : ''}
          </div>
        </div>

        ${missingCandidates.length > 0 ? `
          <div class="rm-audit-add-row">
            <span class="rm-audit-add-label">➕ Đánh dấu môn bị thiếu:</span>
            <select id="rm-audit-add-course" class="split-select rm-audit-add-sel" aria-label="Chọn môn cần đánh dấu">
              <option value="">— Chọn mã môn trong chương trình —</option>
              ${missingCandidates.map((c) => `<option value="${esc(c.code)}">${esc(c.code)} — ${esc(c.name)} (${c.credits} TC)</option>`).join('')}
            </select>
            <select id="rm-audit-add-status" class="split-select" aria-label="Trạng thái môn thêm">
              <option value="completed" selected>✓ Đã đạt</option>
              <option value="in_progress">⚡ Đang học</option>
            </select>
            <button type="button" id="btn-rm-audit-add" class="secondary-btn small-btn">Cập nhật</button>
          </div>` : ''}

        <div class="rm-audit-cols">
          <div class="rm-audit-col">
            <div class="rm-audit-col-head">
              <strong>✓ Đã hoàn thành (${doneList.length} môn · ${rawTc} TC)</strong>
            </div>
            ${doneList.length === 0
              ? '<div class="muted" style="font-size:12px;padding:8px 0;">Chưa có môn nào ở trạng thái Đã đạt.</div>'
              : `<div class="rm-audit-list">
                  ${doneList.map((c) => `
                    <div class="rm-audit-row">
                      <div class="rm-audit-info">
                        <span class="code-mono">${esc(c.code)}</span>
                        <span class="rm-audit-name">${esc(c.name)}</span>
                      </div>
                      <div class="rm-audit-row-controls">
                        <label class="rm-audit-tc-edit" title="Chỉnh số tín chỉ của môn ${esc(c.code)}">
                          <input type="number" class="rm-audit-tc-input" data-audit-tc-code="${esc(c.code)}" min="0" max="15" step="1" value="${c.credits}" aria-label="Số tín chỉ ${esc(c.code)}" />
                          <span>TC</span>
                        </label>
                        <select class="split-select rm-audit-status-sel" data-audit-code="${esc(c.code)}" aria-label="Đổi trạng thái ${esc(c.code)}">
                          <option value="completed" selected>✓ Đã đạt</option>
                          <option value="in_progress">⚡ Đang học</option>
                          <option value="not_started">⏳ Chưa học</option>
                          <option value="failed">↻ Học lại</option>
                        </select>
                      </div>
                    </div>`).join('')}
                </div>`}
          </div>

          <div class="rm-audit-col">
            <div class="rm-audit-col-head">
              <strong>⚡ Đang học kỳ này (${progList.length} môn · ${mapModel.totalInProgressCredits} TC)</strong>
            </div>
            ${progList.length === 0
              ? '<div class="muted" style="font-size:12px;padding:8px 0;">Chưa ghi nhận môn đang học (hãy đồng bộ BK-LMS hoặc TKB, hoặc tự cập nhật trạng thái).</div>'
              : `<div class="rm-audit-list">
                  ${progList.map((c) => `
                    <div class="rm-audit-row">
                      <div class="rm-audit-info">
                        <span class="code-mono">${esc(c.code)}</span>
                        <span class="rm-audit-name">${esc(c.name)}</span>
                      </div>
                      <div class="rm-audit-row-controls">
                        <label class="rm-audit-tc-edit" title="Chỉnh số tín chỉ của môn ${esc(c.code)}">
                          <input type="number" class="rm-audit-tc-input" data-audit-tc-code="${esc(c.code)}" min="0" max="15" step="1" value="${c.credits}" aria-label="Số tín chỉ ${esc(c.code)}" />
                          <span>TC</span>
                        </label>
                        <select class="split-select rm-audit-status-sel" data-audit-code="${esc(c.code)}" aria-label="Đổi trạng thái ${esc(c.code)}">
                          <option value="completed">✓ Đã đạt</option>
                          <option value="in_progress" selected>⚡ Đang học</option>
                          <option value="not_started">⏳ Chưa học</option>
                          <option value="failed">↻ Học lại</option>
                        </select>
                      </div>
                    </div>`).join('')}
                </div>`}
          </div>
        </div>
      </section>
    `;
  }

  function renderRoadmap() {
    const { state, curriculum, personalizedPlan } = ui.data;
    const mapModel = window.buildRoadmapMindmapModel({
      curriculum,
      state,
      courseMaterials: ui.courseHub.courses,
      personalizedPlan,
    });

    const stickyHeaderHtml = `
      <div class="roadmap-sticky-header" id="roadmap-sticky-header">
        <button type="button" class="roadmap-sticky-progress rm-credit-audit-trigger${ui.showCreditAudit ? ' active' : ''}" id="btn-roadmap-credit-audit" title="Bấm để kiểm tra & chỉnh sửa trực tiếp số tín chỉ">
          <div class="roadmap-sticky-tc-row">
            <strong>🎓 ${mapModel.totalCompletedCredits} / ${mapModel.totalRequiredCredits} TC</strong>
            <span class="roadmap-sticky-pct">${mapModel.overallPercent}% hoàn thành${mapModel.totalInProgressCredits > 0 ? ` · Đang học ${mapModel.totalInProgressCredits} TC` : ''}</span>
            <span class="rm-audit-hint-pill">🔍 Kiểm tra &amp; Chỉnh TC</span>
          </div>
          <div class="stat-bar roadmap-sticky-bar">
            <span style="width:${mapModel.overallPercent}%"></span>
          </div>
        </button>

        <div class="roadmap-sticky-controls">
          <div class="segmented-pill-group" role="tablist" aria-label="Chế độ xem lộ trình">
            <button type="button" class="seg-btn ${ui.roadmapView === 'map' ? 'active' : ''}" id="btn-roadmap-view-map" data-rm-view="map">🗺️ Mindmap</button>
            <button type="button" class="seg-btn ${ui.roadmapView === 'board' ? 'active' : ''}" id="btn-roadmap-view-board" data-rm-view="board">📋 Bảng kéo-thả</button>
          </div>
          ${ui.roadmapView === 'map' ? `
            <button type="button" class="secondary-btn small-btn" id="btn-roadmap-jump-current" title="Tập trung vào các môn đang học hoặc sắp mở khóa">🎯 Môn hiện tại</button>
            <select id="roadmap-status-filter" class="split-select" aria-label="Lọc trạng thái môn học">
              <option value="all" ${ui.roadmapStatusFilter === 'all' ? 'selected' : ''}>Tất cả trạng thái</option>
              <option value="completed" ${ui.roadmapStatusFilter === 'completed' ? 'selected' : ''}>✓ Đã đạt</option>
              <option value="in_progress" ${ui.roadmapStatusFilter === 'in_progress' ? 'selected' : ''}>⚡ Đang học</option>
              <option value="unlocked" ${ui.roadmapStatusFilter === 'unlocked' ? 'selected' : ''}>🔓 Đã mở khóa</option>
              <option value="locked" ${ui.roadmapStatusFilter === 'locked' ? 'selected' : ''}>🔒 Chưa mở khóa</option>
              <option value="failed" ${ui.roadmapStatusFilter === 'failed' ? 'selected' : ''}>↻ Cần học lại</option>
            </select>
          ` : ''}
        </div>
      </div>
      ${renderCreditAuditPanel(mapModel)}
    `;

    if (ui.roadmapView === 'map') {
      renderRoadmapPathView(stickyHeaderHtml, mapModel);
    } else {
      renderRoadmapBoardView(stickyHeaderHtml, mapModel);
    }
  }

  function bindRoadmapStickyHeaderEvents(mapModel, { onFocusActive = null } = {}) {
    const btnAudit = document.getElementById('btn-roadmap-credit-audit');
    if (btnAudit) {
      btnAudit.addEventListener('click', () => {
        ui.showCreditAudit = !ui.showCreditAudit;
        renderRoadmap();
      });
    }
    const btnCloseAudit = document.getElementById('btn-close-credit-audit');
    if (btnCloseAudit) {
      btnCloseAudit.addEventListener('click', () => {
        ui.showCreditAudit = false;
        renderRoadmap();
      });
    }

    // Credit Override Controls (targetCredits, completedAdjustment, manualCompletedCredits)
    const ovMode = document.getElementById('rm-override-mode');
    const ovVal = document.getElementById('rm-override-val');
    const ovValLabel = document.getElementById('rm-override-val-label');
    if (ovMode && ovVal) {
      ovMode.addEventListener('change', () => {
        const isManual = ovMode.value === 'manual';
        if (ovValLabel) ovValLabel.textContent = isManual ? 'Tổng TC tích lũy' : 'Bù chênh lệch (± TC)';
        ovVal.min = isManual ? '0' : '-100';
        ovVal.max = isManual ? '240' : '100';
        ovVal.value = isManual ? String(mapModel.totalCompletedCredits || 0) : '0';
      });
    }
    const btnSaveOv = document.getElementById('btn-rm-save-credit-override');
    if (btnSaveOv && typeof window.mybk.plannerUpdateCreditOverrides === 'function') {
      btnSaveOv.addEventListener('click', async () => {
        const targetEl = document.getElementById('rm-override-target-tc');
        const targetCredits = targetEl ? Number(targetEl.value) : 132;
        const isManual = ovMode && ovMode.value === 'manual';
        const val = ovVal ? Number(ovVal.value) : 0;
        const patch = isManual
          ? { targetCredits, manualCompletedCredits: val, completedAdjustment: 0 }
          : { targetCredits, manualCompletedCredits: null, completedAdjustment: val };
        const res = await window.mybk.plannerUpdateCreditOverrides(patch);
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã lưu điều chỉnh tín chỉ!', 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể lưu điều chỉnh tín chỉ.', 'error');
        }
      });
    }
    const btnResetOv = document.getElementById('btn-rm-reset-credit-override');
    if (btnResetOv && typeof window.mybk.plannerUpdateCreditOverrides === 'function') {
      btnResetOv.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateCreditOverrides({ reset: true });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã khôi phục tính tín chỉ tự động (132 TC).', 'info');
          renderRoadmap();
        }
      });
    }

    // Quick-add missing course directly inside Audit Panel
    const btnAuditAdd = document.getElementById('btn-rm-audit-add');
    if (btnAuditAdd) {
      btnAuditAdd.addEventListener('click', async () => {
        const codeSel = document.getElementById('rm-audit-add-course');
        const stSel = document.getElementById('rm-audit-add-status');
        const code = codeSel ? codeSel.value : '';
        const status = stSel ? stSel.value : 'completed';
        if (!code) {
          showToast('Vui lòng chọn một môn học trước.', 'warning');
          return;
        }
        const res = await window.mybk.plannerUpdateCourse(code, { status });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã đánh dấu ${code} → ${status === 'completed' ? 'Đã đạt' : 'Đang học'}`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể cập nhật môn học.', 'error');
        }
      });
    }

    // Per-course TC editor inside Audit Panel
    dom.content.querySelectorAll('.rm-audit-tc-input[data-audit-tc-code]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const code = inp.dataset.auditTcCode;
        const nextCredits = Math.max(0, Math.min(15, Math.round(Number(inp.value) || 0)));
        inp.value = String(nextCredits);
        const res = await window.mybk.plannerUpdateCourse(code, { credits: nextCredits });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật ${code} = ${nextCredits} TC`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể cập nhật số tín chỉ.', 'error');
        }
      });
    });

    dom.content.querySelectorAll('.rm-audit-status-sel[data-audit-code]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const code = sel.dataset.auditCode;
        const nextStatus = sel.value;
        const res = await window.mybk.plannerUpdateCourse(code, { status: nextStatus });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật ${code} → ${sel.options[sel.selectedIndex].textContent}`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể cập nhật môn học.', 'error');
        }
      });
    });

    dom.content.querySelectorAll('[data-rm-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextView = btn.dataset.rmView === 'board' ? 'board' : 'map';
        if (ui.roadmapView !== nextView) {
          ui.tabDirection = nextView === 'board' ? 'right' : 'left';
          ui.roadmapView = nextView;
          renderRoadmap();
        }
      });
    });

    const btnJump = document.getElementById('btn-roadmap-jump-current');
    if (btnJump && mapModel) {
      btnJump.addEventListener('click', () => {
        if (typeof onFocusActive === 'function') {
          onFocusActive();
        }
      });
    }

    const filterSel = document.getElementById('roadmap-status-filter');
    if (filterSel) {
      filterSel.addEventListener('change', () => {
        ui.roadmapStatusFilter = filterSel.value || 'all';
        renderRoadmap();
      });
    }
  }

  function renderRoadmapDetailDrawer(mapModel) {
    const code = ui.selectedRoadmapCourse;
    const node = code && mapModel.nodesByCode ? mapModel.nodesByCode[code] : null;
    if (!node) return '';

    const stateLabels = {
      completed: { text: '✓ Đã hoàn thành', cls: 'badge-completed' },
      in_progress: { text: '⚡ Đang học kỳ này', cls: 'badge-in-progress' },
      unlocked: { text: '🔓 Đã mở khóa — Sẵn sàng học', cls: 'badge-unlocked' },
      locked: { text: '🔒 Chưa mở khóa (thiếu TQ)', cls: 'badge-locked' },
      failed: { text: '↻ Cần học lại', cls: 'badge-failed' },
    };
    const stMeta = stateLabels[node.nodeState] || stateLabels.unlocked;
    const lmsData = ui.courseHub.courses && ui.courseHub.courses[node.code];
    const chapters = lmsData && Array.isArray(lmsData.chapters) ? lmsData.chapters : [];
    const plannedSemesters = Array.isArray(mapModel.plannedSemesters) ? mapModel.plannedSemesters : [];

    const prereqList = (mapModel.graph.prereqsByCode[node.code] || []);
    const renderDepChip = (depCode, depType) => {
      const target = mapModel.nodesByCode[depCode];
      const done = target && target.nodeState === 'completed';
      const active = target && target.nodeState === 'in_progress';
      const mark = done ? '✓' : (active ? '⚡' : '🔒');
      return `
        <button type="button" class="rm-dep-chip ${done ? 'done' : ''}" data-jump-course="${esc(depCode)}" title="${target ? esc(target.name) : esc(depCode)}">
          <span class="dep-type type-${depType.toLowerCase()}">${esc(depType)}</span>
          <strong>${mark} ${esc(depCode)}</strong>
        </button>`;
    };

    return `
      <aside class="roadmap-detail-drawer" id="roadmap-detail-drawer" aria-label="Chi tiết môn học ${esc(node.code)}">
        <div class="rm-drawer-head">
          <div>
            <div class="rm-drawer-badges">
              <span class="rm-node-badge ${stMeta.cls}">${stMeta.text}</span>
              <span class="planner-pill">${node.credits} tín chỉ</span>
              <span class="planner-pill">${node.semester === 'ELECTIVE' ? `Tự chọn ${esc(node.electiveGroup || 'FREE')}` : esc(node.semester)}</span>
              ${node.nodeState !== 'completed' && node.plannedSemester ? `<span class="rm-sub-badge badge-plan-sem">${node.isPlannedSummer ? '☀️' : '📌'} ${esc(node.plannedSemester)}</span>` : ''}
            </div>
            <h3>${esc(node.code)} — ${esc(node.name)}</h3>
            ${node.nameEn ? `<p class="muted" style="font-size:12px;margin:2px 0 0;">${esc(node.nameEn)}</p>` : ''}
          </div>
          <button type="button" class="icon-btn" id="btn-close-rm-drawer" title="Đóng chi tiết môn">✕</button>
        </div>

        <div class="rm-drawer-section">
          <div class="rm-drawer-label">Cập nhật nhanh trạng thái &amp; số tín chỉ</div>
          <div class="rm-status-btn-grid">
            <button type="button" class="rm-status-btn ${node.rawStatus === 'not_started' ? 'active' : ''}" data-set-course-status="not_started">⏳ Chưa học</button>
            <button type="button" class="rm-status-btn ${node.rawStatus === 'in_progress' ? 'active' : ''}" data-set-course-status="in_progress">⚡ Đang học</button>
            <button type="button" class="rm-status-btn ${node.rawStatus === 'completed' ? 'active' : ''}" data-set-course-status="completed">✓ Đã đạt</button>
            <button type="button" class="rm-status-btn ${node.rawStatus === 'failed' ? 'active' : ''}" data-set-course-status="failed">↻ Học lại</button>
          </div>
          <div class="rm-drawer-tc-row">
            <label for="rm-drawer-credits-input">Số tín chỉ môn này:</label>
            <input type="number" id="rm-drawer-credits-input" class="planner-text-input rm-ov-num" min="0" max="15" step="1" value="${node.credits}" />
            <button type="button" id="btn-rm-drawer-save-credits" class="secondary-btn small-btn">Lưu TC</button>
          </div>
        </div>

        ${node.nodeState !== 'completed' ? `
          <div class="rm-drawer-section">
            <div class="rm-drawer-label">📅 Xếp vào học kỳ dự kiến (đồng bộ Bảng kéo-thả)</div>
            <select id="rm-drawer-plan-sem" class="split-select" style="width:100%;" aria-label="Chọn học kỳ dự kiến cho ${esc(node.code)}">
              <option value="__UNSCHEDULE__" ${!node.plannedSemester ? 'selected' : ''}>📦 Về Kho môn (chưa xếp vào kỳ)</option>
              ${plannedSemesters.map((s) => `<option value="${esc(s.id)}" ${node.plannedSemester === s.id ? 'selected' : ''}>${s.isSummer ? '☀️' : '📌'} ${esc(s.id)}${s.isSummer ? ' (Kỳ hè)' : ''} · hiện ${s.totalCredits} TC</option>`).join('')}
            </select>
          </div>` : ''}

        <div class="rm-drawer-section">
          <div class="rm-drawer-label">Chuỗi môn Tiên quyết (TQ), Song hành (SHT) &amp; Khuyến nghị (KN)</div>
          ${prereqList.length === 0
            ? '<p class="muted" style="font-size:12px;margin:0;">Môn này không yêu cầu học phần tiên quyết — mở khóa ngay từ đầu.</p>'
            : `<div class="rm-dep-chips-wrap">${prereqList.map((p) => renderDepChip(p.code, p.type)).join('')}</div>`}
          ${node.dependents && node.dependents.length > 0 ? `
            <div class="rm-drawer-sublabel">Mở khóa / Liên kết tới môn phía sau (${node.dependents.length})</div>
            <div class="rm-dep-chips-wrap">
              ${node.dependents.map((d) => renderDepChip(d.code, d.type)).join('')}
            </div>
          ` : ''}
        </div>

        <div class="rm-drawer-section">
          <div class="row-between">
            <div class="rm-drawer-label" style="margin:0;">📚 Học liệu BK-LMS (${chapters.length} mục)</div>
            ${chapters.length > 0
              ? `<button type="button" class="ghost-btn small-btn" id="btn-rm-open-coursehub">Mở Course Hub ›</button>`
              : `<button type="button" class="ghost-btn small-btn" id="btn-rm-open-lms">Mở BK-LMS ↗</button>`}
          </div>
          ${chapters.length === 0
            ? '<p class="muted" style="font-size:12px;margin:6px 0 0;">Chưa quét học liệu BK-LMS cho môn này. Vào Course Hub bấm "⚡ Đọc hết BK-LMS kỳ hiện tại".</p>'
            : `<div class="rm-lms-chapters-mini">
                ${chapters.slice(0, 6).map((ch) => `
                  <div class="rm-lms-ch-row">
                    <span>${esc(ch.title)}</span>
                    <small>${(ch.items || []).length} tệp</small>
                  </div>`).join('')}
                ${chapters.length > 6 ? `<div class="muted" style="font-size:11px;">+ ${chapters.length - 6} mục khác trong Course Hub</div>` : ''}
              </div>`}
        </div>

        <div class="rm-drawer-section rm-drawer-tools">
          <button type="button" class="secondary-btn small-btn" id="btn-rm-open-notes">📝 Split Notes</button>
          <button type="button" class="secondary-btn small-btn" id="btn-rm-open-exam">✨ Exam Studio</button>
          <button type="button" class="primary-btn small-btn" id="btn-rm-ask-ai">🤖 Hỏi AI</button>
        </div>
      </aside>
    `;
  }

  function renderMindmapNodeHtml(n, { dimmed = false, selected = false } = {}) {
    const stateIcon =
      n.nodeState === 'completed' ? '✓'
      : n.nodeState === 'in_progress' ? '⚡'
      : n.nodeState === 'failed' ? '↻'
      : n.nodeState === 'locked' ? '🔒'
      : '🔓';

    const stateTag =
      n.nodeState === 'completed' ? '<span class="rm-node-badge badge-completed">ĐẠT</span>'
      : n.nodeState === 'in_progress' ? '<span class="rm-node-badge badge-in-progress">ĐANG HỌC</span>'
      : n.nodeState === 'failed' ? '<span class="rm-node-badge badge-failed">HỌC LẠI</span>'
      : n.nodeState === 'locked' ? `<span class="rm-node-badge badge-locked">TQ ${esc(n.blockedByTQ[0] || '')}</span>`
      : '<span class="rm-node-badge badge-unlocked">MỞ</span>';

    const planPillHtml =
      n.nodeState !== 'completed' && n.plannedSemester
        ? `<span class="rm-sub-badge badge-plan-sem${n.isPlannedSummer ? ' is-summer' : ''}" title="Dự kiến học ở ${esc(n.plannedSemester)} (đồng bộ từ Bảng kéo-thả)">${n.isPlannedSummer ? '☀️' : '📌'} ${esc(n.plannedSemester)}</span>`
        : '';

    const tooltipParts = [`${n.code} — ${n.name} (${n.credits} TC)`];
    if (n.nodeState !== 'completed' && n.plannedSemester) tooltipParts.push(`📅 Dự kiến: ${n.plannedSemester}`);
    if (n.blockedByTQ && n.blockedByTQ.length > 0) tooltipParts.push(`🔒 Tiên quyết (TQ): ${n.blockedByTQ.join(', ')}`);
    if (n.shtReqs && n.shtReqs.length > 0) tooltipParts.push(`🔗 Song hành (SHT): ${n.shtReqs.join(', ')}`);
    if (n.knReqs && n.knReqs.length > 0) tooltipParts.push(`💡 Khuyến nghị (KN): ${n.knReqs.join(', ')}`);
    if (n.lmsChapterCount > 0) tooltipParts.push(`📚 Đã quét ${n.lmsChapterCount} mục BK-LMS`);

    return `
      <button
        type="button"
        class="roadmap-map-node mindmap-node state-${n.nodeState}${selected ? ' selected' : ''}${dimmed ? ' filter-dimmed' : ''}"
        data-node-code="${esc(n.code)}"
        style="left:${n.x}px;top:${n.y}px;width:${n.width}px;height:${n.height}px;--node-accent:${esc(n.color || '#38bdf8')};"
        title="${esc(tooltipParts.join(' · '))}"
      >
        <div class="mm-node-top">
          <span class="mm-node-status-icon">${stateIcon}</span>
          <strong class="mm-node-code">${esc(n.code)}</strong>
          <span class="rm-node-tc">${n.credits}TC</span>
          ${n.lmsChapterCount > 0 ? `<span class="mm-lms-pill" title="${n.lmsChapterCount} mục BK-LMS">📚${n.lmsChapterCount}</span>` : ''}
        </div>
        <div class="mm-node-name">${esc(n.name)}</div>
        <div class="mm-node-bottom">
          ${stateTag}
          ${planPillHtml}
          ${n.shtReqs && n.shtReqs.length > 0 ? `<span class="rm-sub-badge badge-sht">SHT</span>` : ''}
          ${n.knReqs && n.knReqs.length > 0 ? `<span class="rm-sub-badge badge-kn">KN</span>` : ''}
        </div>
      </button>
    `;
  }

  function renderRoadmapPathView(stickyHeaderHtml, mapModel) {
    const mm = ui.mindmap;
    const filter = ui.roadmapStatusFilter || 'all';
    const semFilter = mm.semFilter || 'all';
    const plannedSemesters = Array.isArray(mapModel.plannedSemesters) ? mapModel.plannedSemesters : [];

    const matchesFilter = (n) => {
      if (filter !== 'all' && n.nodeState !== filter) return false;
      if (semFilter === 'all') return true;
      if (semFilter === '__COMPLETED__') return n.nodeState === 'completed';
      if (semFilter === '__IN_PROGRESS__') return n.nodeState === 'in_progress';
      if (semFilter === '__UNPLANNED__') return n.nodeState !== 'completed' && !n.plannedSemester;
      return n.nodeState !== 'completed' && n.plannedSemester === semFilter;
    };
    const drawerHtml = renderRoadmapDetailDrawer(mapModel);

    const visibleEdges = (mapModel.edges || []).filter((e) => {
      if (e.type === 'TQ') return mm.showTQ;
      if (e.type === 'SHT') return mm.showSHT;
      if (e.type === 'KN') return mm.showKN;
      return true;
    });

    const lanesHtml = (mapModel.lanes || [])
      .map(
        (lane) => `
          <div class="mm-branch-lane" data-branch="${esc(lane.id)}" style="left:${lane.x}px;top:${lane.y}px;width:${lane.width}px;height:${lane.height}px;--lane-color:${esc(lane.color)};">
            <div class="mm-branch-head">
              <span class="mm-branch-title">${lane.icon} ${esc(lane.label)}</span>
              <span class="mm-branch-meta">${lane.completedCredits} / ${lane.totalCredits} TC · ${lane.nodeCount} môn</span>
            </div>
          </div>`
      )
      .join('');

    const edgesSvgHtml = visibleEdges
      .map((e) => {
        const typeCls = e.type === 'SHT' ? 'dep-curve-sht' : (e.type === 'KN' ? 'dep-curve-kn' : 'dep-curve-tq');
        const satCls = e.satisfied ? 'edge-satisfied' : 'edge-pending';
        const marker = e.type === 'SHT' ? 'url(#mm-arrow-sht)' : (e.type === 'KN' ? 'url(#mm-arrow-kn)' : 'url(#mm-arrow-tq)');
        return `<path class="mm-edge ${typeCls} ${satCls}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" data-type="${esc(e.type)}" d="${e.d}" marker-end="${marker}" />`;
      })
      .join('');

    const nodesHtml = Object.values(mapModel.mindmapNodes || {})
      .map((n) =>
        renderMindmapNodeHtml(n, {
          dimmed: !matchesFilter(n),
          selected: ui.selectedRoadmapCourse === n.code,
        })
      )
      .join('');

    dom.content.innerHTML = `
      ${stickyHeaderHtml}
      <div class="roadmap-mindmap-toolbar">
        <div class="mm-edge-toggles" role="group" aria-label="Bật tắt đường nối">
          <button type="button" class="mm-edge-pill all-edges${mm.showAllEdges ? ' active' : ''}" id="btn-mm-toggle-all-edges" title="Mặc định ẩn toàn bộ đường để dễ nhìn — chỉ hiện đường liên kết khi di chuột hoặc bấm vào môn">
            👁️ ${mm.showAllEdges ? 'Đang hiện tất cả đường' : 'Hiện tất cả đường'}
          </button>
          <button type="button" class="mm-edge-pill tq${mm.showTQ ? ' active' : ''}" data-mm-edge="showTQ">
            <span class="mm-line-swatch solid"></span> TQ
          </button>
          <button type="button" class="mm-edge-pill sht${mm.showSHT ? ' active' : ''}" data-mm-edge="showSHT">
            <span class="mm-line-swatch dashed"></span> SHT
          </button>
          <button type="button" class="mm-edge-pill kn${mm.showKN ? ' active' : ''}" data-mm-edge="showKN">
            <span class="mm-line-swatch dotted"></span> KN
          </button>
        </div>

        <div class="mm-right-tools">
          <select id="roadmap-mindmap-sem-filter" class="split-select" aria-label="Lọc theo học kỳ dự kiến từ Bảng kéo-thả" title="Đồng bộ 2 chiều với các học kỳ dự kiến trong Bảng kéo-thả">
            <option value="all" ${semFilter === 'all' ? 'selected' : ''}>📅 Tất cả học kỳ</option>
            <option value="__COMPLETED__" ${semFilter === '__COMPLETED__' ? 'selected' : ''}>✓ Đã hoàn thành</option>
            <option value="__IN_PROGRESS__" ${semFilter === '__IN_PROGRESS__' ? 'selected' : ''}>⚡ Đang học</option>
            ${plannedSemesters.map((s) => `<option value="${esc(s.id)}" ${semFilter === s.id ? 'selected' : ''}>${s.isSummer ? '☀️' : '📌'} ${esc(s.id)}${s.isSummer ? ' (Hè)' : ''}</option>`).join('')}
            <option value="__UNPLANNED__" ${semFilter === '__UNPLANNED__' ? 'selected' : ''}>📦 Chưa xếp vào kỳ</option>
          </select>
          <input type="search" id="roadmap-mindmap-search" class="planner-text-input mm-search-input" value="${esc(mm.search)}" placeholder="Tìm mã / tên môn (Enter)..." />
          <div class="mm-zoom-group">
            <button type="button" class="ghost-btn small-btn" id="btn-mm-zoom-out" title="Thu nhỏ">−</button>
            <span class="mm-zoom-pct" id="mm-zoom-label">${Math.round(mm.zoom * 100)}%</span>
            <button type="button" class="ghost-btn small-btn" id="btn-mm-zoom-in" title="Phóng to">+</button>
            <button type="button" class="secondary-btn small-btn" id="btn-mm-fit" title="Thu vừa toàn bộ sơ đồ">⊡ Vừa khung</button>
          </div>
        </div>
      </div>

      <div class="roadmap-map-workspace mindmap-workspace${drawerHtml ? ' with-drawer' : ''}">
        <div class="roadmap-mindmap-viewport" id="roadmap-mindmap-viewport" tabindex="0" aria-label="Sơ đồ Mindmap liên kết môn học (kéo để di chuyển, cuộn chuột để phóng to thu nhỏ)">
          <div class="roadmap-mindmap-canvas" id="roadmap-mindmap-canvas" style="width:${mapModel.canvasWidth}px;height:${mapModel.canvasHeight}px;transform:translate(${Math.round(mm.panX)}px, ${Math.round(mm.panY)}px) scale(${mm.zoom.toFixed(3)});">
            ${lanesHtml}
            <svg class="roadmap-dep-overlay-svg mindmap-edges-svg${mm.showAllEdges ? ' show-all-edges' : ''}" id="roadmap-dep-overlay-svg" width="${mapModel.canvasWidth}" height="${mapModel.canvasHeight}" viewBox="0 0 ${mapModel.canvasWidth} ${mapModel.canvasHeight}" aria-hidden="true">
              <defs>
                <marker id="mm-arrow-tq" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#38bdf8" />
                </marker>
                <marker id="mm-arrow-sht" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#c084fc" />
                </marker>
                <marker id="mm-arrow-kn" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#fbbf24" />
                </marker>
              </defs>
              ${edgesSvgHtml}
            </svg>
            <div class="mm-nodes-layer">
              ${nodesHtml}
            </div>
          </div>
          <div class="mm-floating-hint">Di chuột / Bấm vào môn để hiện chuỗi đường TQ · SHT · KN · Kéo nền để di chuyển · Cuộn chuột để thu phóng</div>
        </div>
        ${drawerHtml}
      </div>
    `;

    const viewport = document.getElementById('roadmap-mindmap-viewport');
    const canvas = document.getElementById('roadmap-mindmap-canvas');
    const edgesSvg = document.getElementById('roadmap-dep-overlay-svg');
    const zoomLabel = document.getElementById('mm-zoom-label');
    const allNodeEls = Array.from(dom.content.querySelectorAll('.roadmap-map-node[data-node-code]'));
    const allEdgeEls = Array.from(dom.content.querySelectorAll('.mm-edge'));

    const applyTransform = (animate = false) => {
      if (!canvas) return;
      canvas.classList.toggle('smooth-camera', animate);
      canvas.style.transform = `translate(${Math.round(mm.panX)}px, ${Math.round(mm.panY)}px) scale(${mm.zoom.toFixed(3)})`;
      if (zoomLabel) zoomLabel.textContent = `${Math.round(mm.zoom * 100)}%`;
      if (animate) {
        setTimeout(() => canvas && canvas.classList.remove('smooth-camera'), 320);
      }
    };

    const fitToViewport = (animate = true) => {
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      const pad = 28;
      const scaleX = (rect.width - pad * 2) / mapModel.canvasWidth;
      const scaleY = (rect.height - pad * 2) / mapModel.canvasHeight;
      mm.zoom = Math.max(0.35, Math.min(1.05, Math.min(scaleX, scaleY)));
      mm.panX = Math.max(pad, (rect.width - mapModel.canvasWidth * mm.zoom) / 2);
      mm.panY = pad;
      mm.initialized = true;
      applyTransform(animate);
    };

    const centerOnNode = (code, targetZoom = null) => {
      const node = mapModel.mindmapNodes && mapModel.mindmapNodes[code];
      if (!node || !viewport) return;
      const rect = viewport.getBoundingClientRect();
      if (targetZoom) mm.zoom = Math.max(0.45, Math.min(1.5, targetZoom));
      else mm.zoom = Math.max(0.75, Math.min(1.15, mm.zoom));
      mm.panX = rect.width / 2 - node.cx * mm.zoom;
      mm.panY = rect.height / 2 - node.cy * mm.zoom;
      mm.initialized = true;
      applyTransform(true);
    };

    const focusActiveCourses = () => {
      const nodes = Object.values(mapModel.mindmapNodes || {});
      const target =
        nodes.find((n) => n.nodeState === 'in_progress') ||
        nodes.find((n) => n.nodeState === 'failed') ||
        nodes.find((n) => n.nodeState === 'unlocked') ||
        nodes[0];
      if (target) {
        ui.selectedRoadmapCourse = target.code;
        centerOnNode(target.code, 0.92);
        highlightChain(target.code);
      }
    };

    const clearChainHighlight = () => {
      for (const elNode of allNodeEls) {
        elNode.classList.remove('dep-origin', 'dep-related', 'dep-dimmed');
      }
      for (const elEdge of allEdgeEls) {
        elEdge.classList.remove('edge-active', 'edge-dimmed');
      }
    };

    const highlightChain = (originCode) => {
      if (!originCode) {
        clearChainHighlight();
        return;
      }
      const chain = window.traceRoadmapDependencyChain(originCode, mapModel.graph, {
        includeKN: mm.showKN,
      });
      const relatedSet = new Set(chain.relatedCodes || [originCode]);
      const edgeKeySet = new Set((chain.edges || []).map((e) => `${e.from}->${e.to}:${e.type}`));

      for (const elNode of allNodeEls) {
        const c = elNode.dataset.nodeCode;
        elNode.classList.toggle('dep-origin', c === originCode);
        elNode.classList.toggle('dep-related', c !== originCode && relatedSet.has(c));
        elNode.classList.toggle('dep-dimmed', !relatedSet.has(c));
      }
      for (const elEdge of allEdgeEls) {
        const k = `${elEdge.dataset.from}->${elEdge.dataset.to}:${elEdge.dataset.type}`;
        const active = edgeKeySet.has(k);
        elEdge.classList.toggle('edge-active', active);
        elEdge.classList.toggle('edge-dimmed', !active);
      }
    };

    bindRoadmapStickyHeaderEvents(mapModel, { onFocusActive: focusActiveCourses });

    // Initial auto-fit on first open
    if (!mm.initialized) {
      requestAnimationFrame(() => fitToViewport(false));
    }

    // Re-apply highlight if a course is currently selected
    if (ui.selectedRoadmapCourse && mapModel.mindmapNodes[ui.selectedRoadmapCourse]) {
      highlightChain(ui.selectedRoadmapCourse);
    }

    // Toggle "Show all edges" (default OFF — hover/click reveals edges cleanly)
    const btnToggleAllEdges = document.getElementById('btn-mm-toggle-all-edges');
    if (btnToggleAllEdges) {
      btnToggleAllEdges.addEventListener('click', () => {
        mm.showAllEdges = !mm.showAllEdges;
        btnToggleAllEdges.classList.toggle('active', mm.showAllEdges);
        btnToggleAllEdges.textContent = mm.showAllEdges ? '👁️ Đang hiện tất cả đường' : '👁️ Hiện tất cả đường';
        if (edgesSvg) edgesSvg.classList.toggle('show-all-edges', mm.showAllEdges);
      });
    }

    // Upcoming semester filter (synced 2-way with Drag-and-Drop Board)
    const semFilterSel = document.getElementById('roadmap-mindmap-sem-filter');
    if (semFilterSel) {
      semFilterSel.addEventListener('change', () => {
        mm.semFilter = semFilterSel.value || 'all';
        renderRoadmap();
      });
    }

    // Edge filter toggles (TQ / SHT / KN)
    dom.content.querySelectorAll('[data-mm-edge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.mmEdge;
        mm[key] = !mm[key];
        renderRoadmap();
      });
    });

    // Zoom controls
    const stepZoom = (delta) => {
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const prevZoom = mm.zoom;
      const nextZoom = Math.max(0.32, Math.min(1.65, prevZoom + delta));
      const scaleRatio = nextZoom / prevZoom;
      mm.panX = cx - (cx - mm.panX) * scaleRatio;
      mm.panY = cy - (cy - mm.panY) * scaleRatio;
      mm.zoom = nextZoom;
      applyTransform(true);
    };
    const btnZoomIn = document.getElementById('btn-mm-zoom-in');
    const btnZoomOut = document.getElementById('btn-mm-zoom-out');
    const btnFit = document.getElementById('btn-mm-fit');
    if (btnZoomIn) btnZoomIn.addEventListener('click', () => stepZoom(0.15));
    if (btnZoomOut) btnZoomOut.addEventListener('click', () => stepZoom(-0.15));
    if (btnFit) btnFit.addEventListener('click', () => fitToViewport(true));

    // Search & jump to course
    const searchInput = document.getElementById('roadmap-mindmap-search');
    if (searchInput) {
      const runSearchHighlight = (jumpToFirst = false) => {
        const q = String(searchInput.value || '').trim().toLowerCase();
        mm.search = searchInput.value;
        if (!q) {
          if (ui.selectedRoadmapCourse) highlightChain(ui.selectedRoadmapCourse);
          else clearChainHighlight();
          return;
        }
        const matched = Object.values(mapModel.mindmapNodes || []).filter((n) =>
          `${n.code} ${n.name} ${n.nameEn || ''}`.toLowerCase().includes(q)
        );
        const matchSet = new Set(matched.map((n) => n.code));
        for (const elNode of allNodeEls) {
          const hit = matchSet.has(elNode.dataset.nodeCode);
          elNode.classList.toggle('dep-origin', hit && matched[0] && elNode.dataset.nodeCode === matched[0].code);
          elNode.classList.toggle('dep-related', hit);
          elNode.classList.toggle('dep-dimmed', !hit);
        }
        if (jumpToFirst && matched[0]) {
          ui.selectedRoadmapCourse = matched[0].code;
          centerOnNode(matched[0].code, 0.95);
          renderRoadmap();
        }
      };
      searchInput.addEventListener('input', () => runSearchHighlight(false));
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runSearchHighlight(true);
        }
      });
    }

    // Pointer Drag Pan + Wheel Zoom on Viewport
    if (viewport) {
      let dragging = false;
      let dragStartX = 0;
      let dragStartY = 0;
      let origPanX = 0;
      let origPanY = 0;

      viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.roadmap-map-node')) return;
        dragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        origPanX = mm.panX;
        origPanY = mm.panY;
        viewport.classList.add('grabbing');
        try { viewport.setPointerCapture(e.pointerId); } catch {}
      });
      viewport.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        mm.panX = origPanX + (e.clientX - dragStartX);
        mm.panY = origPanY + (e.clientY - dragStartY);
        applyTransform(false);
      });
      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        viewport.classList.remove('grabbing');
      };
      viewport.addEventListener('pointerup', endDrag);
      viewport.addEventListener('pointercancel', endDrag);

      viewport.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = viewport.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        const prevZoom = mm.zoom;
        const nextZoom = Math.max(0.32, Math.min(1.65, prevZoom * factor));
        const ratio = nextZoom / prevZoom;
        mm.panX = mx - (mx - mm.panX) * ratio;
        mm.panY = my - (my - mm.panY) * ratio;
        mm.zoom = nextZoom;
        applyTransform(false);
      }, { passive: false });

      viewport.addEventListener('dblclick', (e) => {
        if (e.target && e.target.closest && e.target.closest('.roadmap-map-node')) return;
        fitToViewport(true);
      });
    }

    // Hover & Click events on Mindmap Nodes
    for (const elNode of allNodeEls) {
      const code = elNode.dataset.nodeCode;
      elNode.addEventListener('mouseenter', () => highlightChain(code));
      elNode.addEventListener('mouseleave', () => {
        if (ui.selectedRoadmapCourse) highlightChain(ui.selectedRoadmapCourse);
        else clearChainHighlight();
      });
      elNode.addEventListener('focus', () => highlightChain(code));
      elNode.addEventListener('click', (e) => {
        e.stopPropagation();
        ui.selectedRoadmapCourse = ui.selectedRoadmapCourse === code ? '' : code;
        renderRoadmap();
      });
    }

    // Course Detail Drawer events
    const btnCloseDrawer = document.getElementById('btn-close-rm-drawer');
    if (btnCloseDrawer) {
      btnCloseDrawer.addEventListener('click', () => {
        ui.selectedRoadmapCourse = '';
        renderRoadmap();
      });
    }

    dom.content.querySelectorAll('[data-set-course-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.setCourseStatus;
        const code = ui.selectedRoadmapCourse;
        if (!code || !nextStatus) return;
        const res = await window.mybk.plannerUpdateCourse(code, { status: nextStatus });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật ${code}: ${btn.textContent.trim()}`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể cập nhật trạng thái môn.', 'error');
        }
      });
    });

    const btnSaveDrawerCredits = document.getElementById('btn-rm-drawer-save-credits');
    const drawerCreditsInput = document.getElementById('rm-drawer-credits-input');
    if (btnSaveDrawerCredits && drawerCreditsInput && ui.selectedRoadmapCourse) {
      btnSaveDrawerCredits.addEventListener('click', async () => {
        const code = ui.selectedRoadmapCourse;
        const nextCredits = Math.max(0, Math.min(15, Math.round(Number(drawerCreditsInput.value) || 0)));
        drawerCreditsInput.value = String(nextCredits);
        const res = await window.mybk.plannerUpdateCourse(code, { credits: nextCredits });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật ${code} = ${nextCredits} TC`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể cập nhật số tín chỉ.', 'error');
        }
      });
    }

    const drawerPlanSem = document.getElementById('rm-drawer-plan-sem');
    if (drawerPlanSem && ui.selectedRoadmapCourse && typeof window.mybk.plannerUpdateRoadmapRules === 'function') {
      drawerPlanSem.addEventListener('change', async () => {
        const code = ui.selectedRoadmapCourse;
        const val = drawerPlanSem.value;
        const payload = val === '__UNSCHEDULE__'
          ? { unscheduleCourse: code }
          : { pinCourse: { code, semester: val } };
        const res = await window.mybk.plannerUpdateRoadmapRules(payload);
        if (res && res.ok) {
          ui.data = res.data;
          showToast(
            val === '__UNSCHEDULE__'
              ? `Đã đưa ${code} về Kho môn (đồng bộ Bảng kéo-thả)`
              : `Đã xếp ${code} vào ${val} (đồng bộ Bảng kéo-thả)`,
            'success'
          );
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể cập nhật học kỳ dự kiến.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('[data-jump-course]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const targetCode = chip.dataset.jumpCourse;
        if (!targetCode || !mapModel.nodesByCode[targetCode]) return;
        ui.selectedRoadmapCourse = targetCode;
        renderRoadmap();
        requestAnimationFrame(() => centerOnNode(targetCode, 0.95));
      });
    });

    const activeNode = ui.selectedRoadmapCourse ? mapModel.nodesByCode[ui.selectedRoadmapCourse] : null;
    const btnOpenHub = document.getElementById('btn-rm-open-coursehub');
    if (btnOpenHub && activeNode) {
      btnOpenHub.addEventListener('click', () => {
        openTab('coursehub', activeNode.code);
      });
    }
    const btnOpenLms = document.getElementById('btn-rm-open-lms');
    if (btnOpenLms && typeof onOpenPortal === 'function') {
      btnOpenLms.addEventListener('click', () => onOpenPortal('lms'));
    }
    const btnOpenNotes = document.getElementById('btn-rm-open-notes');
    if (btnOpenNotes && activeNode && typeof onOpenSplitNotes === 'function') {
      btnOpenNotes.addEventListener('click', () => onOpenSplitNotes(activeNode.code, activeNode.name));
    }
    const btnOpenExam = document.getElementById('btn-rm-open-exam');
    if (btnOpenExam && activeNode && typeof onOpenExamSubject === 'function') {
      btnOpenExam.addEventListener('click', () =>
        onOpenExamSubject(activeNode.code, activeNode.name, activeNode.semester)
      );
    }
    const btnAskAi = document.getElementById('btn-rm-ask-ai');
    if (btnAskAi && activeNode && typeof onAskCopilot === 'function') {
      btnAskAi.addEventListener('click', () => {
        const reqText = (activeNode.prerequisites || [])
          .map((p) => `${p.type}: ${p.code}`)
          .join(', ');
        onAskCopilot({
          courseId: activeNode.code,
          text:
            `Hãy giới thiệu trọng tâm môn **${activeNode.code} — ${activeNode.name}** (${activeNode.credits} tín chỉ), ` +
            `${reqText ? `các kiến thức nền cần ôn từ (${reqText}), ` : ''}` +
            'và chiến lược học tốt môn này ở ĐH Bách Khoa TP.HCM.',
          action: 'chat',
        });
      });
    }
  }

  function renderRoadmapBoardView(stickyHeaderHtml = '', mapModel = null) {
    const { state, curriculum, progress, personalizedPlan } = ui.data;
    const lp = state.learningProfile || {};
    const rules = state.customRoadmapRules || {};
    const tracksRaw = curriculum.tracks || [];
    const trackList = Array.isArray(tracksRaw)
      ? tracksRaw
      : Object.entries(tracksRaw).map(([id, v]) => ({ id, ...(v || {}) }));
    const activeTrackId = (personalizedPlan && personalizedPlan.track) || lp.track || 'balanced';
    const bottlenecks = progress.bottleneckCourses || [];
    const plan = personalizedPlan || { semesters: [], warnings: [], pinWarnings: [], dockCompulsory: [], electiveCatalog: {} };
    const startSem = plan.startSemester || lp.startSemester || 'HK252';
    const semLabels = (plan.semesters || []).map((s) => s.semester);
    const dockComp = Array.isArray(plan.dockCompulsory) ? plan.dockCompulsory : [];
    const elecCat = plan.electiveCatalog || {};

    // Track which codes are already placed in the right-hand manual board
    const plannedSemByCode = new Map();
    for (const s of plan.semesters || []) {
      for (const c of s.courseDetails || []) {
        if (c && c.code) plannedSemByCode.set(String(c.code).toUpperCase(), s.semester);
      }
    }

    const startSemOptions = ['HK242', 'HK243', 'HK251', 'HK252', 'HK253', 'HK261', 'HK262', 'HK263', 'HK271', 'HK272', 'HK273', 'HK281'];
    if (!startSemOptions.includes(startSem)) startSemOptions.unshift(startSem);

    const existingIds = new Set((plan.semesters || []).map((s) => String(s.id || s.semester).slice(0, 5).toUpperCase()));
    const allMainChoices = [];
    const allSummerChoices = [];
    for (let y = 25; y <= 31; y += 1) {
      allMainChoices.push(`HK${y}1`, `HK${y}2`);
      allSummerChoices.push(`HK${y}3`);
    }
    const availMain = allMainChoices.filter((id) => !existingIds.has(id));
    const availSummer = allSummerChoices.filter((id) => !existingIds.has(id));
    const totalPlannedTc = (plan.semesters || []).reduce((s, x) => s + (x.totalCredits || 0), 0);

    const renderElectiveGroup = (grp) => {
      if (!grp) return '';
      const totalCovered = (grp.completedCredits || 0) + (grp.inProgressCredits || 0) + (grp.plannedCredits || 0);
      return `
        <div class="elective-group-box">
          <div class="elective-group-head">
            <strong>${esc(grp.label)}</strong>
            <span class="clean-badge">${totalCovered} / ${grp.requiredCredits || 0} TC</span>
          </div>
          <div class="dock-chips-grid">
            ${(grp.courses || []).length === 0
              ? '<span class="muted" style="font-size:12px;">Chưa có môn — thêm trong ⚙️ Tùy chỉnh.</span>'
              : grp.courses.map((c) => {
                  const isDone = c.status === 'completed' || c.status === 'in_progress';
                  const isPlanned = c.status === 'planned';
                  const cls = isDone ? 'elec-done' : (isPlanned ? 'elec-planned' : 'elec-avail');
                  const icon = c.status === 'completed' ? '✅ ' : (c.status === 'in_progress' ? '⚡ ' : (isPlanned ? '📌 ' : '➕ '));
                  return `
                    <button type="button" ${!isDone ? 'draggable="true"' : ''} class="roadmap-course-chip dock-chip ${cls} ${!isDone ? 'btn-pin-course' : ''}" data-code="${esc(c.code)}" data-from-dock="1" ${isDone ? 'disabled' : ''} title="${esc(c.name)} (${c.credits} TC)">
                      <span class="chip-code">${icon}${esc(c.code)}</span>
                      <span class="chip-name">${esc(c.name)}</span>
                      <span class="chip-tc">${c.credits}TC</span>
                    </button>`;
                }).join('')}
          </div>
        </div>`;
    };

    const settingsDrawerHtml = ui.roadmapDrawer === 'settings' ? `
      <div class="planner-reveal-panel roadmap-drawer-panel">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>⚙️ Tùy chỉnh Kỳ học &amp; Môn tự chọn tự do</h3>
            <div class="planner-btn-row">
              <button type="button" id="btn-save-learning-profile" class="primary-btn small-btn">Lưu cấu hình</button>
              <button type="button" id="btn-reset-roadmap" class="ghost-btn small-btn" title="Đặt lại các môn tự ghim">Đặt lại</button>
              <button type="button" class="ghost-btn small-btn btn-close-roadmap-drawer" aria-label="Đóng">✕</button>
            </div>
          </div>

          <div class="learning-profile-grid">
            <label class="lp-field">
              <span>Bắt đầu từ học kỳ</span>
              <select id="lp-start-semester" class="split-select">
                ${startSemOptions.map((s) => `<option value="${s}" ${startSem === s ? 'selected' : ''}>${s}${s.endsWith('3') ? ' (Hè)' : ''}</option>`).join('')}
              </select>
            </label>
            <label class="lp-field">
              <span>Định hướng TKVM</span>
              <select id="roadmap-track" class="split-select">
                ${trackList.map((t) => `<option value="${esc(t.id)}" ${activeTrackId === t.id ? 'selected' : ''}>${esc(t.label || t.id)}</option>`).join('')}
              </select>
            </label>
            <label class="lp-field">
              <span>TC mục tiêu / kỳ chính</span>
              <input type="number" id="roadmap-credits" class="planner-num-input" min="10" max="24" value="${lp.targetCreditsMainTerm || 16}" />
            </label>
            <label class="lp-field">
              <span>Thêm học kỳ chính / Hè</span>
              <div class="planner-btn-row" style="gap:6px;">
                <select id="add-extra-sem-select" class="split-select" style="flex:1;">
                  <optgroup label="Học kỳ chính">
                    ${availMain.map((s) => `<option value="${s}">📘 ${s}</option>`).join('')}
                  </optgroup>
                  <optgroup label="Học kỳ Hè">
                    ${availSummer.map((s) => `<option value="${s} (Hè)">☀️ ${s} (Hè)</option>`).join('')}
                  </optgroup>
                </select>
                <button type="button" id="btn-add-extra-term" class="secondary-btn small-btn">+ Thêm</button>
              </div>
            </label>
          </div>

          <div class="roadmap-custom-course-sub">
            <div class="muted" style="font-size:12px;font-weight:600;margin-bottom:6px;">➕ Thêm môn ngoài khung / Tự chọn tự do</div>
            <div class="planner-manual-row">
              <input type="text" id="custom-course-code" class="planner-text-input" style="max-width:120px;" placeholder="Mã (CO2003)" />
              <input type="text" id="custom-course-name" class="planner-text-input" placeholder="Tên môn học..." />
              <input type="number" id="custom-course-tc" class="planner-num-input" min="0" max="10" value="3" style="width:62px;" />
              <input type="text" id="custom-course-sem" class="planner-text-input" style="max-width:140px;" placeholder="Kỳ (HK263 (Hè))" />
              <button type="button" id="btn-add-custom-course" class="secondary-btn small-btn">Thêm</button>
            </div>
            ${(rules.customCourses || []).length > 0 ? `
              <div class="summary-tags" style="margin-top:8px;">
                ${rules.customCourses.map((c) => `
                  <span class="roadmap-course-chip custom-course">
                    ✨ ${esc(c.code)} — ${esc(c.name)} (${c.credits} TC${c.targetSemester ? ` · ${esc(c.targetSemester)}` : ''})
                    <button type="button" class="btn-del-custom-course" data-code="${esc(c.code)}" title="Xóa">✕</button>
                  </span>`).join('')}
              </div>` : ''}
          </div>
        </div>
      </div>` : '';

    const dockDrawerHtml = ui.roadmapDrawer === 'dock' ? `
      <div class="planner-reveal-panel roadmap-drawer-panel">
        <div class="planner-card roadmap-dock-card" id="roadmap-course-dock">
          <div class="planner-card-head">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.dockTab === 'compulsory' ? 'active' : ''} btn-dock-tab" data-dock-tab="compulsory">Bắt buộc (${dockComp.length})</button>
              <button type="button" class="seg-btn ${ui.dockTab === 'electives' ? 'active' : ''} btn-dock-tab" data-dock-tab="electives">Tự chọn CTĐT</button>
            </div>
            <button type="button" class="ghost-btn small-btn btn-close-roadmap-drawer" aria-label="Đóng">✕</button>
          </div>
          ${ui.dockTab === 'compulsory'
            ? (dockComp.length === 0
                ? '<p class="muted" style="font-size:12.5px;">Tất cả môn bắt buộc đã được xếp vào các học kỳ bên dưới. Kéo môn vào đây để tạm gỡ ra.</p>'
                : `<div class="dock-chips-grid">
                    ${dockComp.map((c) => `
                      <button type="button" draggable="true" class="roadmap-course-chip dock-chip btn-pin-course" data-code="${esc(c.code)}" data-from-dock="1" title="${esc(c.name)} (${c.credits} TC · Gợi ý ${esc(c.catalogSemester)})">
                        <span class="chip-code">${esc(c.code)}</span>
                        <span class="chip-name">${esc(c.name)}</span>
                        <span class="chip-tc">${c.credits}TC</span>
                      </button>`).join('')}
                  </div>`)
            : `<div class="elective-groups-stack">
                ${renderElectiveGroup(elecCat.groupA)}
                ${renderElectiveGroup(elecCat.groupB)}
                ${renderElectiveGroup(elecCat.groupC)}
                ${renderElectiveGroup(elecCat.free)}
              </div>`}
        </div>
      </div>` : '';

    // Build Fixed Read-Only CTĐT mẫu column (when side-by-side comparison is ON)
    const renderFixedCtdtReferenceCol = () => {
      if (!ui.boardCompareCtdt) return '';
      const units = (mapModel && Array.isArray(mapModel.units)) ? mapModel.units : [];
      const elecBranches = (mapModel && Array.isArray(mapModel.electiveBranches)) ? mapModel.electiveBranches : [];

      const renderRefChip = (n) => {
        const isDone = n.nodeState === 'completed';
        const isInProg = n.nodeState === 'in_progress';
        const plannedIn = plannedSemByCode.get(n.code) || '';
        const canDrag = !isDone && !isInProg;
        const badge = isDone
          ? '<span class="ctdt-ref-st st-done">✓ Đạt</span>'
          : isInProg
            ? '<span class="ctdt-ref-st st-prog">⚡ Đang học</span>'
            : plannedIn
              ? `<span class="ctdt-ref-st st-plan">📌 ${esc(plannedIn)}</span>`
              : '<span class="ctdt-ref-st st-todo">Kéo ⇢</span>';

        return `
          <button
            type="button"
            ${canDrag ? 'draggable="true"' : ''}
            class="roadmap-course-chip ctdt-ref-chip${isDone ? ' elec-done' : ''}${isInProg ? ' ctdt-in-progress' : ''}${plannedIn ? ' elec-planned' : ''}${canDrag ? ' btn-pin-course' : ''}"
            data-code="${esc(n.code)}"
            data-from-ctdt="1"
            ${!canDrag ? 'disabled' : ''}
            title="${esc(n.code)} — ${esc(n.name)} (${n.credits} TC)${canDrag ? ' · Kéo thả sang bảng tự xếp bên phải' : ''}"
          >
            <span class="chip-code">${esc(n.code)}</span>
            <span class="chip-name">${esc(n.name)}</span>
            <span class="chip-tc">${n.credits}TC</span>
            ${badge}
          </button>`;
      };

      return `
        <aside class="roadmap-ctdt-reference-col" id="roadmap-ctdt-reference-col" aria-label="Chương trình đào tạo mẫu cố định">
          <div class="ctdt-ref-col-head">
            <div>
              <h4>📖 CTĐT mẫu (TKVM K2024 · Cố định)</h4>
              <small class="muted">Đối chiếu &amp; kéo thả trực tiếp môn chưa học sang cột bên phải</small>
            </div>
            <span class="clean-badge">132 TC</span>
          </div>
          <div class="ctdt-ref-scroll">
            ${units.map((u) => `
              <div class="ctdt-ref-sem-block">
                <div class="ctdt-ref-sem-head">
                  <strong>${esc(u.label)}</strong>
                  <span>${u.completedCredits}/${u.totalCredits} TC</span>
                </div>
                <div class="ctdt-ref-chip-list">
                  ${(u.nodes || []).map(renderRefChip).join('')}
                </div>
              </div>`).join('')}
            ${elecBranches.map((br) => `
              <div class="ctdt-ref-sem-block elective">
                <div class="ctdt-ref-sem-head">
                  <strong>🌿 ${esc(br.label)}</strong>
                  <span>${br.completedCredits}/${br.requiredCredits} TC</span>
                </div>
                <div class="ctdt-ref-chip-list">
                  ${(br.nodes || []).length === 0
                    ? '<span class="muted" style="font-size:11.5px;">Thêm môn tự do trong ⚙️ Tùy chỉnh</span>'
                    : br.nodes.map(renderRefChip).join('')}
                </div>
              </div>`).join('')}
          </div>
        </aside>
      `;
    };

    const slideCls = ui.tabDirection === 'left' ? 'tab-slide-left' : 'tab-slide-right';

    dom.content.innerHTML = `
      ${stickyHeaderHtml}
      <div class="roadmap-toolbar-clean ${slideCls}">
        <div class="planner-btn-row">
          <button type="button" id="btn-board-compare-ctdt" class="secondary-btn small-btn${ui.boardCompareCtdt ? ' active-toggle' : ''}" title="Bật/tắt đối chiếu song song Chương trình đào tạo mẫu cố định">
            📖 So sánh CTĐT mẫu ${ui.boardCompareCtdt ? '● Bật' : '○ Tắt'}
          </button>
          <span class="muted" style="font-size:12px;">Kéo môn từ CTĐT mẫu hoặc Kho môn thả vào bất kỳ học kỳ nào</span>
        </div>

        <div class="planner-btn-row">
          <button type="button" class="secondary-btn small-btn btn-roadmap-drawer ${ui.roadmapDrawer === 'settings' ? 'active' : ''}" data-drawer="settings">⚙️ Tùy chỉnh</button>
          <button type="button" class="secondary-btn small-btn btn-roadmap-drawer ${ui.roadmapDrawer === 'dock' ? 'active' : ''}" data-drawer="dock">📦 Kho môn${dockComp.length ? ` (${dockComp.length})` : ''}</button>
          <div class="roadmap-add-sem-menu-wrap" id="roadmap-add-sem-wrap">
            <button type="button" id="btn-roadmap-add-sem-trigger" class="primary-btn small-btn">+ Thêm học kỳ ▾</button>
            <div class="roadmap-add-sem-popover" id="roadmap-add-sem-popover">
              <div class="add-sem-group-label">Học kỳ chính</div>
              <div class="add-sem-grid">
                ${availMain.slice(0, 8).map((s) => `<button type="button" class="add-sem-opt-btn" data-add-sem="${esc(s)}">${esc(s)}</button>`).join('')}
              </div>
              <div class="add-sem-group-label" style="margin-top:8px;">Học kỳ Hè</div>
              <div class="add-sem-grid">
                ${availSummer.slice(0, 6).map((s) => `<button type="button" class="add-sem-opt-btn summer" data-add-sem="${esc(s)} (Hè)">☀️ ${esc(s)}</button>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>

      ${settingsDrawerHtml}
      ${dockDrawerHtml}

      <div class="roadmap-canvas-meta ${slideCls}">
        <span><strong>${(plan.semesters || []).length} học kỳ dự kiến</strong> · ${totalPlannedTc} tín chỉ · Bắt đầu ${esc(startSem)}</span>
        ${bottlenecks.length ? `<span class="clean-badge warn">Nút cổ chai: ${bottlenecks.slice(0, 4).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ')}</span>` : ''}
      </div>

      ${(plan.warnings || []).length ? `<div class="planner-warn-banner" style="margin-bottom:10px;">${plan.warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}

      ${(() => {
        if (!ui.movingCourseCode) return '';
        let currentSem = '';
        for (const s of plan.semesters || []) {
          if ((s.courseDetails || []).some((x) => x.code === ui.movingCourseCode)) {
            currentSem = s.semester;
            break;
          }
        }
        return `
          <div class="roadmap-quick-move-bar">
            <span>Chuyển <strong>${esc(ui.movingCourseCode)}</strong> sang:</span>
            <select id="quick-move-sem-sel" class="split-select">
              ${semLabels.map((lbl) => `<option value="${esc(lbl)}" ${lbl === currentSem ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
            </select>
            <button type="button" id="btn-confirm-quick-move" class="primary-btn small-btn">Chuyển</button>
            <button type="button" id="btn-unschedule-quick-move" class="secondary-btn small-btn">Về Kho</button>
            <button type="button" id="btn-unpin-quick-move" class="ghost-btn small-btn">Bỏ ghim</button>
            <button type="button" id="btn-cancel-quick-move" class="ghost-btn small-btn">✕</button>
          </div>`;
      })()}

      ${(() => {
        const pinWarnByCode = new Map();
        for (const pw of Array.isArray(plan.pinWarnings) ? plan.pinWarnings : []) {
          if (pw && pw.code) {
            const list = pinWarnByCode.get(pw.code) || [];
            list.push(pw.message || 'Vi phạm điều kiện TQ/SHT');
            pinWarnByCode.set(pw.code, list);
          }
        }
        return `
        <div class="roadmap-board-split${ui.boardCompareCtdt ? ' split-active' : ''} ${slideCls}">
          ${renderFixedCtdtReferenceCol()}
          <div class="roadmap-manual-board-col" id="roadmap-manual-board-col">
            <div class="roadmap-sem-grid">
              ${(plan.semesters || []).map((sem) => `
                <div class="roadmap-sem-card ${sem.isSummer ? 'summer' : ''}" data-drop-sem="${esc(sem.semester)}">
                  <div class="roadmap-sem-head">
                    <strong>${sem.isSummer ? '☀️ ' : ''}${esc(sem.semester)}</strong>
                    <div class="planner-btn-row">
                      <span class="clean-badge">${sem.totalCredits || 0} TC</span>
                      ${(sem.courseDetails || []).length === 0 ? `<button type="button" class="btn-remove-sem" data-sem="${esc(sem.semester)}" title="Xóa học kỳ trống">✕</button>` : ''}
                    </div>
                  </div>
                  <div class="roadmap-course-list">
                    ${(sem.courseDetails || []).length === 0
                      ? '<div class="roadmap-empty-drop">Kéo môn từ CTĐT mẫu hoặc Kho môn vào đây</div>'
                      : (sem.courseDetails || []).map((c) => {
                          const warns = pinWarnByCode.get(c.code) || [];
                          const warnTitle = warns.length ? `\n⚠️ ${warns.join(' · ')}` : '';
                          const isMoving = ui.movingCourseCode === c.code;
                          return `
                          <button type="button" draggable="true" class="roadmap-course-chip btn-pin-course ${c.pinned ? 'pinned' : ''} ${c.isRetake ? 'retake-active' : ''} ${c.isCustom ? 'custom-course' : ''} ${c.electiveGroup ? 'elec-planned' : ''} ${warns.length ? 'chip-warn' : ''} ${isMoving ? 'moving-selected' : ''}" data-code="${esc(c.code)}" data-sem="${esc(sem.semester)}" title="${esc(c.name)} (${c.credits} TC)${esc(warnTitle)}">
                            <span class="chip-code">${warns.length ? '⚠️ ' : ''}${c.pinned ? '📌 ' : ''}${c.isRetake ? '🔄 ' : ''}${c.isCustom ? '✨ ' : ''}${esc(c.code)}</span>
                            <span class="chip-name">${esc(c.name)}</span>
                            <span class="chip-tc">${c.credits}TC</span>
                          </button>`;
                        }).join('')}
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;
      })()}
    `;

    const readVal = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? el.value : fallback;
    };

    const collectProfilePatch = () => ({
      roadmapMode: 'manual',
      track: readVal('roadmap-track', activeTrackId),
      startSemester: readVal('lp-start-semester', startSem),
      targetCreditsMainTerm: Number(readVal('roadmap-credits', lp.targetCreditsMainTerm || 16)) || 16,
    });

    const moveCourseToSemester = async (code, targetSem) => {
      const res = await window.mybk.plannerUpdateRoadmapRules({
        pinCourse: { code, semester: targetSem },
      });
      if (res && res.ok) {
        ui.data = res.data;
        ui.movingCourseCode = '';
        showToast(targetSem ? `Đã xếp ${code} vào ${targetSem}` : `Đã bỏ ghim ${code}`, 'success');
        renderRoadmap();
      }
    };

    const unscheduleCourseToDock = async (code) => {
      const res = await window.mybk.plannerUpdateRoadmapRules({ unscheduleCourse: code });
      if (res && res.ok) {
        ui.data = res.data;
        ui.movingCourseCode = '';
        showToast(`Đã đưa ${code} về Kho môn`, 'info');
        renderRoadmap();
      }
    };

    const addSemesterByLabel = async (semLbl) => {
      if (!semLbl) return;
      const res = await window.mybk.plannerUpdateRoadmapRules({ addExtraSemester: semLbl });
      if (res && res.ok) {
        ui.data = res.data;
        showToast(`Đã thêm học kỳ ${semLbl}`, 'success');
        renderRoadmap();
      }
    };

    const btnCompare = document.getElementById('btn-board-compare-ctdt');
    if (btnCompare) {
      btnCompare.addEventListener('click', () => {
        ui.boardCompareCtdt = !ui.boardCompareCtdt;
        renderRoadmap();
      });
    }

    dom.content.querySelectorAll('.btn-roadmap-drawer').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.drawer;
        ui.roadmapDrawer = ui.roadmapDrawer === d ? '' : d;
        renderRoadmap();
      });
    });

    dom.content.querySelectorAll('.btn-close-roadmap-drawer').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.roadmapDrawer = '';
        renderRoadmap();
      });
    });

    if (ui._addSemOutsideHandler) {
      document.removeEventListener('click', ui._addSemOutsideHandler);
      ui._addSemOutsideHandler = null;
    }

    const addSemWrap = document.getElementById('roadmap-add-sem-wrap');
    const addSemTrigger = document.getElementById('btn-roadmap-add-sem-trigger');
    if (addSemWrap && addSemTrigger) {
      addSemTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !addSemWrap.classList.contains('open');
        addSemWrap.classList.toggle('open', willOpen);
        if (ui._addSemOutsideHandler) {
          document.removeEventListener('click', ui._addSemOutsideHandler);
          ui._addSemOutsideHandler = null;
        }
        if (willOpen) {
          ui._addSemOutsideHandler = (ev) => {
            if (!addSemWrap.contains(ev.target)) {
              addSemWrap.classList.remove('open');
              document.removeEventListener('click', ui._addSemOutsideHandler);
              ui._addSemOutsideHandler = null;
            }
          };
          setTimeout(() => {
            if (ui._addSemOutsideHandler) {
              document.addEventListener('click', ui._addSemOutsideHandler);
            }
          }, 0);
        }
      });
      dom.content.querySelectorAll('.add-sem-opt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          addSemWrap.classList.remove('open');
          addSemesterByLabel(btn.dataset.addSem);
        });
      });
    }

    const startSemSel = document.getElementById('lp-start-semester');
    if (startSemSel) {
      startSemSel.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile(collectProfilePatch());
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã đặt học kỳ bắt đầu từ ${startSemSel.value}`, 'success');
          renderRoadmap();
        }
      });
    }

    const addExtraBtn = document.getElementById('btn-add-extra-term');
    if (addExtraBtn) {
      addExtraBtn.addEventListener('click', () => {
        const sel = document.getElementById('add-extra-sem-select');
        if (sel && sel.value) addSemesterByLabel(sel.value);
      });
    }

    const resetBtn = document.getElementById('btn-reset-roadmap');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        if (!window.confirm('Đặt lại tất cả các môn tự ghim và bố cục lộ trình về mặc định?')) return;
        const res = await window.mybk.plannerUpdateRoadmapRules({ resetLayout: true });
        if (res && res.ok) {
          ui.data = res.data;
          ui.movingCourseCode = '';
          showToast('Đã đặt lại bố cục lộ trình', 'info');
          renderRoadmap();
        }
      });
    }

    dom.content.querySelectorAll('.btn-remove-sem').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateRoadmapRules({ removeSemester: btn.dataset.sem });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã xóa ${btn.dataset.sem}`, 'info');
          renderRoadmap();
        }
      });
    });

    dom.content.querySelectorAll('.btn-dock-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.dockTab = btn.dataset.dockTab;
        renderRoadmap();
      });
    });

    const saveLpBtn = document.getElementById('btn-save-learning-profile');
    if (saveLpBtn) {
      saveLpBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile(collectProfilePatch());
        if (res && res.ok) {
          ui.data = res.data;
          ui.roadmapDrawer = '';
          showToast('Đã lưu cấu hình lộ trình', 'success');
          renderRoadmap();
        }
      });
    }

    dom.content.querySelectorAll('.btn-pin-course').forEach((chip) => {
      chip.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', chip.dataset.code);
        chip.classList.add('dragging');
      });
      chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
      chip.addEventListener('click', () => {
        ui.movingCourseCode = ui.movingCourseCode === chip.dataset.code ? '' : chip.dataset.code;
        renderRoadmap();
      });
    });

    dom.content.querySelectorAll('.roadmap-sem-card[data-drop-sem]').forEach((card) => {
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drop-hover');
      });
      card.addEventListener('dragleave', (e) => {
        if (!card.contains(e.relatedTarget)) {
          card.classList.remove('drop-hover');
        }
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drop-hover');
        const code = e.dataTransfer.getData('text/plain');
        const targetSem = card.dataset.dropSem;
        if (code && targetSem) {
          moveCourseToSemester(code, targetSem);
        }
      });
    });

    const dockCard = document.getElementById('roadmap-course-dock');
    if (dockCard) {
      dockCard.addEventListener('dragover', (e) => {
        e.preventDefault();
        dockCard.classList.add('drop-hover');
      });
      dockCard.addEventListener('dragleave', (e) => {
        if (!dockCard.contains(e.relatedTarget)) {
          dockCard.classList.remove('drop-hover');
        }
      });
      dockCard.addEventListener('drop', (e) => {
        e.preventDefault();
        dockCard.classList.remove('drop-hover');
        const code = e.dataTransfer.getData('text/plain');
        if (code) unscheduleCourseToDock(code);
      });
    }

    const btnConfirmMove = document.getElementById('btn-confirm-quick-move');
    if (btnConfirmMove) {
      btnConfirmMove.addEventListener('click', () => {
        const sem = document.getElementById('quick-move-sem-sel').value;
        moveCourseToSemester(ui.movingCourseCode, sem);
      });
    }
    const btnUnschedMove = document.getElementById('btn-unschedule-quick-move');
    if (btnUnschedMove) {
      btnUnschedMove.addEventListener('click', () => unscheduleCourseToDock(ui.movingCourseCode));
    }
    const btnUnpinMove = document.getElementById('btn-unpin-quick-move');
    if (btnUnpinMove) {
      btnUnpinMove.addEventListener('click', () => moveCourseToSemester(ui.movingCourseCode, ''));
    }
    const btnCancelMove = document.getElementById('btn-cancel-quick-move');
    if (btnCancelMove) {
      btnCancelMove.addEventListener('click', () => {
        ui.movingCourseCode = '';
        renderRoadmap();
      });
    }

    const addCustomBtn = document.getElementById('btn-add-custom-course');
    if (addCustomBtn) {
      addCustomBtn.addEventListener('click', async () => {
        const code = document.getElementById('custom-course-code').value.trim();
        const name = document.getElementById('custom-course-name').value.trim();
        const credits = Number(document.getElementById('custom-course-tc').value);
        const targetSemester = document.getElementById('custom-course-sem').value.trim();
        if (!code) {
          showToast('Vui lòng nhập mã môn học.', 'warning');
          return;
        }
        const res = await window.mybk.plannerAddCustomCourse({ code, name: name || code, credits, targetSemester });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã thêm môn ${code.toUpperCase()}`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể thêm môn.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('.btn-del-custom-course').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerRemoveCustomCourse(btn.dataset.code);
        if (res && res.ok) {
          ui.data = res.data;
          renderRoadmap();
        }
      });
    });

    bindRoadmapStickyHeaderEvents(mapModel);
  }

  // --- TAB 4: XẾP LỊCH ĐKMH ---
  function renderTimetableGrid(slots) {
    const days = [2, 3, 4, 5, 6, 7];
    const dayLabels = { 2: 'Thứ 2', 3: 'Thứ 3', 4: 'Thứ 4', 5: 'Thứ 5', 6: 'Thứ 6', 7: 'Thứ 7' };
    const maxUsed = Math.max(14, ...(slots || []).map((s) => Number(s.endPeriod) || 14));
    const maxPeriod = Math.min(16, maxUsed);
    return `
      <div class="tt-grid">
        <div class="tt-head">Tiết</div>
        ${days.map((d) => `<div class="tt-head">${dayLabels[d]}</div>`).join('')}
        ${Array.from({ length: maxPeriod }, (_, i) => i + 1).map((p) => `
          <div class="tt-period">T${p}</div>
          ${days.map((d) => {
            const hit = (slots || []).find((s) => Number(s.day) === d && p >= Number(s.startPeriod) && p <= Number(s.endPeriod));
            if (!hit) return '<div class="tt-cell"></div>';
            const clr = colorForCourse(hit.courseCode);
            const tip = `${hit.courseCode}${hit.courseName || hit.name ? ` — ${hit.courseName || hit.name}` : ''}${hit.group ? ` (${hit.group})` : ''}${hit.room ? ` · ${hit.room}` : ''} · T${hit.startPeriod}–T${hit.endPeriod}`;
            if (p === Number(hit.startPeriod)) {
              return `<div class="tt-cell filled" style="background:${clr.bg};border-left:3px solid ${clr.border};color:${clr.text};" title="${esc(tip)}"><strong>${esc(hit.courseCode)}</strong><span>${esc(hit.group || '')} ${esc(hit.room || '')}</span></div>`;
            }
            return `<div class="tt-cell filled cont" style="background:${clr.bg};border-left:3px solid ${clr.border};" title="${esc(tip)}"></div>`;
          }).join('')}
        `).join('')}
      </div>
    `;
  }

  function renderDkmh() {
    const { state, personalizedPlan } = ui.data;
    const sections = state.dkmhSections || [];
    const savedPlans = Array.isArray(state.dkmhPlans) ? state.dkmhPlans : [];
    const uniqueCodes = Array.from(new Set(sections.map((s) => s.courseCode).filter(Boolean)));
    if (ui.dkmhTargets.length === 0 && uniqueCodes.length > 0) {
      ui.dkmhTargets = uniqueCodes.slice(0, 6);
    }

    // Build clickable picker list from synced ĐKMH + next roadmap term
    const nextTermCodes =
      personalizedPlan && Array.isArray(personalizedPlan.semesters) && personalizedPlan.semesters[0]
        ? (personalizedPlan.semesters[0].courseDetails || []).map((c) => c.code)
        : [];
    const pickerCodes = Array.from(new Set([...uniqueCodes, ...nextTermCodes])).slice(0, 24);
    const targetSet = new Set(ui.dkmhTargets.map((c) => String(c).toUpperCase()));

    const opts = (ui.dkmhResult && ui.dkmhResult.options) || [];
    const activeOpt = opts[ui.dkmhActiveOptionIdx] || opts[0] || null;
    const resultWarnings = (ui.dkmhResult && Array.isArray(ui.dkmhResult.warnings)) ? ui.dkmhResult.warnings : [];
    const unscheduled = (ui.dkmhResult && Array.isArray(ui.dkmhResult.unscheduled)) ? ui.dkmhResult.unscheduled : [];
    const conflicts = (ui.dkmhResult && Array.isArray(ui.dkmhResult.conflicts)) ? ui.dkmhResult.conflicts : [];
    const freeDays = (activeOpt && Array.isArray(activeOpt.freeDays)) ? activeOpt.freeDays : [];

    dom.content.innerHTML = `
      <div class="planner-card">
        <div class="planner-card-head">
          <h3>🗓️ Bộ xếp Thời khóa biểu ĐKMH (${sections.length} nhóm lớp mở)</h3>
          <div class="planner-btn-row">
            <button type="button" class="secondary-btn small-btn" id="btn-sync-dkmh-quick">🔄 Đồng bộ ĐKMH</button>
            <button type="button" class="primary-btn small-btn" id="btn-build-dkmh">⚡ Xếp 2–3 phương án TKB</button>
          </div>
        </div>
        <div class="planner-pref-row">
          <label><input type="checkbox" id="pref-p1" ${ui.dkmhPrefs.avoidPeriod1 ? 'checked' : ''} /> Né tiết 1 (6h sáng)</label>
          <label><input type="checkbox" id="pref-sat" ${ui.dkmhPrefs.avoidSaturday ? 'checked' : ''} /> Né Thứ 7</label>
          <label><input type="checkbox" id="pref-compact" ${ui.dkmhPrefs.compactDays ? 'checked' : ''} /> Gom buổi trống ngày</label>
          <select id="pref-campus" class="split-select">
            <option value="ANY" ${ui.dkmhPrefs.preferredCampus === 'ANY' ? 'selected' : ''}>Cơ sở: Bất kỳ</option>
            <option value="CS1" ${ui.dkmhPrefs.preferredCampus === 'CS1' ? 'selected' : ''}>Ưu tiên CS1 (LTK)</option>
            <option value="CS2" ${ui.dkmhPrefs.preferredCampus === 'CS2' ? 'selected' : ''}>Ưu tiên CS2 (Dĩ An)</option>
          </select>
        </div>
        <input type="text" id="dkmh-target-input" class="planner-text-input" style="margin-top:8px;width:100%;" value="${esc(ui.dkmhTargets.join(', '))}" placeholder="Mã môn muốn xếp lịch (VD: EE3201, EE3203, EE3205) — bấm chip bên dưới để chọn nhanh" />
        ${pickerCodes.length > 0 ? `
          <div class="dkmh-picker-row">
            ${pickerCodes.map((code) => `
              <button type="button" class="dkmh-picker-chip ${targetSet.has(code) ? 'active' : ''}" data-pick-code="${esc(code)}">
                ${targetSet.has(code) ? '✓ ' : '+ '}${esc(code)}
              </button>`).join('')}
          </div>` : ''}
      </div>

      ${(resultWarnings.length > 0 || unscheduled.length > 0 || conflicts.length > 0) ? `
        <div class="planner-warn-banner" style="margin-bottom:10px;">
          ${resultWarnings.map((w) => `<div>⚠️ ${esc(w)}</div>`).join('')}
          ${unscheduled.length ? `<div>ℹ️ Chưa có nhóm lớp mở: <strong>${unscheduled.map((c) => esc(c)).join(', ')}</strong></div>` : ''}
          ${conflicts.length ? `<div>⛔ Xung đột lịch không thể xếp chung: ${conflicts.map((c) => esc(typeof c === 'string' ? c : (c.message || c.code || ''))).join(' · ')}</div>` : ''}
        </div>` : ''}

      ${activeOpt ? `
        <div class="planner-card">
          <div class="planner-card-head">
            <div class="planner-btn-row">
              ${opts.map((o, idx) => `<button type="button" class="semester-pill${idx === ui.dkmhActiveOptionIdx ? ' active' : ''} btn-pick-opt" data-idx="${idx}">Phương án ${o.rank} (${o.totalCredits} TC · ${o.score}đ)</button>`).join('')}
            </div>
            <div class="planner-btn-row">
              <button type="button" class="secondary-btn small-btn" id="btn-save-dkmh-plan">💾 Lưu phương án</button>
              <button type="button" class="secondary-btn small-btn" id="btn-copy-dkmh">📋 Copy mã lớp</button>
              <button type="button" class="secondary-btn small-btn" id="btn-highlight-dkmh">🎨 Highlight ĐKMH</button>
              <button type="button" class="secondary-btn small-btn" id="btn-ai-dkmh">✨ AI nhận xét</button>
            </div>
          </div>
          ${freeDays.length ? `<div class="muted" style="font-size:12px;margin-bottom:8px;">🌿 Ngày trống lịch: <strong>${freeDays.map((d) => `Thứ ${d}`).join(', ')}</strong></div>` : ''}
          ${ui.dkmhAiAdvice ? `
            <div class="planner-warn-banner" style="margin-bottom:10px;">
              <div>✨ <strong>AI cố vấn:</strong> ${esc(ui.dkmhAiAdvice.commentary || '')}</div>
              ${Array.isArray(ui.dkmhAiAdvice.tips) && ui.dkmhAiAdvice.tips.length ? `<ul class="planner-insights-list" style="margin-top:6px;">${ui.dkmhAiAdvice.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
            </div>` : ''}
          ${renderTimetableGrid(activeOpt.slots)}
        </div>` : '<div class="planner-card"><p class="muted">Mở cổng ĐKMH (hoặc dán danh sách nhóm lớp ở tab Tổng quan), chọn sở thích rồi bấm <strong>⚡ Xếp 2–3 phương án TKB</strong>.</p></div>'}

      ${savedPlans.length > 0 ? `
        <div class="planner-card" style="margin-top:12px;">
          <div class="planner-card-head">
            <h3>💾 Phương án ĐKMH đã lưu (${savedPlans.length})</h3>
          </div>
          <div class="clean-list">
            ${savedPlans.map((p) => `
              <div class="clean-list-row">
                <div class="clean-list-main">
                  <strong>${esc(p.name || 'Phương án ĐKMH')}</strong>
                  <span class="muted">· ${p.totalCredits || 0} TC · ${(p.courses || []).map((c) => `${esc(c.courseCode)}(${esc(c.group || '')})`).join(', ')}</span>
                </div>
                <div class="planner-btn-row">
                  <button type="button" class="secondary-btn small-btn btn-load-dkmh-plan" data-plan-id="${esc(p.id)}">Xem</button>
                  <button type="button" class="danger-ghost-btn small-btn btn-del-dkmh-plan" data-plan-id="${esc(p.id)}">Xóa</button>
                </div>
              </div>`).join('')}
          </div>
        </div>` : ''}
    `;

    const captureDkmhInputs = () => {
      const p1 = document.getElementById('pref-p1');
      const sat = document.getElementById('pref-sat');
      const cmp = document.getElementById('pref-compact');
      const campus = document.getElementById('pref-campus');
      const inp = document.getElementById('dkmh-target-input');
      if (p1) ui.dkmhPrefs.avoidPeriod1 = p1.checked;
      if (sat) ui.dkmhPrefs.avoidSaturday = sat.checked;
      if (cmp) ui.dkmhPrefs.compactDays = cmp.checked;
      if (campus) ui.dkmhPrefs.preferredCampus = campus.value;
      if (inp) {
        ui.dkmhTargets = inp.value.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
      }
    };

    const syncBtn = document.getElementById('btn-sync-dkmh-quick');
    if (syncBtn) syncBtn.addEventListener('click', () => triggerSync('dkmh'));

    dom.content.querySelectorAll('.dkmh-picker-chip[data-pick-code]').forEach((chip) => {
      chip.addEventListener('click', () => {
        captureDkmhInputs();
        const code = chip.dataset.pickCode.toUpperCase();
        const set = new Set(ui.dkmhTargets);
        if (set.has(code)) set.delete(code);
        else set.add(code);
        ui.dkmhTargets = Array.from(set);
        renderDkmh();
      });
    });

    const buildBtn = document.getElementById('btn-build-dkmh');
    if (buildBtn) {
      buildBtn.addEventListener('click', async () => {
        captureDkmhInputs();
        const res = await window.mybk.plannerBuildDkmhSchedules({
          targetCourses: ui.dkmhTargets,
          preferences: ui.dkmhPrefs,
          maxOptions: 3,
        });
        if (res && res.ok && res.result) {
          ui.dkmhResult = res.result;
          ui.dkmhActiveOptionIdx = 0;
          ui.dkmhAiAdvice = null;
          if (res.result.options.length > 0) {
            showToast(`Đã tìm thấy ${res.result.options.length} phương án TKB không trùng lịch!`, 'success');
          } else {
            showToast('Không xếp được phương án nào không trùng lịch — xem cảnh báo bên dưới.', 'warning');
          }
          renderDkmh();
        } else {
          showToast((res && res.error) || 'Chưa có đủ dữ liệu nhóm lớp mở để xếp lịch.', 'warning');
        }
      });
    }

    dom.content.querySelectorAll('.btn-pick-opt').forEach((b) => {
      b.addEventListener('click', () => {
        captureDkmhInputs();
        ui.dkmhActiveOptionIdx = Number(b.dataset.idx);
        renderDkmh();
      });
    });

    const savePlanBtn = document.getElementById('btn-save-dkmh-plan');
    if (savePlanBtn && activeOpt) {
      savePlanBtn.addEventListener('click', async () => {
        captureDkmhInputs();
        const res = await window.mybk.plannerSaveDkmhPlan({
          name: `Phương án ${activeOpt.rank} (${activeOpt.totalCredits} TC · ${new Date().toLocaleDateString('vi-VN')})`,
          totalCredits: activeOpt.totalCredits,
          score: activeOpt.score,
          courses: activeOpt.courses || [],
          slots: activeOpt.slots || [],
          highlights: activeOpt.highlights || [],
          freeDays: activeOpt.freeDays || [],
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã lưu phương án ĐKMH!', 'success');
          renderDkmh();
        }
      });
    }

    dom.content.querySelectorAll('.btn-load-dkmh-plan').forEach((btn) => {
      btn.addEventListener('click', () => {
        captureDkmhInputs();
        const found = savedPlans.find((p) => p.id === btn.dataset.planId);
        if (!found) return;
        ui.dkmhResult = {
          options: [{ rank: 1, totalCredits: found.totalCredits || 0, score: found.score || 100, courses: found.courses || [], slots: found.slots || [], highlights: found.highlights || [], freeDays: found.freeDays || [] }],
          warnings: [],
          unscheduled: [],
          conflicts: [],
        };
        ui.dkmhActiveOptionIdx = 0;
        ui.dkmhAiAdvice = null;
        renderDkmh();
        showToast(`Đang xem: ${found.name}`, 'info');
      });
    });

    dom.content.querySelectorAll('.btn-del-dkmh-plan').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerDeleteDkmhPlan(btn.dataset.planId);
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã xóa phương án đã lưu.', 'info');
          renderDkmh();
        }
      });
    });

    const copyBtn = document.getElementById('btn-copy-dkmh');
    if (copyBtn && activeOpt) {
      copyBtn.addEventListener('click', async () => {
        const text = activeOpt.courses.map((c) => `${c.courseCode} - ${c.group}`).join('\n');
        await navigator.clipboard.writeText(text);
        showToast('Đã copy danh sách mã môn & nhóm lớp!', 'success');
      });
    }

    const hlBtn = document.getElementById('btn-highlight-dkmh');
    if (hlBtn && activeOpt) {
      hlBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerHighlightDkmh(activeOpt.highlights || []);
        if (res.ok && res.applied > 0) {
          showToast('Đã tô sáng gợi ý trực tiếp trên bảng ĐKMH!', 'success');
        } else {
          showToast('Hãy mở cổng ĐKMH trước (hoặc dùng Split View) để thấy gợi ý tô sáng.', 'info');
        }
      });
    }

    const aiBtn = document.getElementById('btn-ai-dkmh');
    if (aiBtn && opts.length > 0) {
      aiBtn.addEventListener('click', async () => {
        captureDkmhInputs();
        aiBtn.disabled = true;
        aiBtn.textContent = '✨ Đang phân tích...';
        const res = await window.mybk.plannerAnalyzeDkmh({ options: opts, preferences: ui.dkmhPrefs });
        if (res && res.ok) {
          ui.dkmhAiAdvice = res.advice;
          renderDkmh();
        } else {
          aiBtn.disabled = false;
          aiBtn.textContent = '✨ AI nhận xét';
          showToast((res && res.error) || 'Không thể phân tích AI.', 'error');
        }
      });
    }
  }

  // --- TAB 5: NHẮC NHỞ & ĐIỆN THOẠI ---
  function renderReminders() {
    const { state, telegram } = ui.data;
    const rs = state.reminderSettings || {};
    const qh = rs.quietHours || { enabled: true, start: '23:00', end: '06:30' };
    const ntfy = rs.ntfy || { enabled: false, serverUrl: 'https://ntfy.sh', topic: '' };
    const tg = rs.telegram || { enabled: false };
    const reminders = state.reminders || [];
    const tgConfigured = Boolean(telegram && telegram.configured);

    dom.content.innerHTML = `
      <div class="planner-two-col">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>📱 Thông báo về Điện thoại (ntfy.sh & Telegram)</h3>
            <div class="planner-btn-row">
              <button type="button" class="secondary-btn small-btn" id="btn-save-rem-settings">💾 Lưu cấu hình</button>
              <button type="button" class="primary-btn small-btn" id="btn-test-mobile">🔔 Gửi thử</button>
            </div>
          </div>

          <div class="planner-form-stack">
            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-quiet-en" ${qh.enabled !== false ? 'checked' : ''} /> Giờ yên tĩnh ban đêm (vẫn báo deadline gấp &lt;3h)</label>
              <div class="planner-manual-row" style="margin-top:6px;align-items:center;">
                <span class="muted" style="font-size:12px;">Từ</span>
                <input type="time" id="rem-quiet-start" class="split-select" value="${esc(qh.start || '23:00')}" />
                <span class="muted" style="font-size:12px;">đến</span>
                <input type="time" id="rem-quiet-end" class="split-select" value="${esc(qh.end || '06:30')}" />
              </div>
            </div>

            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-ntfy-en" ${ntfy.enabled ? 'checked' : ''} /> <strong>ntfy.sh</strong> (Nhanh — cài app ntfy trên Android/iOS)</label>
              <div class="planner-manual-row" style="margin-top:6px;">
                <input type="text" id="rem-ntfy-topic" class="planner-text-input" value="${esc(ntfy.topic || '')}" placeholder="Tên kênh bí mật (VD: mybk-tkvm-2026)" />
              </div>
            </div>

            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-tg-en" ${tg.enabled ? 'checked' : ''} /> <strong>Telegram Bot</strong> (Mã hóa DPAPI · ${tgConfigured ? `Đã lưu Chat ${esc(telegram.chatId)}` : 'Chưa cài'})</label>
              <div class="planner-manual-row" style="margin-top:6px;">
                <input type="password" id="rem-tg-token" class="planner-text-input" placeholder="${tgConfigured ? '•••••••• (nhập mới để đổi)' : 'Bot Token từ @BotFather'}" />
                <input type="text" id="rem-tg-chat" class="planner-text-input" value="${esc((telegram && telegram.chatId) || '')}" placeholder="Chat ID" />
                <button type="button" class="secondary-btn small-btn" id="btn-save-tg">Lưu Bot</button>
                ${tgConfigured ? '<button type="button" class="danger-ghost-btn small-btn" id="btn-clear-tg">Ngắt kết nối</button>' : ''}
              </div>
            </div>
          </div>
        </div>

        <div class="planner-card">
          <div class="planner-card-head">
            <h3>🔔 Nhắc nhở cá nhân</h3>
          </div>
          <div class="planner-manual-row" style="margin-bottom:10px;">
            <input type="text" id="new-rem-title" class="planner-text-input" placeholder="Nội dung nhắc nhở..." />
            <input type="datetime-local" id="new-rem-time" class="split-select" />
            <button type="button" class="primary-btn small-btn" id="btn-add-rem">Thêm</button>
          </div>
          ${reminders.length === 0
            ? '<p class="muted">Chưa có nhắc nhở riêng. Các deadline BK-LMS (3 ngày / 24h / 3h), đợt ĐKMH và lịch thi được nhắc tự động.</p>'
            : `<div class="planner-list">${reminders.map((r) => `
                <div class="planner-list-row">
                  <div>
                    <strong>${esc(r.title)}</strong>
                    <div class="muted">${formatDateShort(r.remindAt)}</div>
                  </div>
                  <button type="button" class="danger-ghost-btn small-btn btn-del-rem" data-id="${esc(r.id)}">Xóa</button>
                </div>`).join('')}</div>`}
        </div>
      </div>
    `;

    const saveRemBtn = document.getElementById('btn-save-rem-settings');
    if (saveRemBtn) {
      saveRemBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateReminderSettings({
          quietHours: {
            enabled: document.getElementById('rem-quiet-en').checked,
            start: document.getElementById('rem-quiet-start').value || qh.start || '23:00',
            end: document.getElementById('rem-quiet-end').value || qh.end || '06:30',
          },
          ntfy: {
            enabled: document.getElementById('rem-ntfy-en').checked,
            serverUrl: ntfy.serverUrl || 'https://ntfy.sh',
            topic: document.getElementById('rem-ntfy-topic').value.trim(),
          },
          telegram: { enabled: document.getElementById('rem-tg-en').checked },
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã lưu cài đặt nhắc nhở!', 'success');
        } else {
          showToast((res && res.error) || 'Không thể lưu cấu hình nhắc nhở.', 'error');
        }
      });
    }

    const saveTgBtn = document.getElementById('btn-save-tg');
    if (saveTgBtn) {
      saveTgBtn.addEventListener('click', async () => {
        const botToken = document.getElementById('rem-tg-token').value.trim();
        const chatId = document.getElementById('rem-tg-chat').value.trim();
        if (!botToken || !chatId) {
          showToast('Vui lòng nhập đầy đủ Bot Token và Chat ID.', 'warning');
          return;
        }
        const res = await window.mybk.plannerSaveTelegram({ botToken, chatId });
        if (res && res.ok) {
          await window.mybk.plannerUpdateReminderSettings({ telegram: { enabled: true } });
          ui.data = await window.mybk.plannerGetState();
          showToast('Đã mã hóa và lưu Telegram Bot thành công!', 'success');
          renderReminders();
        } else {
          showToast((res && res.error) || 'Không thể lưu Telegram Bot.', 'error');
        }
      });
    }

    const clearTgBtn = document.getElementById('btn-clear-tg');
    if (clearTgBtn) {
      clearTgBtn.addEventListener('click', async () => {
        if (!window.confirm('Ngắt kết nối và xóa cấu hình Telegram Bot đã lưu?')) return;
        const res = await window.mybk.plannerClearTelegram();
        if (res && res.ok) {
          await window.mybk.plannerUpdateReminderSettings({ telegram: { enabled: false } });
          ui.data = await window.mybk.plannerGetState();
          showToast('Đã ngắt kết nối Telegram Bot.', 'info');
          renderReminders();
        }
      });
    }

    const testBtn = document.getElementById('btn-test-mobile');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        testBtn.disabled = true;
        const res = await window.mybk.plannerTestMobilePush('both');
        testBtn.disabled = false;
        if (res && res.ok) {
          showToast('Đã gửi thông báo thử về điện thoại!', 'success');
        } else {
          showToast((res && res.error) || 'Chưa gửi được — hãy kiểm tra lại ntfy topic hoặc Telegram Bot.', 'warning');
        }
      });
    }

    const addRemBtn = document.getElementById('btn-add-rem');
    if (addRemBtn) {
      addRemBtn.addEventListener('click', async () => {
        const title = document.getElementById('new-rem-title').value.trim();
        const remindAt = document.getElementById('new-rem-time').value;
        if (!title || !remindAt) {
          showToast('Nhập nội dung và thời gian nhắc nhở.', 'warning');
          return;
        }
        const dt = new Date(remindAt);
        if (Number.isNaN(dt.getTime())) {
          showToast('Thời gian nhắc nhở không hợp lệ.', 'warning');
          return;
        }
        const res = await window.mybk.plannerUpsertReminder({ title, remindAt: dt.toISOString() });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã thêm nhắc nhở!', 'success');
          renderReminders();
        } else {
          showToast((res && res.error) || 'Không thể thêm nhắc nhở.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('.btn-del-rem').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerDeleteReminder(btn.dataset.id);
        if (res && res.ok) {
          ui.data = res.data;
          renderReminders();
        }
      });
    });
  }

  function closeSyncMenu() {
    if (dom.syncMenuWrap) dom.syncMenuWrap.classList.remove('open');
    if (dom.btnSyncMenu) dom.btnSyncMenu.setAttribute('aria-expanded', 'false');
  }

  function updateSyncWindowButtons(visible, paused) {
    ui.syncWinVisible = Boolean(visible);
    ui.syncPaused = Boolean(paused);
    if (dom.lblToggleSyncWin) {
      dom.lblToggleSyncWin.textContent = ui.syncWinVisible ? 'Ẩn cửa sổ đồng bộ' : 'Xem cửa sổ đồng bộ';
    }
    if (dom.btnCaptureSync) {
      dom.btnCaptureSync.classList.toggle('hidden', !ui.syncWinVisible);
    }
    if (dom.btnPauseSync) {
      dom.btnPauseSync.textContent = ui.syncPaused ? '▶ Tiếp tục tự động' : '⏸ Tạm dừng';
    }
  }

  async function toggleSyncWindow(forceShow) {
    if (typeof window.mybk.plannerToggleSyncWindow !== 'function') return;
    const res = await window.mybk.plannerToggleSyncWindow(forceShow);
    if (res && res.ok) {
      updateSyncWindowButtons(res.visible, ui.syncPaused);
      if (res.visible) {
        showToast('Đã mở cửa sổ đồng bộ — bấm "📥 Đọc trang đang mở" khi tới trang TKB/Bảng điểm.', 'info');
      }
    }
  }

  async function captureCurrentSyncPage() {
    if (typeof window.mybk.plannerCaptureSyncPage !== 'function') return;
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đọc trang đang mở...';
    const res = await window.mybk.plannerCaptureSyncPage();
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đã đọc lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast(res.message || 'Đã đọc dữ liệu từ trang đang mở!', res.extractedCount > 0 ? 'success' : 'warning');
    } else {
      showToast((res && res.error) || 'Không thể đọc trang đang mở.', 'error');
    }
  }

  function renderSyncProgress(p) {
    if (!dom.syncProgress || !p) return;
    dom.syncProgress.classList.toggle('hidden', !p.running);
    if (p.windowVisible !== undefined || p.paused !== undefined) {
      updateSyncWindowButtons(
        p.windowVisible !== undefined ? p.windowVisible : ui.syncWinVisible,
        p.paused !== undefined ? p.paused : ui.syncPaused
      );
    }
    if (dom.syncProgressLabel && p.stepLabel) dom.syncProgressLabel.textContent = p.stepLabel;
    if (dom.syncProgressPct && p.percent !== undefined) dom.syncProgressPct.textContent = `${p.percent || 0}%`;
    if (dom.syncProgressBar && p.percent !== undefined) dom.syncProgressBar.style.width = `${p.percent || 0}%`;
    if (dom.syncPortalPills && p.portalStatus) {
      const labels = { stinfo: 'Thông tin SV', lms: 'BK-LMS', dkmh: 'ĐKMH', analysis: 'Phân tích' };
      const icons = { pending: '⏳', running: '🔄', done: '✅', empty: 'ℹ️', error: '⚠️' };
      dom.syncPortalPills.innerHTML = Object.entries(p.portalStatus)
        .map(([k, st]) => `<span class="planner-pill">${icons[st] || '•'} ${labels[k] || k}</span>`)
        .join('');
    }
    if (dom.btnSyncAll) dom.btnSyncAll.disabled = Boolean(p.running);
    if (dom.btnSyncDeep) dom.btnSyncDeep.disabled = Boolean(p.running);
    if (dom.btnResetSync) dom.btnResetSync.disabled = Boolean(p.running);
  }

  async function triggerResetAndSync(mode = 'quick') {
    if (typeof window.mybk.plannerResetAndSync !== 'function') {
      return triggerSyncAll(mode);
    }
    if (!window.confirm('Xóa toàn bộ dữ liệu điểm/môn/lịch đồng bộ cũ bị lỗi và tải mới 100% từ MyBK & BK-LMS? (Nhắc nhở & phương án ĐKMH đã lưu vẫn được giữ nguyên.)')) {
      return;
    }
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang làm sạch & đồng bộ lại...';
    const res = await window.mybk.plannerResetAndSync({ mode });
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lại lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast('Đã làm sạch dữ liệu cũ và đồng bộ mới 100%!', 'success');
    } else if (res && res.cancelled) {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đã hủy đồng bộ';
      showToast('Đã hủy tiến trình đồng bộ.', 'info');
    } else {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đồng bộ chưa hoàn tất';
      showToast((res && res.error) || 'Không thể làm sạch & đồng bộ lại.', 'error');
    }
  }

  async function triggerSyncAll(mode = 'quick') {
    if (dom.syncBadge) dom.syncBadge.textContent = mode === 'deep' ? 'Đang quét sâu + AI...' : 'Đang đồng bộ nhanh...';
    const res = await window.mybk.plannerSyncAll({ mode });
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast(
        mode === 'deep'
          ? 'Đã đồng bộ sâu toàn bộ MyBK & cập nhật phân tích!'
          : 'Đã đồng bộ nhanh StInfo, BK-LMS & ĐKMH!',
        'success'
      );
    } else if (res && res.cancelled) {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đã hủy đồng bộ';
      showToast('Đã hủy tiến trình đồng bộ.', 'info');
    } else {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đồng bộ chưa hoàn tất';
      showToast((res && res.error) || 'Không thể đồng bộ toàn bộ.', 'error');
    }
  }

  async function triggerSync(portalId = 'all') {
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đồng bộ...';
    const res = await window.mybk.plannerSyncPortal(portalId);
    if (res && res.ok) {
      ui.data = res.data;
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast('Đã đồng bộ dữ liệu từ cổng MyBK!', 'success');
      render();
    }
  }

  function bindEvents() {
    if (dom.tabBar) {
      dom.tabBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.planner-tab-btn');
        if (!btn) return;
        closeSyncMenu();
        setActiveTab(btn.dataset.tab);
        render();
      });
      window.addEventListener('resize', () => {
        if (dom.root && !dom.root.classList.contains('hidden')) {
          updateTabIndicator();
        }
      });
    }

    const syncSelectorBadgeInMenu = async (statusOverride = null) => {
      if (!dom.selectorVersionBadge) return;
      let st = statusOverride;
      if (!st && typeof window.mybk.getSelectorConfigStatus === 'function') {
        try {
          const res = await window.mybk.getSelectorConfigStatus();
          if (res && res.ok) st = res.status;
        } catch {
          // ignore
        }
      }
      if (!st) return;
      const srcMap = { remote: 'online', cache: 'cache', bundled: 'mặc định' };
      dom.selectorVersionBadge.textContent = `${st.configVersion} (${srcMap[st.source] || st.source})`;
    };

    if (dom.btnSyncMenu && dom.syncMenuWrap) {
      dom.btnSyncMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !dom.syncMenuWrap.classList.contains('open');
        dom.syncMenuWrap.classList.toggle('open', willOpen);
        dom.btnSyncMenu.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        if (willOpen) syncSelectorBadgeInMenu();
      });
      document.addEventListener('click', (e) => {
        if (!dom.syncMenuWrap.contains(e.target)) {
          closeSyncMenu();
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeSyncMenu();
      });
    }

    if (dom.btnRefreshSelectors) {
      dom.btnRefreshSelectors.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (typeof window.mybk.refreshSelectorConfig !== 'function') return;
        dom.btnRefreshSelectors.disabled = true;
        try {
          const res = await window.mybk.refreshSelectorConfig();
          if (res && res.status) syncSelectorBadgeInMenu(res.status);
          if (res && res.ok) {
            showToast(`Đã cập nhật Selector Config: ${res.status.configVersion}`, 'success');
          } else {
            showToast((res && res.error) || 'Không thể tải cấu hình Selector từ xa (đang dùng bản cục bộ).', 'warning');
          }
        } finally {
          dom.btnRefreshSelectors.disabled = false;
        }
      });
    }

    if (dom.btnSyncAll) {
      dom.btnSyncAll.addEventListener('click', () => {
        closeSyncMenu();
        triggerSyncAll('quick');
      });
    }
    if (dom.btnSyncDeep) {
      dom.btnSyncDeep.addEventListener('click', () => {
        closeSyncMenu();
        triggerSyncAll('deep');
      });
    }
    if (dom.btnResetSync) {
      dom.btnResetSync.addEventListener('click', () => {
        closeSyncMenu();
        triggerResetAndSync('quick');
      });
    }
    if (dom.btnToggleSyncWin) {
      dom.btnToggleSyncWin.addEventListener('click', () => {
        closeSyncMenu();
        toggleSyncWindow();
      });
    }
    if (dom.btnOpenManual) {
      dom.btnOpenManual.addEventListener('click', () => {
        closeSyncMenu();
        ui.activeTab = 'overview';
        ui.overviewPanel = 'manual';
        render();
      });
    }
    if (dom.chkMenuAutoSync) {
      dom.chkMenuAutoSync.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile({
          autoSyncOnStartup: dom.chkMenuAutoSync.checked,
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(
            dom.chkMenuAutoSync.checked ? 'Đã bật tự đồng bộ khi mở app' : 'Đã tắt tự đồng bộ khi mở app',
            'info'
          );
        }
      });
    }
    if (dom.btnCaptureSync) {
      dom.btnCaptureSync.addEventListener('click', () => captureCurrentSyncPage());
    }
    if (dom.btnCaptureSyncInline) {
      dom.btnCaptureSyncInline.addEventListener('click', () => captureCurrentSyncPage());
    }
    if (dom.btnPauseSync) {
      dom.btnPauseSync.addEventListener('click', async () => {
        if (typeof window.mybk.plannerSetSyncPaused !== 'function') return;
        const res = await window.mybk.plannerSetSyncPaused(!ui.syncPaused);
        if (res && res.ok) {
          updateSyncWindowButtons(ui.syncWinVisible, res.paused);
        }
      });
    }
    if (dom.btnCancelSync) {
      dom.btnCancelSync.addEventListener('click', () => {
        window.mybk.plannerCancelSync();
      });
    }
    if (dom.btnAiExtract) {
      dom.btnAiExtract.addEventListener('click', async () => {
        closeSyncMenu();
        dom.btnAiExtract.disabled = true;
        const res = await window.mybk.plannerAiExtractCurrentPage();
        dom.btnAiExtract.disabled = false;
        if (res.ok) {
          ui.data = res.data;
          showToast('AI đã đọc xong dữ liệu từ trang MyBK hiện tại!', 'success');
          render();
        } else {
          showToast(res.error || 'AI không thể đọc trang hiện tại.', 'error');
        }
      });
    }
    if (dom.btnExportIcs) {
      dom.btnExportIcs.addEventListener('click', async () => {
        closeSyncMenu();
        const opts = (ui.dkmhResult && ui.dkmhResult.options) || [];
        const activeOpt = opts[ui.dkmhActiveOptionIdx];
        const res = await window.mybk.plannerExportIcs({
          timetable: activeOpt ? activeOpt.slots : undefined,
        });
        if (res && res.ok) {
          showToast('Đã xuất lịch sang file .ics!', 'success');
        }
      });
    }

    window.mybk.onPlannerUpdated((payload) => {
      ui.data = payload;
      if (dom.root && !dom.root.classList.contains('hidden')) {
        render();
      }
    });
    window.mybk.onPlannerSyncStatus((st) => {
      if (!dom.syncBadge || !st) return;
      if (st.state === 'syncing') dom.syncBadge.textContent = `Đang đọc ${st.portalId}...`;
      else if (st.state === 'done') dom.syncBadge.textContent = `Đã đồng bộ ${st.portalId}`;
    });
    if (typeof window.mybk.onPlannerSyncProgress === 'function') {
      window.mybk.onPlannerSyncProgress((p) => renderSyncProgress(p));
    }
    if (typeof window.mybk.onSelectorStatusChanged === 'function') {
      window.mybk.onSelectorStatusChanged((st) => syncSelectorBadgeInMenu(st));
    }
    if (typeof window.mybk.onCourseMaterialsUpdated === 'function') {
      window.mybk.onCourseMaterialsUpdated((payload) => {
        if (payload && payload.courses && typeof payload.courses === 'object') {
          ui.courseHub.courses = payload.courses;
          if (payload.activeCourseCode) {
            ui.courseHub.selectedCode = payload.activeCourseCode;
          }
          if (dom.root && !dom.root.classList.contains('hidden') && ui.activeTab === 'coursehub') {
            renderCourseHub();
          }
        }
      });
    }
    if (typeof window.mybk.onCourseHubScanProgress === 'function') {
      window.mybk.onCourseHubScanProgress((prog) => {
        ui.courseHub.scanProgress = prog || null;
        if (dom.root && !dom.root.classList.contains('hidden') && ui.activeTab === 'coursehub') {
          const banner = document.getElementById('coursehub-scan-progress');
          if (!prog && banner) {
            banner.remove();
          } else if (prog && banner) {
            const info = formatCourseHubProgress(prog);
            if (info.isBatch && !banner.querySelector('#btn-ch-cancel-batch')) {
              renderCourseHub();
              return;
            }
            const span = banner.querySelector('.ch-prog-top span');
            const strong = banner.querySelector('.ch-prog-top strong');
            const bar = banner.querySelector('.stat-bar span');
            if (span) span.textContent = info.label;
            if (strong) strong.textContent = `${info.pct}%`;
            if (bar) bar.style.width = `${Math.max(8, info.pct)}%`;
          } else if (prog) {
            renderCourseHub();
          }
        }
      });
    }
    syncSelectorBadgeInMenu();
  }

  function setVisible(visible) {
    if (!dom.root) return;
    dom.root.classList.toggle('hidden', !visible);
    if (visible) {
      refresh();
    }
  }

  function openTab(tabId, panelKey = null) {
    if (tabId && ['overview', 'coursehub', 'roadmap', 'dkmh', 'reminders'].includes(tabId)) {
      setActiveTab(tabId);
    } else if (tabId === 'courses') {
      setActiveTab('coursehub');
    }
    if (ui.activeTab === 'coursehub' && panelKey) {
      ui.courseHub.selectedCode = String(panelKey).trim().toUpperCase();
    } else if (ui.activeTab === 'roadmap' && (panelKey === 'map' || panelKey === 'board')) {
      ui.roadmapView = panelKey;
    } else if (panelKey) {
      ui.overviewPanel = panelKey === 'schedule' ? 'timetable' : (panelKey === 'gpa' ? '' : panelKey);
    }
    if (ui.data) render();
    else refresh();
  }

  bindEvents();

  return {
    refresh,
    setVisible,
    openTab,
    triggerSync: (mode = 'quick') => triggerSyncAll(mode),
    scanCurrentLmsCourse: () => triggerScanCurrentLmsCourse(),
    scanAllCurrentLmsCourses: () => triggerScanAllCurrentLmsCourses(),
  };
};
