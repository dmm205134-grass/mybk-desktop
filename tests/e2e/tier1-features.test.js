'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  loadModule,
  readProjectFile,
  makeTempDir,
  createMockSafeStorage,
  createGeminiMockFetch,
  normalizeCareerTracks,
  normalizeSemesters,
  createMockDomSandbox,
  snapshotRowCellChildCounts,
  isRowVisuallyMarked,
  makeDkmhSectionsFixture,
} = require('./helpers');

// F1: Full TKVM K2024 Curriculum & Graph
test('T1-F1: curriculum-data exposes TKVM K2024 132-TC graph, elective quotas, 0-TC courses, and 4 career tracks', () => {
  const curriculum = loadModule('src/main/curriculum-data');

  assert.equal(curriculum.CURRICULUM_META.majorCode, 'TKVM');
  assert.equal(curriculum.CURRICULUM_META.cohort, 'K2024');
  assert.equal(curriculum.CURRICULUM_META.totalRequiredCredits, 132);
  assert.equal(curriculum.CURRICULUM_META.source, '2024_DD_TKVM.pdf');

  const semesters = normalizeSemesters(curriculum.SEMESTERS);
  for (const sem of ['HK1', 'HK2', 'HK3', 'HK4', 'HK5', 'HK6', 'HK7', 'HK8', 'ELECTIVE']) {
    assert.ok(semesters.includes(sem), `Expected SEMESTERS to include ${sem}`);
  }

  const tracks = normalizeCareerTracks(curriculum.CAREER_TRACKS);
  for (const trackId of ['balanced', 'digital_rtl_soc', 'analog_rf', 'verification_embedded']) {
    assert.ok(tracks[trackId], `Expected CAREER_TRACKS to include ${trackId}`);
  }

  const rules = curriculum.ELECTIVE_RULES;
  assert.equal(rules.groupA.requiredCredits, 9);
  assert.equal(rules.groupB.requiredCredits, 3);
  assert.equal(rules.groupC.requiredCredits, 3);
  assert.equal(rules.free.requiredCredits, 9);

  assert.ok(Array.isArray(curriculum.COURSES));
  assert.ok(curriculum.COURSES.length >= 57, `Expected >=57 TKVM K2024 courses, got ${curriculum.COURSES.length}`);

  const codes = new Set(curriculum.COURSES.map((c) => c.code));
  for (const mustHave of ['MT1003', 'EE1009', 'EE2033', 'EE3201', 'EE3211', 'EE4345', 'EE4349', 'MI1003']) {
    assert.ok(codes.has(mustHave), `Expected COURSES to include ${mustHave}`);
  }

  const mi1003 = curriculum.getCourseByCode('MI1003');
  assert.ok(mi1003);
  assert.equal(mi1003.credits, 0);

  const hasPeZeroCredit = curriculum.COURSES.some((c) => /^PE10/i.test(c.code) && c.credits === 0);
  assert.ok(hasPeZeroCredit, 'Expected at least one 0-credit PE10xx course');

  const hasPrereqs = curriculum.COURSES.some(
    (c) => Array.isArray(c.prerequisites) && c.prerequisites.some((p) => ['TQ', 'SHT', 'KN'].includes(p.type))
  );
  assert.ok(hasPrereqs, 'Expected courses with TQ/SHT/KN prerequisites');
});

// F2: Atomic Academic Store
test('T1-F2: academic-store persists state atomically across reloads and supports all CRUD operations', (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const dir = makeTempDir(t);
  const dbPath = path.join(dir, 'academic-db.json');

  const store = createAcademicStore(dbPath);
  const initial = store.getState();
  assert.ok(initial && typeof initial === 'object');
  assert.ok(initial.courses && typeof initial.courses === 'object');
  assert.ok(Array.isArray(initial.timetable));
  assert.ok(Array.isArray(initial.deadlines));
  assert.ok(Array.isArray(initial.savedPlans));
  assert.ok(Array.isArray(initial.reminders));

  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 8.5, grade4: 3.5, letter: 'B+', semesterTaken: 'HK241' });
  store.saveCourseSummary('EE1009', { overview: 'Kỹ thuật số cơ bản', updatedAt: '2026-12-25T10:00:00Z' });
  store.saveRoadmap({ track: 'digital_rtl_soc', terms: [{ semester: 'HK5', courses: ['EE3201'] }] });

  const savedPlan = store.saveDkmhPlan({
    id: 'plan-1',
    name: 'Phương án gọn thứ 2-4',
    totalCredits: 11,
    courses: ['EE3201', 'EE3203', 'EE3205', 'EE3211'],
  });
  const planId = (savedPlan && savedPlan.id) || 'plan-1';

  const rem = store.upsertReminder({
    id: 'rem-1',
    title: 'Nộp Lab RTL',
    dueAt: '2026-12-28T17:00:00Z',
    category: 'lms',
  });
  const remId = (rem && rem.id) || 'rem-1';

  store.updateReminderSettings({
    enabled: true,
    quietHours: { enabled: true, start: '23:00', end: '06:30' },
    ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 'mybk-test-topic' },
    telegram: { enabled: false },
  });
  store.markAlertFired('lms:rem-1:3d', '2026-12-25T17:00:00Z');
  assert.equal(store.hasAlertFired('lms:rem-1:3d'), true);

  assert.equal(fs.existsSync(dbPath), true, 'academic-db.json must exist on disk');
  assert.equal(fs.existsSync(`${dbPath}.tmp`), false, 'atomic temp file must not linger');

  // Reload from disk in a fresh store instance
  const reloaded = createAcademicStore(dbPath);
  const state = reloaded.getState();
  assert.equal(state.courses.MT1003.status, 'completed');
  assert.equal(state.courses.MT1003.grade10, 8.5);
  assert.ok(state.summaries.EE1009);
  assert.equal(state.roadmap.track, 'digital_rtl_soc');
  assert.ok(state.savedPlans.some((p) => p.id === planId));
  assert.ok(state.reminders.some((r) => r.id === remId));
  assert.equal(reloaded.hasAlertFired('lms:rem-1:3d'), true);
  assert.ok(state.reminderSettings && typeof state.reminderSettings === 'object');
  assert.equal(state.reminderSettings.quietHours.enabled, true);
  assert.equal(state.reminderSettings.quietHours.start, '23:00');
  assert.equal(state.reminderSettings.quietHours.end, '06:30');
  assert.equal(state.reminderSettings.ntfy.topic, 'mybk-test-topic');

  reloaded.deleteDkmhPlan(planId);
  reloaded.deleteReminder(remId);
  const afterDelete = reloaded.getState();
  assert.equal(afterDelete.savedPlans.some((p) => p.id === planId), false);
  assert.equal(afterDelete.reminders.some((r) => r.id === remId), false);
});

// F3: Prerequisite & Bottleneck Analysis
test('T1-F3: curriculum-data evaluates TQ/SHT/KN eligibility and detects capstone bottlenecks', (t) => {
  const curriculum = loadModule('src/main/curriculum-data');
  const { createAcademicStore } = loadModule('src/main/academic-store');

  // Pick a course with TQ prerequisites (must be strictly ineligible when unmet)
  const courseWithTQ = curriculum.COURSES.find(
    (c) => Array.isArray(c.prerequisites) && c.prerequisites.some((p) => p.type === 'TQ')
  );
  assert.ok(courseWithTQ, 'Curriculum must contain courses with TQ prerequisites');

  const blocked = curriculum.evaluateEligibility(courseWithTQ.code, [], []);
  assert.equal(blocked.eligible, false, `Course ${courseWithTQ.code} must be ineligible when TQ prerequisites are unmet`);
  assert.ok(Array.isArray(blocked.blockedByTQ) && blocked.blockedByTQ.length >= 1, 'blockedByTQ must report unmet TQ prerequisites');
  assert.ok(Array.isArray(blocked.missingSHT));
  assert.ok(Array.isArray(blocked.missingKN));

  const allPrereqCodes = courseWithTQ.prerequisites.map((p) => p.code);
  const eligible = curriculum.evaluateEligibility(courseWithTQ.code, allPrereqCodes, []);
  assert.equal(eligible.eligible, true);
  assert.equal(eligible.blockedByTQ.length, 0);

  // Downstream dependents & bottleneck scoring for foundational EE course
  const deps = curriculum.getDownstreamDependents('EE1009');
  assert.ok(Array.isArray(deps.direct));
  assert.ok(Array.isArray(deps.transitive));
  assert.equal(typeof deps.blocksCapstone, 'boolean');
  assert.ok(
    deps.direct.length + deps.transitive.length >= 1,
    'Foundational course EE1009 must have at least 1 direct or transitive dependent'
  );

  const score = curriculum.computeBottleneckScore('EE1009', []);
  assert.equal(typeof score, 'number');
  assert.ok(score > 0, `Foundational course EE1009 must have a positive bottleneck score, got ${score}`);

  // Progress summary & elective group quota accumulation from academic-store
  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));
  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 8.0, grade4: 3.5 });
  store.updateCourseStatus('EE1009', { status: 'in_progress' });

  const groupBElective =
    (curriculum.ELECTIVE_RULES.groupB && Array.isArray(curriculum.ELECTIVE_RULES.groupB.codes) && curriculum.ELECTIVE_RULES.groupB.codes[0]) ||
    'IM1023';
  store.updateCourseStatus(groupBElective, { status: 'completed', grade10: 8.5, grade4: 3.5 });

  const summary = store.computeProgressSummary();
  assert.equal(summary.totalRequired, 132);
  assert.ok(summary.completedCredits > 0);
  assert.ok(summary.inProgressCredits > 0);
  assert.equal(summary.remainingCredits, 132 - summary.completedCredits);
  assert.ok(summary.gpa10 >= 0 && summary.gpa10 <= 10);
  assert.ok(summary.electiveProgress && typeof summary.electiveProgress === 'object');
  const electiveEntries = Object.values(summary.electiveProgress);
  const hasPositiveElective = electiveEntries.some((entry) => {
    if (typeof entry === 'number') return entry > 0;
    if (!entry || typeof entry !== 'object') return false;
    const credits = entry.completedCredits ?? entry.completed ?? entry.earnedCredits ?? entry.earned ?? entry.credits ?? 0;
    return typeof credits === 'number' && credits > 0;
  });
  assert.ok(hasPositiveElective, `Completing elective ${groupBElective} must reflect non-zero electiveProgress`);
  assert.ok(Array.isArray(summary.bottleneckCourses));
});

// F4: Tier-1 MyBK Auto & Manual Portal Sync
test('T1-F4: portal-sync Tier-1 scripts compile with vm.Script and normalizers structure StInfo/LMS/DKMH payloads', () => {
  const portalSync = loadModule('src/main/portal-sync');

  for (const fnName of ['buildStInfoExtractScript', 'buildLmsExtractScript', 'buildDkmhExtractScript']) {
    const script = portalSync[fnName]();
    assert.equal(typeof script, 'string', `${fnName} must return a JS string`);
    assert.ok(script.length > 20);
    assert.doesNotThrow(() => new vm.Script(script), `${fnName} must produce valid JS`);
  }

  const stinfo = portalSync.normalizeStInfoPayload({
    profile: { studentId: '2410001', fullName: 'Nguyễn Văn BK', major: 'TKVM' },
    transcript: [
      { code: 'MT1003', name: 'Giải tích 1', credits: 4, grade10: 8.5, letter: 'B+', semester: 'HK241' },
    ],
    timetable: [
      { courseCode: 'EE3201', group: 'L01', day: 2, startPeriod: 2, endPeriod: 4, room: 'B1-204' },
    ],
    exams: [
      { courseCode: 'EE3201', date: '2027-01-15', time: '07:30', startTime: '07:30', room: 'B4-201' },
    ],
  });
  assert.ok(stinfo && typeof stinfo === 'object');
  const stTranscript = stinfo.transcript || stinfo.courses;
  const stTranscriptCount = Array.isArray(stTranscript)
    ? stTranscript.length
    : stTranscript && typeof stTranscript === 'object'
      ? Object.keys(stTranscript).length
      : 0;
  assert.ok(stTranscriptCount >= 1, 'normalizeStInfoPayload must preserve transcript/courses');
  assert.ok(Array.isArray(stinfo.timetable) && stinfo.timetable.length >= 1, 'normalizeStInfoPayload must preserve timetable');
  assert.ok(Array.isArray(stinfo.exams) && stinfo.exams.length >= 1, 'normalizeStInfoPayload must preserve exams');

  const lms = portalSync.normalizeLmsPayload({
    courses: [{ code: 'EE3201', name: 'Thiết kế Vi mạch số', url: 'https://lms.hcmut.edu.vn/course/view.php?id=101' }],
    deadlines: [{ courseCode: 'EE3201', title: 'Lab 1 Verilog', dueAt: '2026-12-28T23:59:00Z' }],
  });
  assert.ok(lms && typeof lms === 'object');
  const lmsCourses = lms.lmsCourses || lms.courses || [];
  assert.ok(Array.isArray(lmsCourses) && lmsCourses.length >= 1, 'normalizeLmsPayload must preserve courses');
  assert.ok(Array.isArray(lms.deadlines) && lms.deadlines.length >= 1, 'normalizeLmsPayload must preserve deadlines');

  const dkmh = portalSync.normalizeDkmhPayload({
    windows: [{ name: 'Đợt 1 HK252', startAt: '2027-01-05T08:00:00+07:00', endAt: '2027-01-08T17:00:00+07:00' }],
    sections: makeDkmhSectionsFixture(),
  });
  assert.ok(dkmh && typeof dkmh === 'object');
  const dkmhWindows = dkmh.dkmhWindows || dkmh.windows || [];
  const dkmhSections = dkmh.dkmhSections || dkmh.sections || [];
  assert.ok(Array.isArray(dkmhWindows) && dkmhWindows.length >= 1, 'normalizeDkmhPayload must preserve windows');
  assert.ok(Array.isArray(dkmhSections) && dkmhSections.length >= 7, 'normalizeDkmhPayload must preserve all 7 sections');
});

// F5: Tier-2 AI Page Extract & Tier-3 Manual Import
test('T1-F5: portal-sync Tier-2 page text extractor and Tier-3 manual parsers extract transcript & DKMH sections', () => {
  const portalSync = loadModule('src/main/portal-sync');

  const pageScript = portalSync.buildPageTextExtractScript();
  assert.doesNotThrow(() => new vm.Script(pageScript));

  const dom = createMockDomSandbox({
    url: 'https://mybk.hcmut.edu.vn/app/he-thong-quan-ly/sinh-vien/ket-qua-hoc-tap',
    bodyText: 'Bảng điểm sinh viên 2410001 MT1003 Giải tích 1 4 TC 8.5 B+ EE1009 Kỹ thuật số 3 TC 9.0 A',
  });
  const extracted = dom.runScript(pageScript);
  const extractedStr = typeof extracted === 'string' ? extracted : JSON.stringify(extracted);
  assert.ok(extractedStr.includes('MT1003'), 'Page text extractor must capture page text');

  const transcript = portalSync.parseManualTranscriptText(
    'MT1003\tGiải tích 1\t4\t8.5\tB+\nEE1009\tKỹ thuật số\t3\t9.0\tA\n'
  );
  const transcriptList = Array.isArray(transcript) ? transcript : transcript.courses || transcript.transcript || [];
  assert.ok(transcriptList.length >= 2, 'Manual transcript parser must parse pasted HCMUT rows');

  const dkmhManual = portalSync.parseManualDkmhText(
    'EE3201 | L01 | Thứ 2 | Tiết 2-4 | B1-204 | CS1 | TS. Nguyễn Văn A\n' +
    'EE3203 | L01 | Thứ 4 | Tiết 7-9 | B1-305 | CS1 | PGS. Lê Thị C\n'
  );
  const sectionList = Array.isArray(dkmhManual) ? dkmhManual : dkmhManual.dkmhSections || dkmhManual.sections || [];
  assert.ok(sectionList.length >= 2, 'Manual DKMH parser must parse pasted section lines');
});

// F6: ĐKMH Direct Highlight Overlay (Strict Read-Only Safety)
test('T1-F6: buildDkmhHighlightScript highlights recommended rows and NEVER calls click(), submit(), or network APIs', () => {
  const { buildDkmhHighlightScript } = loadModule('src/main/portal-sync');

  const script = buildDkmhHighlightScript([
    { courseCode: 'EE3201', group: 'L01', label: 'Khuyên chọn #1' },
    { courseCode: 'EE3205', group: 'L01', label: 'Khuyên chọn #2' },
  ]);
  assert.doesNotThrow(() => new vm.Script(script));

  const dom = createMockDomSandbox({
    url: 'https://mybk.hcmut.edu.vn/dkmh/home.action',
    rows: [
      { cells: ['EE3201', 'Thiết kế Vi mạch số', 'L01', 'Thứ 2', '2-4', 'B1-204'] },
      { cells: ['EE3201', 'Thiết kế Vi mạch số', 'L02', 'Thứ 2', '1-3', 'H6-301'] },
      { cells: ['EE3205', 'Kiến trúc máy tính', 'L01', 'Thứ 4', '2-4', 'B4-101'] },
    ],
  });

  const baselineCounts = snapshotRowCellChildCounts(dom.rowElements);

  dom.runScript(script);

  // Critical safety invariants: strictly read-only, zero auto-registration
  assert.equal(dom.spies.clickCalls, 0, 'Highlight script MUST NEVER call .click()');
  assert.equal(dom.spies.submitCalls, 0, 'Highlight script MUST NEVER call .submit()');
  assert.equal(dom.spies.dispatchEventCalls, 0, 'Highlight script MUST NEVER dispatch synthetic events');
  assert.equal(dom.spies.fetchCalls, 0, 'Highlight script MUST NEVER call fetch()');
  assert.equal(dom.spies.xhrCalls, 0, 'Highlight script MUST NEVER invoke XMLHttpRequest');

  // Verify highlight specificity: BOTH recommended rows marked, non-recommended row NOT marked
  assert.equal(
    isRowVisuallyMarked(dom.rowElements[0], baselineCounts[0]),
    true,
    'Recommended ĐKMH row EE3201 L01 must be visually highlighted'
  );
  assert.equal(
    isRowVisuallyMarked(dom.rowElements[2], baselineCounts[2]),
    true,
    'Recommended ĐKMH row EE3205 L01 must be visually highlighted'
  );
  assert.equal(
    isRowVisuallyMarked(dom.rowElements[1], baselineCounts[1]),
    false,
    'Non-recommended ĐKMH row EE3201 L02 must NOT be visually highlighted'
  );
});

// F7: Conflict-Free ĐKMH Timetable Builder
test('T1-F7: dkmh-scheduler detects slot conflicts and builds ranked conflict-free timetable options', () => {
  const { hasTimeConflict, buildTimetableOptions } = loadModule('src/main/dkmh-scheduler');

  assert.equal(
    hasTimeConflict(
      { day: 2, startPeriod: 2, endPeriod: 4, weeks: [1, 2, 3] },
      { day: 2, startPeriod: 4, endPeriod: 6, weeks: [1, 2, 3] }
    ),
    true
  );
  assert.equal(
    hasTimeConflict(
      { day: 2, startPeriod: 2, endPeriod: 4, weeks: [1, 2, 3] },
      { day: 2, startPeriod: 5, endPeriod: 7, weeks: [1, 2, 3] }
    ),
    false
  );
  assert.equal(
    hasTimeConflict(
      { day: 2, startPeriod: 2, endPeriod: 4 },
      { day: 3, startPeriod: 2, endPeriod: 4 }
    ),
    false
  );

  const result = buildTimetableOptions({
    sections: makeDkmhSectionsFixture(),
    targetCourses: ['EE3201', 'EE3203', 'EE3205'],
    completedCodes: ['MT1003', 'MT1005', 'EE1009', 'EE2033', 'EE2035'],
    enrolledCodes: [],
    preferences: { avoidPeriod1: true, avoidSaturday: true, preferredCampus: 'CS1', compactDays: true },
    maxOptions: 3,
  });

  assert.ok(Array.isArray(result.options));
  assert.ok(result.options.length >= 1 && result.options.length <= 3);

  const best = result.options[0];
  assert.equal(best.rank, 1);
  assert.equal(typeof best.score, 'number');
  assert.ok(Array.isArray(best.courses) && best.courses.length === 3, 'Best option must schedule all 3 target courses');
  assert.ok(Array.isArray(best.slots) && best.slots.length >= 3, 'Best option must contain >=3 scheduled slots');
  assert.equal(best.totalCredits, 9, 'Best option for 3x 3-credit courses must total 9 credits');

  // Verify zero pairwise time conflicts across non-empty slots in every returned option
  for (const opt of result.options) {
    assert.ok(Array.isArray(opt.slots) && opt.slots.length >= 3, `Option ${opt.id} must have >=3 slots`);
    for (let i = 0; i < opt.slots.length; i++) {
      for (let j = i + 1; j < opt.slots.length; j++) {
        assert.equal(
          hasTimeConflict(opt.slots[i], opt.slots[j]),
          false,
          `Option ${opt.id} must be conflict-free`
        );
      }
    }
  }
});

// F8: RFC-5545 .ics Calendar Export
test('T1-F8: exportToIcs outputs valid RFC-5545 VCALENDAR with VEVENT entries', () => {
  const { exportToIcs } = loadModule('src/main/dkmh-scheduler');

  const ics = exportToIcs({
    calendarName: 'MyBK TKVM HK252',
    timetable: [
      { courseCode: 'EE3201', courseName: 'Thiết kế Vi mạch số', group: 'L01', day: 2, startPeriod: 2, endPeriod: 4, room: 'B1-204' },
    ],
    deadlines: [
      { id: 'dl-1', courseCode: 'EE3201', title: 'Nộp Lab 1 Verilog', dueAt: '2027-01-10T23:59:00+07:00' },
    ],
    dkmhWindows: [
      { id: 'win-1', name: 'ĐKMH Đợt 1', startAt: '2027-01-05T08:00:00+07:00', endAt: '2027-01-08T17:00:00+07:00' },
    ],
    exams: [
      { id: 'ex-1', courseCode: 'EE3201', title: 'Thi Cuối kỳ EE3201', date: '2027-05-20', time: '07:30', startTime: '07:30', room: 'B4-201' },
    ],
  });

  assert.equal(typeof ics, 'string');
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('VERSION:2.0'));
  assert.ok(ics.includes('PRODID:'));
  const eventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
  assert.ok(eventCount >= 4, `Expected >=4 VEVENT entries (timetable + deadline + window + exam), got ${eventCount}`);
  assert.ok(ics.includes('END:VEVENT'));
  assert.ok(ics.includes('END:VCALENDAR'));
  assert.ok(ics.includes('EE3201'));
  assert.ok(ics.includes('Lab 1 Verilog'), 'ICS must include LMS deadline');
  assert.ok(ics.includes('ĐKMH Đợt 1'), 'ICS must include ĐKMH window');
  assert.ok(ics.includes('Thi Cuối kỳ EE3201'), 'ICS must include exam entry');
});

// F9: Multi-Channel Reminder & Mobile Push
test('T1-F9: reminder-engine encrypts Telegram credentials via DPAPI, evaluates due milestones, and dispatches to all channels', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const {
    createTelegramVault,
    isInQuietHours,
    evaluateDueReminders,
    sendNtfyNotification,
    sendTelegramNotification,
    createReminderEngine,
  } = loadModule('src/main/reminder-engine');

  const dir = makeTempDir(t);
  const vaultPath = path.join(dir, 'telegram-vault.json');
  const safeStorage = createMockSafeStorage(true);

  const getVaultConfigured = (status) =>
    Boolean(status && (status.configured ?? status.hasConfig ?? status.hasCredentials ?? status.enabled ?? status.hasToken));

  const vault = createTelegramVault(vaultPath, safeStorage);
  assert.equal(getVaultConfigured(vault.getStatus()), false);
  vault.saveConfig({ botToken: '123456:ABC-DEF-SECRET-TOKEN', chatId: '987654321' });

  const diskRaw = fs.readFileSync(vaultPath, 'utf8');
  assert.equal(diskRaw.includes('ABC-DEF-SECRET-TOKEN'), false, 'Telegram botToken must NEVER be stored in plaintext');

  const loadedCfg = vault.loadConfig();
  assert.equal(loadedCfg.botToken, '123456:ABC-DEF-SECRET-TOKEN');
  assert.equal(loadedCfg.chatId, '987654321');
  assert.equal(getVaultConfigured(vault.getStatus()), true);

  // Quiet hours check: 14:00 is daytime (not quiet)
  const daytime = new Date('2026-12-25T14:00:00');
  const todayHcmutDay = daytime.getDay() + 1; // Fri (5) -> HCMUT day 6 (Thứ 6)
  assert.equal(isInQuietHours(daytime, { enabled: true, start: '23:00', end: '06:30' }), false);

  // Direct ntfy + Telegram dispatch via mock fetchImpl
  const mobileCalls = [];
  const mockFetch = async (url, opts = {}) => {
    mobileCalls.push({ url: String(url), method: opts.method || 'GET', body: opts.body, headers: opts.headers || {} });
    return { ok: true, status: 200, text: async () => '{"ok":true}', json: async () => ({ ok: true }) };
  };

  const ntfyRes = await sendNtfyNotification({
    serverUrl: 'https://ntfy.sh',
    topic: 'mybk-e2e-test',
    title: 'Nhắc deadline LMS',
    body: 'Lab 1 còn 3 ngày',
    priority: 'default',
    fetchImpl: mockFetch,
  });
  assert.ok(
    ntfyRes && (ntfyRes.ok === true || ntfyRes.success === true || ntfyRes.sent === true || ntfyRes.delivered === true),
    'sendNtfyNotification must report success'
  );

  const tgRes = await sendTelegramNotification({
    botToken: '123456:ABC-DEF-SECRET-TOKEN',
    chatId: '987654321',
    title: 'Nhắc ĐKMH',
    body: 'Mở cổng ĐKMH sau 1 ngày',
    fetchImpl: mockFetch,
  });
  assert.ok(
    tgRes && (tgRes.ok === true || tgRes.success === true || tgRes.sent === true || tgRes.delivered === true),
    'sendTelegramNotification must report success'
  );
  assert.equal(mobileCalls.length, 2);
  assert.ok(mobileCalls.some((c) => c.url.includes('ntfy.sh')));
  assert.ok(mobileCalls.some((c) => c.url.includes('api.telegram.org')));

  // Full engine checkNow() + today's classes + dedupe
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));
  store.updateReminderSettings({
    enabled: true,
    quietHours: { enabled: true, start: '23:00', end: '06:30' },
    ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 'mybk-e2e-test' },
    telegram: { enabled: true },
  });
  store.mergeSyncedData('lms', {
    deadlines: [
      { id: 'dl-3d', courseCode: 'EE3201', title: 'Lab 1 RTL', dueAt: '2026-12-28T13:00:00' },
    ],
  });
  store.mergeSyncedData('stinfo', {
    timetable: [
      { courseCode: 'EE3205', courseName: 'Kiến trúc máy tính', group: 'L01', day: todayHcmutDay, startPeriod: 2, endPeriod: 4, room: 'B4-101' },
    ],
  });

  const due = evaluateDueReminders({ state: store.getState(), now: daytime });
  assert.ok(Array.isArray(due) && due.length >= 1, 'Expected at least 1 due reminder');
  const hasTodayClassReminder = due.some((a) => {
    const text = `${a.category || ''} ${a.title || ''} ${a.body || ''}`.toLowerCase();
    return text.includes('ee3205') || text.includes('lịch học') || a.category === 'timetable' || a.category === 'class' || a.category === 'today_classes';
  });
  assert.equal(hasTodayClassReminder, true, 'evaluateDueReminders must emit a today\'s-classes reminder when timetable has a class today');

  const desktopAlerts = [];
  const inAppAlerts = [];
  const engine = createReminderEngine({
    store,
    telegramVault: vault,
    onDesktopNotify: (alert) => desktopAlerts.push(alert),
    onInAppNotify: (alert) => inAppAlerts.push(alert),
    fetchImpl: mockFetch,
  });

  await engine.checkNow(daytime);
  assert.ok(desktopAlerts.length >= 1, 'Desktop notification callback must fire');
  assert.ok(inAppAlerts.length >= 1, 'In-app notification callback must fire');

  // Second checkNow at same timestamp must be deduped
  const countBefore = desktopAlerts.length;
  await engine.checkNow(daytime);
  assert.equal(desktopAlerts.length, countBefore, 'Already-fired alert must not re-fire');

  const testPushRes = await engine.sendTestMobile('both');
  assert.ok(testPushRes);

  engine.start(60000);
  engine.stop();

  // Verify vault.clearConfig() removes credentials cleanly
  vault.clearConfig();
  assert.equal(vault.loadConfig() ?? null, null, 'clearConfig() must clear stored Telegram config');
  assert.equal(getVaultConfigured(vault.getStatus()), false, 'getStatus() must report unconfigured after clearConfig()');
});

// F10: Shared Gemini AI Client & Backward-Compatible exam-ai.js
test('T1-F10: ai-client supports model fallback and exam-ai retains full backward-compatible exports', async () => {
  const aiClient = loadModule('src/main/ai-client');
  const examAi = loadModule('src/main/exam-ai');

  assert.equal(aiClient.DEFAULT_MODEL, 'gemini-3.5-flash-lite');
  assert.ok(Array.isArray(aiClient.MODEL_FALLBACKS));
  assert.ok(aiClient.MODEL_FALLBACKS.includes('gemini-3.5-flash'));
  assert.ok(aiClient.MODEL_FALLBACKS.includes('gemini-2.5-flash'));

  const parsed = aiClient.parseJsonResponse('```json\n{"hello":"world","n":42}\n```');
  assert.deepEqual(parsed, { hello: 'world', n: 42 });

  // Simulate 429 on primary model -> fallback to 2nd model succeeds
  const { fetchImpl, calls } = createGeminiMockFetch({
    failStatuses: [429],
    responses: [{ ok: true, modelUsed: 'fallback' }],
  });

  const res = await aiClient.callGeminiJson({
    apiKey: 'AIza-test-key',
    parts: [{ text: 'Return JSON' }],
    systemInstruction: 'Return JSON only',
    temperature: 0.2,
    maxOutputTokens: 512,
    timeoutMs: 5000,
    fetchImpl,
  });
  assert.equal(calls.length, 2, 'Should retry on fallback model after HTTP 429');
  const data = (res && (res.data || res.parsed || res.result)) || res;
  assert.equal(data.ok, true);

  // Backward compatibility of exam-ai.js
  assert.equal(typeof examAi.createAiKeyVault, 'function');
  assert.equal(typeof examAi.parseJsonResponse, 'function');
  assert.equal(typeof examAi.extractExamWithAi, 'function');
  assert.equal(typeof examAi.solveAndGradeExamWithAi, 'function');
});

// F11: AI Course & LMS/Slide Summarizer
test('T1-F11: planner-ai summarizeCourseWithAi produces structured 2-layer course & LMS/slide summary', async (t) => {
  const { summarizeCourseWithAi } = loadModule('src/main/planner-ai');
  const dir = makeTempDir(t);
  const slidePath = path.join(dir, 'lecture01_cmos.txt');
  fs.writeFileSync(slidePath, 'Week 1: CMOS Inverter Delay, Elmore model, Verilog RTL synthesis notes.\n', 'utf8');

  const { fetchImpl, calls } = createGeminiMockFetch({
    responses: [
      {
        courseCode: 'EE3201',
        overview: 'Môn cốt lõi thiết kế mạch số CMOS, RTL Verilog và tổng hợp logic.',
        keyTopics: ['CMOS Inverter', 'Verilog RTL', 'Static Timing Analysis'],
        studyTips: ['Thực hành mô phỏng testbench mỗi tuần'],
        lmsDigest: { activeWeeks: 4, upcomingDeadlines: ['Lab 1 Verilog'] },
      },
    ],
  });

  const result = await summarizeCourseWithAi({
    apiKey: 'AIza-test-key',
    course: { code: 'EE3201', name: 'Thiết kế Vi mạch số', credits: 3 },
    lmsData: { weeks: ['Tuần 1: CMOS', 'Tuần 2: Verilog'], deadlines: [{ title: 'Lab 1 Verilog', dueAt: '2026-12-28' }] },
    files: [slidePath],
    fetchImpl,
  });

  assert.equal(calls.length, 1);
  assert.ok(result && typeof result === 'object');
  const body = (result && (result.summary || result.data || result.parsed || result.result)) || result;
  const hasStructuredContent = Boolean(
    body.overview ||
      body.summaryText ||
      body.summary ||
      (Array.isArray(body.keyTopics) && body.keyTopics.length > 0) ||
      (Array.isArray(body.topics) && body.topics.length > 0)
  );
  assert.ok(hasStructuredContent, 'Summary must contain non-empty structured overview/topics');
});

// F12: AI Personalized Roadmap, Tier-2 Page Extractor & ĐKMH Advisor
test('T1-F12: planner-ai generates track-aware roadmaps, extracts portal pages, and analyzes DKMH options', async () => {
  const {
    generateRoadmapWithAi,
    extractPortalPageWithAi,
    analyzeDkmhWithAi,
  } = loadModule('src/main/planner-ai');

  const roadmapMock = createGeminiMockFetch({
    responses: [
      {
        track: 'digital_rtl_soc',
        semesters: [
          { semester: 'HK5', courses: ['EE3201', 'EE3205'], totalCredits: 16, notes: 'Ưu tiên môn mở khóa Đồ án 1' },
        ],
        warnings: [],
      },
    ],
  });
  const roadmap = await generateRoadmapWithAi({
    apiKey: 'AIza-test-key',
    progressSummary: { completedCredits: 60, remainingCredits: 72, totalRequired: 132 },
    completedCodes: ['MT1003', 'MT1005', 'EE1009', 'EE2033'],
    enrolledCodes: [],
    track: 'digital_rtl_soc',
    targetCreditsPerTerm: 17,
    goal: 'Thực tập RTL Engineer năm 3',
    fetchImpl: roadmapMock.fetchImpl,
  });
  assert.equal(roadmapMock.calls.length, 1, 'generateRoadmapWithAi must invoke fetchImpl');
  assert.ok(roadmap && typeof roadmap === 'object');
  const roadmapBody = (roadmap && (roadmap.data || roadmap.parsed || roadmap.result || roadmap.roadmap)) || roadmap;
  const roadmapTerms = roadmapBody.semesters || roadmapBody.terms || [];
  assert.ok(Array.isArray(roadmapTerms) && roadmapTerms.length >= 1, 'Roadmap result must contain non-empty semesters/terms');

  const extractMock = createGeminiMockFetch({
    responses: [
      {
        portalId: 'stinfo',
        transcript: [{ code: 'MT1003', grade10: 8.5, status: 'completed' }],
        deadlines: [],
      },
    ],
  });
  const extracted = await extractPortalPageWithAi({
    apiKey: 'AIza-test-key',
    portalId: 'stinfo',
    pageUrl: 'https://mybk.hcmut.edu.vn/app/',
    pageText: 'MT1003 Giải tích 1 8.5 Đạt',
    fetchImpl: extractMock.fetchImpl,
  });
  assert.equal(extractMock.calls.length, 1, 'extractPortalPageWithAi must invoke fetchImpl');
  assert.ok(extracted && typeof extracted === 'object');
  const extractBody = (extracted && (extracted.data || extracted.parsed || extracted.result)) || extracted;
  const extractedRows = extractBody.transcript || extractBody.courses || extractBody.deadlines || [];
  assert.ok(Array.isArray(extractedRows) && extractedRows.length >= 1, 'Extracted portal payload must contain structured data');

  const dkmhMock = createGeminiMockFetch({
    responses: [
      {
        recommendedOptionId: 'opt-1',
        commentary: 'Phương án 1 gọn thứ 2 và thứ 4, tránh tiết 1 và Thứ 7.',
        tips: ['Đăng ký EE3201 L01 trước vì lớp đông'],
      },
    ],
  });
  const advice = await analyzeDkmhWithAi({
    apiKey: 'AIza-test-key',
    options: [{ id: 'opt-1', rank: 1, totalCredits: 11, courses: ['EE3201', 'EE3203', 'EE3205'] }],
    bottlenecks: ['EE3201', 'EE3211'],
    preferences: { avoidPeriod1: true, avoidSaturday: true },
    fetchImpl: dkmhMock.fetchImpl,
  });
  assert.equal(dkmhMock.calls.length, 1, 'analyzeDkmhWithAi must invoke fetchImpl');
  assert.ok(advice && typeof advice === 'object');
  const adviceBody = (advice && (advice.data || advice.parsed || advice.result)) || advice;
  assert.ok(
    adviceBody.commentary || adviceBody.recommendedOptionId || adviceBody.analysis || adviceBody.summary,
    'analyzeDkmhWithAi must return structured commentary/recommendation'
  );
});

// F13: Main Process IPC, Mode & Tray Wiring
test('T1-F13: preload.js and main.js expose all planner IPC methods, push events, planner mode, and Ctrl+7', () => {
  const preloadSrc = readProjectFile('src/main/preload.js');
  const mainSrc = readProjectFile('src/main/main.js');
  const rendererSrc = readProjectFile('src/renderer/renderer.js');

  assert.doesNotThrow(() => new vm.Script(preloadSrc), 'preload.js must be valid JS');
  assert.doesNotThrow(() => new vm.Script(mainSrc), 'main.js must be valid JS');

  const requiredPreloadMethods = [
    'plannerGetState',
    'plannerUpdateCourse',
    'plannerSyncPortal',
    'plannerAiExtractCurrentPage',
    'plannerImportManual',
    'plannerSummarizeCourse',
    'plannerGenerateRoadmap',
    'plannerBuildDkmhSchedules',
    'plannerSaveDkmhPlan',
    'plannerDeleteDkmhPlan',
    'plannerHighlightDkmh',
    'plannerExportIcs',
    'plannerUpsertReminder',
    'plannerDeleteReminder',
    'plannerUpdateReminderSettings',
    'plannerSaveTelegram',
    'plannerClearTelegram',
    'plannerTestMobilePush',
  ];
  for (const method of requiredPreloadMethods) {
    assert.ok(preloadSrc.includes(method), `preload.js must expose window.mybk.${method}`);
  }

  for (const channel of ['planner:updated', 'planner:sync-status', 'planner:alert']) {
    assert.ok(preloadSrc.includes(channel), `preload.js must wire push event ${channel}`);
    assert.ok(mainSrc.includes(channel), `main.js must emit push event ${channel}`);
  }

  assert.ok(
    /ipcMain\.handle\s*\(\s*['"]planner[:-]/.test(mainSrc),
    'main.js must register ipcMain.handle listeners for planner channels'
  );
  assert.ok(
    /(CommandOrControl\+7|Ctrl\+7|Digit7|key\s*===\s*['"]7['"])/.test(`${mainSrc}\n${rendererSrc}`),
    'main.js or renderer.js must wire Ctrl+7 / Digit7 shortcut for planner mode'
  );
  assert.ok(mainSrc.includes('planner'), 'main.js must wire planner activeMode');
});

// F14: 5-Tab Studio UI Wiring
test('T1-F14: renderer study-planner.js, index.html, renderer.js, and styles.css wire the 5-tab Studio UI', () => {
  const plannerUiSrc = readProjectFile('src/renderer/study-planner.js');
  const htmlSrc = readProjectFile('src/renderer/index.html');
  const rendererSrc = readProjectFile('src/renderer/renderer.js');
  const cssSrc = readProjectFile('src/renderer/styles.css');

  assert.doesNotThrow(() => new vm.Script(plannerUiSrc), 'study-planner.js must be valid JS');
  assert.doesNotThrow(() => new vm.Script(rendererSrc), 'renderer.js must be valid JS');
  assert.ok(plannerUiSrc.includes('createStudyPlanner'), 'study-planner.js must define createStudyPlanner');
  assert.ok(htmlSrc.includes('planner-studio'), 'index.html must include #planner-studio container');
  assert.ok(htmlSrc.includes('study-planner.js'), 'index.html must load study-planner.js');
  assert.ok(rendererSrc.includes('createStudyPlanner'), 'renderer.js must initialize createStudyPlanner');
  assert.ok(cssSrc.includes('planner'), 'styles.css must define planner styles');
});

// F15: v4.0.0 Release & Dynamic CI Workflow
test('T1-F15: package.json is v4.0.0 with E2E test script and CI workflow derives tag dynamically', () => {
  const pkg = JSON.parse(readProjectFile('package.json'));
  const ciYml = readProjectFile('.github/workflows/build-windows.yml');
  const readme = readProjectFile('README.md');

  assert.match(pkg.version, /^[456]\.\d+\.\d+$/, 'package.json version must be 4.x.x, 5.x.x, or 6.x.x');
  assert.ok(
    pkg.scripts && typeof pkg.scripts.test === 'string' && pkg.scripts.test.includes('e2e'),
    'package.json scripts.test must run E2E tests alongside unit tests'
  );
  assert.equal(ciYml.includes('tag_name: v3.0.0'), false, 'CI workflow must not hardcode v3.0.0');
  assert.ok(ciYml.includes('package.json'), 'CI workflow must read version dynamically from package.json');
  assert.ok(readme.includes('4.0.0'), 'README.md must document v4.0.0');
});
