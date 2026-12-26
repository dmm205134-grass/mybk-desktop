'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  loadModule,
  makeTempDir,
  createMockSafeStorage,
  createGeminiMockFetch,
  normalizeCareerTracks,
  createMockDomSandbox,
  makeDkmhSectionsFixture,
} = require('./helpers');

// Scenario 1: Year-2 student entering HK5 choosing digital_rtl_soc track
test('T4-S1: Year-2 TKVM K2024 student entering HK5 picks digital_rtl_soc track, checks prereqs, and caches AI roadmap + summary', async (t) => {
  const curriculum = loadModule('src/main/curriculum-data');
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { generateRoadmapWithAi, summarizeCourseWithAi } = loadModule('src/main/planner-ai');

  const dir = makeTempDir(t);
  const dbPath = path.join(dir, 'academic-db.json');
  const store = createAcademicStore(dbPath);

  // Completed HK1-HK4 foundational courses
  const completedHK1To4 = [
    'MT1003', 'MT1005', 'MT1007', 'PH1003',
    'EE1007', 'EE1009', 'EE2033', 'EE2035', 'EE2039',
  ];
  for (const code of completedHK1To4) {
    if (curriculum.getCourseByCode(code)) {
      store.updateCourseStatus(code, { status: 'completed', grade10: 8.2, grade4: 3.5, letter: 'B+' });
    }
  }
  store.updateCourseStatus('MI1003', { status: 'completed', grade10: 7.5, grade4: 3.0 });

  const tracks = normalizeCareerTracks(curriculum.CAREER_TRACKS);
  assert.ok(tracks.digital_rtl_soc, 'digital_rtl_soc track must exist');

  const progress = store.computeProgressSummary();
  assert.ok(progress.completedCredits >= 20);
  assert.equal(progress.totalRequired, 132);

  // Check eligibility for HK5 core EE3201 and capstone EE4349 (still blocked)
  const ee3201Check = curriculum.evaluateEligibility('EE3201', completedHK1To4, []);
  assert.equal(typeof ee3201Check.eligible, 'boolean');

  const capstoneCheck = curriculum.evaluateEligibility('EE4349', completedHK1To4, []);
  assert.equal(capstoneCheck.eligible, false, 'Year-2 student must not yet be eligible for Đồ án tốt nghiệp EE4349');

  const { fetchImpl } = createGeminiMockFetch({
    responses: [
      {
        track: 'digital_rtl_soc',
        semesters: [
          { semester: 'HK5', courses: ['EE3201', 'EE3203', 'EE3205'], totalCredits: 16 },
          { semester: 'HK6', courses: ['EE3211', 'EE3207'], totalCredits: 17 },
        ],
        warnings: [],
      },
      {
        courseCode: 'EE3201',
        overview: 'Cốt lõi cho hướng Digital/RTL/SoC: thiết kế mạch số CMOS và tổng hợp RTL Verilog.',
        keyTopics: ['CMOS', 'Verilog', 'STA', 'Synthesis'],
        lmsDigest: { upcomingDeadlines: ['Lab 1 Verilog'] },
      },
    ],
  });

  const roadmap = await generateRoadmapWithAi({
    apiKey: 'AIza-student-y2',
    progressSummary: progress,
    completedCodes: completedHK1To4,
    enrolledCodes: [],
    track: 'digital_rtl_soc',
    targetCreditsPerTerm: 17,
    goal: 'Thực tập thiết kế RTL tại công ty bán dẫn cuối năm 3',
    fetchImpl,
  });
  store.saveRoadmap(roadmap);

  const summary = await summarizeCourseWithAi({
    apiKey: 'AIza-student-y2',
    course: curriculum.getCourseByCode('EE3201'),
    lmsData: { weeks: ['Tuần 1: CMOS', 'Tuần 2: Verilog RTL'], deadlines: [{ title: 'Lab 1 Verilog', dueAt: '2027-02-10' }] },
    files: [],
    fetchImpl,
  });
  store.saveCourseSummary('EE3201', summary);

  // Reload and confirm student's roadmap & summary persist
  const reloaded = createAcademicStore(dbPath).getState();
  assert.ok(reloaded.roadmap);
  assert.ok(reloaded.summaries.EE3201);
});

// Scenario 2: Year-3 student facing EE3211/EE4345/EE4349 capstone bottleneck during ĐKMH
test('T4-S2: Year-3 student resolves capstone bottleneck during DKMH with tight constraints, safe highlight, and .ics export', (t) => {
  const curriculum = loadModule('src/main/curriculum-data');
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { buildTimetableOptions, exportToIcs, hasTimeConflict } = loadModule('src/main/dkmh-scheduler');
  const { buildDkmhHighlightScript } = loadModule('src/main/portal-sync');

  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  // Verify capstone chain awareness (EE3211 -> EE4345 -> EE4349)
  const ee3211Deps = curriculum.getDownstreamDependents('EE3211');
  assert.ok(Array.isArray(ee3211Deps.direct));
  assert.ok(Array.isArray(ee3211Deps.transitive));
  assert.equal(ee3211Deps.blocksCapstone, true, 'EE3211 must be flagged as blocking the capstone chain');

  const ee3211Score = curriculum.computeBottleneckScore('EE3211', ['MT1003', 'EE1009']);
  assert.equal(typeof ee3211Score, 'number');
  assert.ok(ee3211Score > 0, `EE3211 bottleneck score must be > 0, got ${ee3211Score}`);

  // Schedule EE3201, EE3203, EE3205, EE3211 with preferences
  const result = buildTimetableOptions({
    sections: makeDkmhSectionsFixture(),
    targetCourses: ['EE3201', 'EE3203', 'EE3205', 'EE3211'],
    completedCodes: ['MT1003', 'MT1005', 'EE1009', 'EE2033', 'EE2035'],
    enrolledCodes: [],
    preferences: { avoidPeriod1: true, avoidSaturday: true, preferredCampus: 'CS1', compactDays: true },
    maxOptions: 3,
  });

  assert.ok(result.options.length >= 1, 'Expected at least 1 valid schedule for Year-3 target courses');
  const best = result.options[0];
  assert.ok(Array.isArray(best.courses) && best.courses.length === 4, 'Top option must schedule all 4 target courses');
  assert.ok(Array.isArray(best.slots) && best.slots.length >= 4, 'Top option must contain >=4 scheduled slots');
  assert.equal(best.totalCredits, 11, 'Top option for EE3201+EE3203+EE3205+EE3211 must total 11 credits');
  if (result.options.length > 1) {
    assert.ok(
      result.options[0].score >= result.options[1].score,
      'Returned options must be ranked in descending score order'
    );
  }

  // Pairwise conflict-free
  for (let i = 0; i < best.slots.length; i++) {
    for (let j = i + 1; j < best.slots.length; j++) {
      assert.equal(hasTimeConflict(best.slots[i], best.slots[j]), false);
    }
  }

  // Persist chosen ĐKMH plan
  store.saveDkmhPlan({
    id: 'y3-dkmh-plan',
    name: 'Lịch HK6 ưu tiên Đồ án 1 CS1',
    totalCredits: best.totalCredits,
    courses: best.courses,
    slots: best.slots,
  });
  assert.ok(store.getState().savedPlans.some((p) => p.id === 'y3-dkmh-plan'));

  // Run read-only highlight overlay on simulated ĐKMH portal
  const dom = createMockDomSandbox({
    url: 'https://mybk.hcmut.edu.vn/dkmh/home.action',
    rows: [
      { cells: ['EE3201', 'Thiết kế Vi mạch số', 'L01', 'Thứ 2', '2-4', 'B1-204'] },
      { cells: ['EE3203', 'Thiết kế Vi mạch tương tự', 'L01', 'Thứ 2', '7-9', 'B1-305'] },
      { cells: ['EE3205', 'Kiến trúc máy tính', 'L01', 'Thứ 4', '2-4', 'B4-101'] },
      { cells: ['EE3211', 'Đồ án 1 (TKVM)', 'L01', 'Thứ 4', '7-9', 'B1-401'] },
    ],
  });
  dom.runScript(
    buildDkmhHighlightScript([
      { courseCode: 'EE3201', group: 'L01' },
      { courseCode: 'EE3211', group: 'L01' },
    ])
  );
  assert.equal(dom.spies.clickCalls, 0);
  assert.equal(dom.spies.submitCalls, 0);

  // Enrich slots with courseCode if scheduler returned raw slots without courseCode
  const timetableForIcs = best.slots.map((slot, idx) => {
    if (slot.courseCode) return slot;
    const courseRef = best.courses[idx];
    const courseCode = typeof courseRef === 'string' ? courseRef : courseRef && (courseRef.courseCode || courseRef.code);
    return courseCode ? { ...slot, courseCode } : slot;
  });

  // Export final schedule to .ics
  const ics = exportToIcs({
    calendarName: 'TKVM Y3 HK6',
    timetable: timetableForIcs,
    deadlines: [],
    dkmhWindows: [],
    exams: [],
  });
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  const eventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
  assert.ok(eventCount >= 4, `Expected >=4 VEVENT entries for 4 scheduled courses, got ${eventCount}`);
  assert.ok(ics.includes('EE3211'));
  assert.ok(ics.includes('END:VCALENDAR'));
});

// Scenario 3: Peak LMS exam/deadline week with quiet hours 23:00-06:30 vs <3h urgent bypass
test('T4-S3: Peak exam/deadline week suppresses non-urgent alerts at 00:30 while urgent <3h deadline fires to Windows + ntfy + Telegram', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { createTelegramVault, createReminderEngine } = loadModule('src/main/reminder-engine');

  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));
  const vault = createTelegramVault(path.join(dir, 'telegram-vault.json'), createMockSafeStorage(true));
  vault.saveConfig({ botToken: '888888:PEAK-WEEK-TOKEN', chatId: '123456' });

  store.updateReminderSettings({
    enabled: true,
    quietHours: { enabled: true, start: '23:00', end: '06:30' },
    ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 'mybk-peak-week' },
    telegram: { enabled: true },
  });

  // 00:30 AM inside quiet hours (23:00-06:30)
  const nightTime = new Date('2027-05-15T00:30:00');
  store.mergeSyncedData('lms', {
    deadlines: [
      // 2.5 days away (non-urgent -> suppressed at 00:30)
      { id: 'dl-normal', courseCode: 'EE3203', title: 'Báo cáo Lab 4 Analog', dueAt: '2027-05-17T12:00:00' },
      // 1.5 hours away (urgent <3h -> MUST bypass quiet hours!)
      { id: 'dl-urgent', courseCode: 'EE3201', title: 'Nộp File GDSII Khẩn', dueAt: '2027-05-15T02:00:00' },
    ],
  });
  store.mergeSyncedData('stinfo', {
    exams: [
      // 2 days away (non-urgent -> suppressed at 00:30)
      { id: 'ex-normal', courseCode: 'EE3205', title: 'Thi Cuối kỳ EE3205', date: '2027-05-17', time: '07:30', startTime: '07:30', room: 'B4-201' },
    ],
  });

  const desktopAlerts = [];
  const inAppAlerts = [];
  const mobileUrls = [];
  const fetchImpl = async (url) => {
    mobileUrls.push(String(url));
    return { ok: true, status: 200, text: async () => '{"ok":true}', json: async () => ({ ok: true }) };
  };

  const engine = createReminderEngine({
    store,
    telegramVault: vault,
    onDesktopNotify: (a) => desktopAlerts.push(a),
    onInAppNotify: (a) => inAppAlerts.push(a),
    fetchImpl,
  });

  await engine.checkNow(nightTime);

  assert.ok(
    desktopAlerts.some((a) => String(a.title + a.body).includes('GDSII')),
    'Urgent <3h deadline must bypass quiet hours to Windows notification'
  );
  assert.equal(
    desktopAlerts.some((a) => String(a.title + a.body).includes('Analog')),
    false,
    'Non-urgent LMS deadline must be suppressed at 00:30'
  );
  assert.ok(inAppAlerts.length >= 1, 'Urgent alert must also surface in-app');
  assert.ok(mobileUrls.some((u) => u.includes('ntfy.sh')), 'Urgent alert must push to ntfy.sh');
  assert.ok(mobileUrls.some((u) => u.includes('api.telegram.org')), 'Urgent alert must push to Telegram');
});

// Scenario 4: Offline / DOM-changed 3-tier fallback preserving manual overrides on subsequent Tier-1 re-sync
test('T4-S4: 3-tier fallback (sparse Tier-1 -> Tier-2 AI extract -> Tier-3 manual override) preserves manual override on re-sync', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { normalizeStInfoPayload, parseManualTranscriptText } = loadModule('src/main/portal-sync');
  const { extractPortalPageWithAi } = loadModule('src/main/planner-ai');

  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  // Tier 1: DOM changed -> sparse/empty payload
  const sparseTier1 = normalizeStInfoPayload({ transcript: [], timetable: [], exams: [] });
  store.mergeSyncedData('stinfo', sparseTier1);

  // Tier 2: Student clicks "AI đọc trang hiện tại" -> Gemini extracts structured transcript
  const { fetchImpl } = createGeminiMockFetch({
    responses: [
      {
        portalId: 'stinfo',
        transcript: [
          { code: 'MT1003', name: 'Giải tích 1', credits: 4, grade10: 8.0, grade4: 3.5, letter: 'B+', status: 'completed' },
          { code: 'EE1009', name: 'Kỹ thuật số', credits: 3, grade10: 8.5, grade4: 3.5, letter: 'B+', status: 'completed' },
        ],
      },
    ],
  });
  const aiExtracted = await extractPortalPageWithAi({
    apiKey: 'AIza-tier2-fallback',
    portalId: 'stinfo',
    pageUrl: 'https://mybk.hcmut.edu.vn/app/',
    pageText: 'MT1003 Giải tích 1 4 8.0 B+ | EE1009 Kỹ thuật số 3 8.5 B+',
    fetchImpl,
  });
  const tier2Data = (aiExtracted && (aiExtracted.data || aiExtracted.parsed || aiExtracted.result)) || aiExtracted;
  store.mergeSyncedData('stinfo', normalizeStInfoPayload(tier2Data));

  // Tier 3: Student manually imports/overrides EE1009 grade after grade appeal (phúc khảo -> 9.5 A+)
  const manualParsed = parseManualTranscriptText('EE1009\tKỹ thuật số\t3\t9.5\tA+\n');
  store.mergeSyncedData('manual', Array.isArray(manualParsed) ? { transcript: manualParsed } : manualParsed);
  store.updateCourseStatus('EE1009', { status: 'completed', grade10: 9.5, grade4: 4.0, letter: 'A+', manualOverride: true });

  assert.equal(store.getState().courses.EE1009.grade10, 9.5);

  // Subsequent Tier-1 re-sync with stale 8.5 grade MUST preserve the student's manual override!
  const staleResync = normalizeStInfoPayload({
    transcript: [
      { code: 'EE1009', name: 'Kỹ thuật số', credits: 3, grade10: 8.5, grade4: 3.5, letter: 'B+', status: 'completed' },
      { code: 'PH1003', name: 'Vật lý 1', credits: 4, grade10: 7.5, grade4: 3.0, letter: 'B', status: 'completed' },
    ],
  });
  store.mergeSyncedData('stinfo', staleResync);

  const finalState = store.getState();
  assert.equal(
    finalState.courses.EE1009.grade10,
    9.5,
    'Subsequent Tier-1 re-sync must preserve manual course override'
  );
  assert.equal(
    finalState.courses.PH1003 && finalState.courses.PH1003.status,
    'completed',
    'New courses from Tier-1 re-sync must still be merged'
  );
});
