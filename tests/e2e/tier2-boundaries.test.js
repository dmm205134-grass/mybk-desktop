'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  loadModule,
  makeTempDir,
  createMockSafeStorage,
  createGeminiMockFetch,
} = require('./helpers');

// B1: Empty & Corrupt JSON Recovery
test('T2-B1: academic-store recovers gracefully from missing or corrupted academic-db.json', (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const dir = makeTempDir(t);
  const dbPath = path.join(dir, 'academic-db.json');

  // Corrupt JSON on disk before store creation
  fs.writeFileSync(dbPath, '{ "courses": { "MT1003": ', 'utf8');

  const store = createAcademicStore(dbPath);
  const state = store.getState();
  assert.ok(state && typeof state === 'object');
  assert.ok(state.courses && typeof state.courses === 'object');
  assert.ok(Array.isArray(state.deadlines));

  // Subsequent write repairs file atomically
  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 8.0, grade4: 3.5 });
  const raw = fs.readFileSync(dbPath, 'utf8');
  assert.doesNotThrow(() => JSON.parse(raw));
  assert.equal(createAcademicStore(dbPath).getState().courses.MT1003.status, 'completed');
});

// B2: 0-Credit Courses Excluded from GPA & 132-TC Total
test('T2-B2: 0-credit courses (MI1003, PE10xx) do not affect GPA denominator or 132-TC credit total', (t) => {
  const curriculum = loadModule('src/main/curriculum-data');
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  const peCourse = curriculum.COURSES.find((c) => /^PE10/i.test(c.code) && c.credits === 0);
  assert.ok(peCourse, 'Expected a 0-credit PE10xx course in curriculum');

  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 9.0, grade4: 4.0 });
  const baseline = store.computeProgressSummary();

  store.updateCourseStatus('MI1003', { status: 'completed', grade10: 5.0, grade4: 1.5 });
  store.updateCourseStatus(peCourse.code, { status: 'completed', grade10: 5.5, grade4: 2.0 });
  const afterZeroCredit = store.computeProgressSummary();

  assert.equal(
    afterZeroCredit.completedCredits,
    baseline.completedCredits,
    '0-credit courses must not add to completedCredits'
  );
  assert.equal(afterZeroCredit.totalRequired, 132);
  assert.ok(
    Math.abs(afterZeroCredit.gpa10 - baseline.gpa10) < 1e-6,
    `0-credit courses must not dilute gpa10 (${baseline.gpa10} vs ${afterZeroCredit.gpa10})`
  );
  assert.ok(
    Math.abs(afterZeroCredit.gpa4 - baseline.gpa4) < 1e-6,
    `0-credit courses must not dilute gpa4 (${baseline.gpa4} vs ${afterZeroCredit.gpa4})`
  );
});

// B3: Unknown Course Codes & TQ/SHT/KN Semantics
test('T2-B3: curriculum-data handles unknown course codes safely and distinguishes TQ vs SHT vs KN', () => {
  const curriculum = loadModule('src/main/curriculum-data');

  assert.equal(curriculum.getCourseByCode('ZZ9999') ?? null, null);
  assert.equal(curriculum.getCourseByCode('') ?? null, null);

  // TQ: enrolled alone does NOT satisfy TQ; completed DOES satisfy TQ
  const tqCourse = curriculum.COURSES.find(
    (c) => Array.isArray(c.prerequisites) && c.prerequisites.some((p) => p.type === 'TQ')
  );
  assert.ok(tqCourse, 'Expected at least one course with a TQ prerequisite');
  const tqCodes = tqCourse.prerequisites.filter((p) => p.type === 'TQ').map((p) => p.code);
  const nonTqCodes = tqCourse.prerequisites.filter((p) => p.type !== 'TQ').map((p) => p.code);

  const enrolledOnly = curriculum.evaluateEligibility(tqCourse.code, nonTqCodes, tqCodes);
  assert.equal(enrolledOnly.eligible, false, 'Enrolled-only must NOT satisfy TQ prerequisite');
  assert.ok(enrolledOnly.blockedByTQ.length >= 1);

  // SHT: currently enrolled DOES satisfy SHT (alongside completed TQ)
  const shtCourse = curriculum.COURSES.find(
    (c) => Array.isArray(c.prerequisites) && c.prerequisites.some((p) => p.type === 'SHT')
  );
  assert.ok(shtCourse, 'TKVM K2024 curriculum must contain at least one course with an SHT prerequisite');
  const shtTq = shtCourse.prerequisites.filter((p) => p.type === 'TQ').map((p) => p.code);
  const shtOnly = shtCourse.prerequisites.filter((p) => p.type === 'SHT').map((p) => p.code);
  const withEnrolledSht = curriculum.evaluateEligibility(shtCourse.code, shtTq, shtOnly);
  assert.equal(withEnrolledSht.missingSHT.length, 0, 'Enrolled course must satisfy SHT prerequisite');

  // KN: advisory prerequisite populates missingKN when absent
  const knCourse = curriculum.COURSES.find(
    (c) => Array.isArray(c.prerequisites) && c.prerequisites.some((p) => p.type === 'KN')
  );
  assert.ok(knCourse, 'TKVM K2024 curriculum must contain at least one course with a KN prerequisite');
  const knTqAndSht = knCourse.prerequisites.filter((p) => p.type !== 'KN').map((p) => p.code);
  const missingKnEval = curriculum.evaluateEligibility(knCourse.code, knTqAndSht, []);
  assert.ok(missingKnEval.missingKN.length >= 1, 'Missing KN prerequisite must be reported in missingKN');
});

// B4: Midnight-Crossing Quiet Hours (23:00-06:30) vs <3h Urgent Bypass
test('T2-B4: quiet hours 23:00-06:30 suppresses non-urgent alerts at 00:30 while <3h urgent deadline bypasses', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { isInQuietHours, createReminderEngine } = loadModule('src/main/reminder-engine');

  const qh = { enabled: true, start: '23:00', end: '06:30' };
  assert.equal(isInQuietHours(new Date('2026-12-25T23:30:00'), qh), true);
  assert.equal(isInQuietHours(new Date('2026-12-26T00:30:00'), qh), true);
  assert.equal(isInQuietHours(new Date('2026-12-26T06:29:00'), qh), true);
  assert.equal(isInQuietHours(new Date('2026-12-26T06:30:00'), qh), false);
  assert.equal(isInQuietHours(new Date('2026-12-25T22:59:00'), qh), false);
  assert.equal(isInQuietHours(new Date('2026-12-26T00:30:00'), { enabled: false, start: '23:00', end: '06:30' }), false);

  const dir = makeTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));
  store.updateReminderSettings({
    enabled: true,
    quietHours: qh,
    ntfy: { enabled: false },
    telegram: { enabled: false },
  });

  // 1 non-urgent deadline (2.5 days away -> 3d milestone) and 1 urgent deadline (2 hours away -> <3h bypass!)
  const now = new Date('2026-12-26T00:30:00');
  store.mergeSyncedData('lms', {
    deadlines: [
      { id: 'dl-non-urgent', courseCode: 'EE3203', title: 'Báo cáo Analog', dueAt: '2026-12-28T12:00:00' },
      { id: 'dl-urgent', courseCode: 'EE3201', title: 'Nộp Quiz RTL gấp', dueAt: '2026-12-26T02:30:00' },
    ],
  });

  const dispatched = [];
  const engine = createReminderEngine({
    store,
    telegramVault: null,
    onDesktopNotify: (alert) => dispatched.push(alert),
    onInAppNotify: () => {},
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => 'ok', json: async () => ({ ok: true }) }),
  });

  await engine.checkNow(now);

  const hasUrgent = dispatched.some((a) => a.urgent === true || String((a.title || '') + ' ' + (a.body || '')).includes('Quiz RTL'));
  const hasNonUrgent = dispatched.some((a) => String((a.title || '') + ' ' + (a.body || '')).includes('Analog'));
  assert.equal(hasUrgent, true, 'Urgent <3h deadline MUST bypass quiet hours');
  assert.equal(hasNonUrgent, false, 'Non-urgent alert MUST be suppressed during quiet hours 23:00-06:30');
});

// B5: DPAPI Unavailable Rejection
test('T2-B5: createTelegramVault rejects saveConfig when safeStorage encryption is unavailable', (t) => {
  const { createTelegramVault } = loadModule('src/main/reminder-engine');
  const dir = makeTempDir(t);
  const vaultPath = path.join(dir, 'telegram-vault.json');

  const vault = createTelegramVault(vaultPath, createMockSafeStorage(false));
  assert.throws(() => {
    vault.saveConfig({ botToken: '999999:SHOULD-NOT-SAVE', chatId: '111' });
  });
  assert.equal(fs.existsSync(vaultPath), false, 'Plaintext Telegram vault file must NOT be created when DPAPI is unavailable');
});

// B6: 100% Schedule Conflict & Week-Disjoint Non-Conflict
test('T2-B6: dkmh-scheduler handles week-disjoint slots as non-conflicting and handles 100% conflict cleanly', () => {
  const { hasTimeConflict, buildTimetableOptions } = loadModule('src/main/dkmh-scheduler');

  // Disjoint weeks -> NO conflict
  assert.equal(
    hasTimeConflict(
      { day: 3, startPeriod: 2, endPeriod: 4, weeks: [1, 3, 5] },
      { day: 3, startPeriod: 2, endPeriod: 4, weeks: [2, 4, 6] }
    ),
    false,
    'Slots on disjoint weeks [1,3,5] vs [2,4,6] must not conflict'
  );

  // Overlapping week 5 -> conflict
  assert.equal(
    hasTimeConflict(
      { day: 3, startPeriod: 2, endPeriod: 4, weeks: [1, 3, 5] },
      { day: 3, startPeriod: 2, endPeriod: 4, weeks: [5, 6, 7] }
    ),
    true,
    'Slots sharing week 5 must conflict'
  );

  // 100% forced conflict between two courses with 1 section each at the exact same slot
  const impossibleSections = [
    {
      courseCode: 'EE3201',
      courseName: 'Vi mạch số',
      credits: 3,
      group: 'L01',
      campus: 'CS1',
      slots: [{ day: 2, startPeriod: 2, endPeriod: 4, weeks: [1, 2, 3, 4] }],
    },
    {
      courseCode: 'EE3203',
      courseName: 'Vi mạch tương tự',
      credits: 3,
      group: 'L01',
      campus: 'CS1',
      slots: [{ day: 2, startPeriod: 2, endPeriod: 4, weeks: [1, 2, 3, 4] }],
    },
  ];

  const res = buildTimetableOptions({
    sections: impossibleSections,
    targetCourses: ['EE3201', 'EE3203'],
    completedCodes: [],
    enrolledCodes: [],
    preferences: {},
    maxOptions: 3,
  });

  // Either 0 options or no option contains both conflicting courses simultaneously
  for (const opt of res.options || []) {
    const courseCodes = (opt.courses || []).map((c) => (typeof c === 'string' ? c : c.courseCode || c.code));
    assert.equal(
      courseCodes.includes('EE3201') && courseCodes.includes('EE3203'),
      false,
      'Must never emit an option containing two conflicting sections'
    );
  }
  assert.ok(
    (res.options || []).length === 0 || (res.conflicts && res.conflicts.length > 0) || (res.unscheduled && res.unscheduled.length > 0),
    '100% conflict must be reflected in empty options, conflicts, or unscheduled'
  );
});

// B7: Partial / Malformed Portal & Manual Inputs
test('T2-B7: portal-sync normalizers and manual parsers handle empty or malformed text without crashing', () => {
  const portalSync = loadModule('src/main/portal-sync');

  assert.doesNotThrow(() => portalSync.normalizeStInfoPayload(null));
  assert.doesNotThrow(() => portalSync.normalizeStInfoPayload({}));
  assert.doesNotThrow(() => portalSync.normalizeLmsPayload(undefined));
  assert.doesNotThrow(() => portalSync.normalizeLmsPayload({ deadlines: [null, { title: 'Missing date' }] }));
  assert.doesNotThrow(() => portalSync.normalizeDkmhPayload({ sections: [{}] }));

  const emptyTranscript = portalSync.parseManualTranscriptText('   \n### không phải bảng điểm ###\n');
  const tList = Array.isArray(emptyTranscript) ? emptyTranscript : emptyTranscript.courses || emptyTranscript.transcript || [];
  assert.equal(tList.length, 0);

  const emptyDkmh = portalSync.parseManualDkmhText('');
  const dList = Array.isArray(emptyDkmh) ? emptyDkmh : emptyDkmh.dkmhSections || emptyDkmh.sections || [];
  assert.equal(dList.length, 0);
});

// B8: AI Fallback Exhaustion (429/503/404), Invalid JSON & Timeout
test('T2-B8: ai-client exhausts 429/503/404 fallbacks cleanly, rejects invalid JSON, and enforces timeoutMs', async () => {
  const aiClient = loadModule('src/main/ai-client');

  // 1. All 3 models fail with 429, 503, 404
  const exhausted = createGeminiMockFetch({ failStatuses: [429, 503, 404, 429] });
  await assert.rejects(
    () =>
      aiClient.callGeminiJson({
        apiKey: 'AIza-test',
        parts: [{ text: 'hello' }],
        timeoutMs: 3000,
        fetchImpl: exhausted.fetchImpl,
      }),
    'Exhausting all fallback models must reject'
  );
  assert.ok(exhausted.calls.length >= 3, `Expected >=3 fallback attempts, got ${exhausted.calls.length}`);

  // 2. Invalid JSON response
  assert.throws(() => aiClient.parseJsonResponse('plain text not json at all'));
  const badJson = createGeminiMockFetch({ responses: ['definitely not json {{{'] });
  await assert.rejects(() =>
    aiClient.callGeminiJson({
      apiKey: 'AIza-test',
      parts: [{ text: 'hello' }],
      timeoutMs: 3000,
      fetchImpl: badJson.fetchImpl,
    })
  );

  // 3. Timeout enforcement via AbortSignal or timeout race
  const hangingFetch = (_url, opts = {}) =>
    new Promise((_resolve, reject) => {
      if (opts.signal) {
        opts.signal.addEventListener('abort', () => reject(new Error('Aborted due to timeout')));
      }
    });
  await assert.rejects(
    () =>
      aiClient.callGeminiJson({
        apiKey: 'AIza-test',
        parts: [{ text: 'slow' }],
        timeoutMs: 80,
        fetchImpl: hangingFetch,
      }),
    'Hanging Gemini request must reject on timeoutMs'
  );
});

// B9: Duplicate Alert Deduplication & Past Deadlines
test('T2-B9: reminder-engine deduplicates fired alerts across reloads and ignores already-expired deadlines', async (t) => {
  const { createAcademicStore } = loadModule('src/main/academic-store');
  const { evaluateDueReminders, createReminderEngine } = loadModule('src/main/reminder-engine');
  const dir = makeTempDir(t);
  const dbPath = path.join(dir, 'academic-db.json');

  const store1 = createAcademicStore(dbPath);
  store1.updateReminderSettings({
    enabled: true,
    quietHours: { enabled: false },
    ntfy: { enabled: false },
    telegram: { enabled: false },
  });
  store1.mergeSyncedData('lms', {
    deadlines: [
      { id: 'dl-past', courseCode: 'EE1009', title: 'Expired Lab', dueAt: '2026-12-20T10:00:00' },
      { id: 'dl-soon', courseCode: 'EE3201', title: 'Active Lab', dueAt: '2026-12-26T10:00:00' },
    ],
  });

  const now = new Date('2026-12-25T15:00:00');
  const due = evaluateDueReminders({ state: store1.getState(), now });
  assert.equal(
    due.some((a) => String(a.title + a.body).includes('Expired Lab')),
    false,
    'Expired deadline must not emit due reminder'
  );

  const fired1 = [];
  const engine1 = createReminderEngine({
    store: store1,
    telegramVault: null,
    onDesktopNotify: (a) => fired1.push(a),
    onInAppNotify: () => {},
  });
  await engine1.checkNow(now);
  assert.ok(fired1.length >= 1);

  // Reload store from disk and run engine again -> zero duplicates
  const store2 = createAcademicStore(dbPath);
  const fired2 = [];
  const engine2 = createReminderEngine({
    store: store2,
    telegramVault: null,
    onDesktopNotify: (a) => fired2.push(a),
    onInAppNotify: () => {},
  });
  await engine2.checkNow(now);
  assert.equal(fired2.length, 0, 'Persisted firedAlerts must prevent duplicate firing after reload');
});
