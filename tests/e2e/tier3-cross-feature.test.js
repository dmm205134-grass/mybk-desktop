'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  loadModule,
  makeTempDir,
  createMockSafeStorage,
  createGeminiMockFetch,
  createMockDomSandbox,
  snapshotRowCellChildCounts,
  isRowVisuallyMarked,
  makeDkmhSectionsFixture,
} = require('./helpers');

// Flow 1: StInfo + LMS Sync -> Academic Store -> Eligibility/Bottleneck/Progress Summary
test('T3-Flow1: StInfo + LMS sync merges into academic-store and drives eligibility, bottleneck, and progress audit', (t) => {
  const curriculum = loadModule('src/main/curriculum-data');
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { normalizeStInfoPayload, normalizeLmsPayload } = loadModule('src/main/portal-sync');

  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  const stinfoNormalized = normalizeStInfoPayload({
    profile: { studentId: '2410123', fullName: 'Trần Minh Kiệt', major: 'TKVM', cohort: 'K2024' },
    transcript: [
      { code: 'MT1003', name: 'Giải tích 1', credits: 4, grade10: 8.5, grade4: 3.5, letter: 'B+', semester: 'HK241' },
      { code: 'MT1005', name: 'Giải tích 2', credits: 4, grade10: 8.0, grade4: 3.5, letter: 'B+', semester: 'HK242' },
      { code: 'PH1003', name: 'Vật lý 1', credits: 4, grade10: 7.5, grade4: 3.0, letter: 'B', semester: 'HK241' },
      { code: 'EE1009', name: 'Kỹ thuật số', credits: 3, grade10: 9.0, grade4: 4.0, letter: 'A', semester: 'HK242' },
      { code: 'MI1003', name: 'GDQP', credits: 0, grade10: 7.0, grade4: 3.0, letter: 'B', semester: 'HK241' },
    ],
    timetable: [
      { courseCode: 'EE2033', group: 'L01', day: 3, startPeriod: 2, endPeriod: 4, room: 'B1-101' },
    ],
    exams: [
      { courseCode: 'EE2033', title: 'Thi Cuối kỳ EE2033', date: '2027-01-12', time: '07:30', startTime: '07:30', room: 'B4-301' },
    ],
  });

  const lmsNormalized = normalizeLmsPayload({
    courses: [{ code: 'EE2033', name: 'Mạch điện tử', url: 'https://lms.hcmut.edu.vn/course/view.php?id=2033' }],
    deadlines: [{ id: 'lms-1', courseCode: 'EE2033', title: 'Nộp Lab Mạch điện tử', dueAt: '2027-01-03T23:59:00+07:00' }],
  });

  store.mergeSyncedData('stinfo', stinfoNormalized);
  store.mergeSyncedData('lms', lmsNormalized);
  store.updateCourseStatus('EE2033', { status: 'in_progress' });

  const state = store.getState();
  assert.ok(state.deadlines.length >= 1, 'Merged LMS deadlines must persist in store');
  assert.ok(state.exams.length >= 1, 'Merged StInfo exams must persist in store');

  const summary = store.computeProgressSummary();
  assert.equal(summary.totalRequired, 132);
  assert.equal(summary.completedCredits, 15, '4+4+4+3 = 15 TC (MI1003 0-TC excluded)');
  assert.ok(summary.inProgressCredits > 0);
  assert.equal(summary.remainingCredits, 132 - 15);
  assert.ok(Array.isArray(summary.bottleneckCourses));

  // Verify downstream eligibility using store's completed/enrolled codes
  const completedCodes = Object.values(state.courses)
    .filter((c) => c.status === 'completed')
    .map((c) => c.code);
  const enrolledCodes = Object.values(state.courses)
    .filter((c) => c.status === 'in_progress')
    .map((c) => c.code);

  const ee3201Elig = curriculum.evaluateEligibility('EE3201', completedCodes, enrolledCodes);
  assert.equal(typeof ee3201Elig.eligible, 'boolean');
  assert.ok(Array.isArray(ee3201Elig.blockedByTQ));
});

// Flow 2: ĐKMH Sync -> Scheduler -> Read-Only Highlight Script + .ics Export + Saved Plan Persistence
test('T3-Flow2: DKMH sync feeds scheduler, generates read-only highlight overlay, exports .ics, and persists saved plan', (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { normalizeDkmhPayload, buildDkmhHighlightScript } = loadModule('src/main/portal-sync');
  const { buildTimetableOptions, exportToIcs, hasTimeConflict } = loadModule('src/main/dkmh-scheduler');

  const dir = makeTempDir(t);
  const dbPath = path.join(dir, 'academic-db.json');
  const store = createAcademicStore(dbPath);

  const normalized = normalizeDkmhPayload({
    windows: [{ id: 'w1', name: 'ĐKMH Đợt 1 HK252', startAt: '2027-01-05T08:00:00+07:00', endAt: '2027-01-08T17:00:00+07:00' }],
    sections: makeDkmhSectionsFixture(),
  });
  store.mergeSyncedData('dkmh', normalized);

  const state = store.getState();
  assert.ok(
    Array.isArray(state.dkmhSections) && state.dkmhSections.length >= 7,
    `Expected >=7 synced DKMH sections in academic-store, got ${state.dkmhSections ? state.dkmhSections.length : 0}`
  );

  const built = buildTimetableOptions({
    sections: state.dkmhSections,
    targetCourses: ['EE3201', 'EE3203', 'EE3205'],
    completedCodes: ['MT1003', 'MT1005', 'EE1009', 'EE2033', 'EE2035'],
    enrolledCodes: [],
    preferences: { avoidPeriod1: true, avoidSaturday: true, preferredCampus: 'CS1', compactDays: true },
    maxOptions: 3,
  });

  assert.ok(built.options.length >= 1, 'Scheduler must return at least 1 valid option');
  const chosen = built.options[0];
  assert.ok(Array.isArray(chosen.courses) && chosen.courses.length === 3, 'Chosen option must schedule all 3 target courses');
  assert.ok(Array.isArray(chosen.slots) && chosen.slots.length >= 3, 'Chosen option must have >=3 scheduled slots');
  assert.ok(Array.isArray(chosen.highlights) && chosen.highlights.length >= 3, 'Chosen option must include >=3 highlight descriptors');

  // Confirm conflict-free across non-empty slots
  for (let i = 0; i < chosen.slots.length; i++) {
    for (let j = i + 1; j < chosen.slots.length; j++) {
      assert.equal(hasTimeConflict(chosen.slots[i], chosen.slots[j]), false);
    }
  }

  // Save plan and verify reload persistence
  const saved = store.saveDkmhPlan({
    id: chosen.id || 'plan-best',
    name: 'Lịch HK252 ưu tiên CS1',
    totalCredits: chosen.totalCredits,
    courses: chosen.courses,
    slots: chosen.slots,
  });
  const savedId = (saved && saved.id) || chosen.id || 'plan-best';
  const reloaded = createAcademicStore(dbPath);
  assert.ok(reloaded.getState().savedPlans.some((p) => p.id === savedId));

  // Highlight recommended sections on simulated ĐKMH DOM safely (and leave non-recommended row unmarked)
  const highlightScript = buildDkmhHighlightScript(chosen.highlights);
  const dom = createMockDomSandbox({
    url: 'https://mybk.hcmut.edu.vn/dkmh/home.action',
    rows: [
      { cells: ['EE3201', 'Thiết kế Vi mạch số', 'L01', 'Thứ 2', '2-4', 'B1-204'] },
      { cells: ['EE3201', 'Thiết kế Vi mạch số', 'L02', 'Thứ 2', '1-3', 'H6-301'] },
      { cells: ['EE3203', 'Thiết kế Vi mạch tương tự', 'L01', 'Thứ 2', '7-9', 'B1-305'] },
      { cells: ['EE3203', 'Thiết kế Vi mạch tương tự', 'L02', 'Thứ 7', '2-4', 'H3-102'] },
      { cells: ['EE3205', 'Kiến trúc máy tính', 'L01', 'Thứ 4', '2-4', 'B4-101'] },
      { cells: ['EE3205', 'Kiến trúc máy tính', 'L02', 'Thứ 2', '2-4', 'B4-202'] },
    ],
  });
  const baselineCounts = snapshotRowCellChildCounts(dom.rowElements);
  dom.runScript(highlightScript);
  assert.equal(dom.spies.clickCalls, 0);
  assert.equal(dom.spies.submitCalls, 0);

  const markedCount = dom.rowElements.filter((row, idx) => isRowVisuallyMarked(row, baselineCounts[idx])).length;
  assert.equal(markedCount, 3, `Expected exactly 3 recommended rows highlighted out of 6, got ${markedCount}`);

  // Export chosen timetable + ĐKMH window to RFC-5545 .ics
  const ics = exportToIcs({
    calendarName: 'MyBK HK252 Plan',
    timetable: chosen.slots,
    dkmhWindows: state.dkmhWindows,
    deadlines: [],
    exams: [],
  });
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  const eventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
  assert.ok(eventCount >= 3, `Expected >=3 VEVENT entries in exported ICS, got ${eventCount}`);
  assert.ok(ics.includes('END:VCALENDAR'));
});

// Flow 3: LMS Deadlines + DKMH Windows + Exams -> Store -> Reminder Engine -> Multi-Channel Dispatch + Dedupe
test('T3-Flow3: LMS deadlines, DKMH windows, and exams trigger multi-channel desktop + in-app + ntfy + Telegram reminders with dedupe', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { createTelegramVault, createReminderEngine } = loadModule('src/main/reminder-engine');

  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));
  const vault = createTelegramVault(path.join(dir, 'telegram-vault.json'), createMockSafeStorage(true));
  vault.saveConfig({ botToken: '777777:TG-FLOW3-TOKEN', chatId: '555000' });

  store.updateReminderSettings({
    enabled: true,
    quietHours: { enabled: true, start: '23:00', end: '06:30' },
    ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 'mybk-flow3' },
    telegram: { enabled: true },
  });

  // Base time: 2027-01-04 10:00:00 (Monday -> HCMUT day 2, daytime)
  const now = new Date('2027-01-04T10:00:00');
  const todayHcmutDay = now.getDay() + 1;
  store.mergeSyncedData('lms', {
    deadlines: [
      { id: 'dl-24h', courseCode: 'EE3201', title: 'Nộp Lab Synthesis', dueAt: '2027-01-05T08:00:00' },
    ],
  });
  store.mergeSyncedData('dkmh', {
    dkmhWindows: [
      { id: 'win-1d', name: 'ĐKMH Đợt 1 HK252', startAt: '2027-01-05T08:00:00', endAt: '2027-01-08T17:00:00' },
    ],
  });
  store.mergeSyncedData('stinfo', {
    timetable: [
      { courseCode: 'EE3201', courseName: 'Thiết kế Vi mạch số', group: 'L01', day: todayHcmutDay, startPeriod: 2, endPeriod: 4, room: 'B1-204' },
    ],
    exams: [
      { id: 'ex-3d', courseCode: 'EE3205', title: 'Thi Cuối kỳ EE3205', date: '2027-01-07', time: '07:30', startTime: '07:30', room: 'B4-201' },
    ],
  });

  const desktopLog = [];
  const inAppLog = [];
  const mobileRequests = [];
  const fetchImpl = async (url, opts = {}) => {
    mobileRequests.push({ url: String(url), method: opts.method || 'GET', body: opts.body });
    return { ok: true, status: 200, text: async () => '{"ok":true}', json: async () => ({ ok: true }) };
  };

  const engine = createReminderEngine({
    store,
    telegramVault: vault,
    onDesktopNotify: (a) => desktopLog.push(a),
    onInAppNotify: (a) => inAppLog.push(a),
    fetchImpl,
  });

  await engine.checkNow(now);

  assert.ok(desktopLog.length >= 2, `Expected >=2 due alerts across LMS/DKMH/Exams, got ${desktopLog.length}`);
  assert.equal(inAppLog.length, desktopLog.length, 'In-app alerts must mirror desktop alerts');
  assert.ok(mobileRequests.some((r) => r.url.includes('ntfy.sh')), 'ntfy.sh push must be dispatched');
  assert.ok(mobileRequests.some((r) => r.url.includes('api.telegram.org')), 'Telegram Bot push must be dispatched');

  // Re-run at the same timestamp -> zero duplicate notifications
  const prevDesktop = desktopLog.length;
  const prevMobile = mobileRequests.length;
  await engine.checkNow(now);
  assert.equal(desktopLog.length, prevDesktop, 'Duplicate desktop notifications must be prevented');
  assert.equal(mobileRequests.length, prevMobile, 'Duplicate mobile notifications must be prevented');
});

// Flow 4: Academic Store Progress -> AI Roadmap + Course Summary -> Store Cache Persistence across Reload
test('T3-Flow4: academic-store progress feeds planner-ai roadmap & course summary and persists AI caches across reload', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { generateRoadmapWithAi, summarizeCourseWithAi } = loadModule('src/main/planner-ai');

  const dir = makeTempDir(t);
  const dbPath = path.join(dir, 'academic-db.json');
  const store = createAcademicStore(dbPath);

  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 8.5, grade4: 3.5 });
  store.updateCourseStatus('EE1009', { status: 'completed', grade10: 9.0, grade4: 4.0 });
  const progress = store.computeProgressSummary();

  const { fetchImpl } = createGeminiMockFetch({
    responses: [
      {
        track: 'digital_rtl_soc',
        semesters: [{ semester: 'HK5', courses: ['EE3201', 'EE3205'], totalCredits: 16 }],
        warnings: ['Chú ý học EE3201 để mở khóa EE3211'],
      },
      {
        courseCode: 'EE3201',
        overview: 'Thiết kế vi mạch số CMOS, RTL Verilog, kiểm chứng và tổng hợp.',
        keyTopics: ['CMOS Logic', 'Verilog', 'STA'],
      },
    ],
  });

  const roadmap = await generateRoadmapWithAi({
    apiKey: 'AIza-flow4',
    progressSummary: progress,
    completedCodes: ['MT1003', 'EE1009'],
    enrolledCodes: [],
    track: 'digital_rtl_soc',
    targetCreditsPerTerm: 16,
    goal: 'Theo hướng Thiết kế RTL / SoC',
    fetchImpl,
  });
  store.saveRoadmap(roadmap);

  const summary = await summarizeCourseWithAi({
    apiKey: 'AIza-flow4',
    course: { code: 'EE3201', name: 'Thiết kế Vi mạch số', credits: 3 },
    lmsData: { weeks: ['Tuần 1: CMOS'], deadlines: [] },
    files: [],
    fetchImpl,
  });
  store.saveCourseSummary('EE3201', summary);

  // Verify persistence across cold reload
  const reloaded = createAcademicStore(dbPath);
  const state = reloaded.getState();
  assert.ok(state.roadmap, 'Saved AI roadmap must persist across reload');
  assert.ok(state.summaries.EE3201, 'Saved AI course summary cache must persist across reload');
});
