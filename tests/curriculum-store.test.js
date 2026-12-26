'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  CURRICULUM_META,
  SEMESTERS,
  CAREER_TRACKS,
  ELECTIVE_RULES,
  NON_CREDIT_RULES,
  CAPSTONE_CODES,
  COURSES,
  getCourseByCode,
  evaluateEligibility,
  getDownstreamDependents,
  computeBottleneckScore,
} = require('../src/main/curriculum-data');

const {
  createAcademicStore,
  grade10To4AndLetter,
  letterToGrade4,
} = require('../src/main/academic-store');

function createTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-m1-test-'));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

test('curriculum-data: official TKVM K2024 132-credit catalog, counts, honors & career tracks', () => {
  assert.equal(CURRICULUM_META.majorCode, 'TKVM');
  assert.equal(CURRICULUM_META.cohort, 'K2024');
  assert.equal(CURRICULUM_META.totalRequiredCredits, 132);
  assert.equal(CURRICULUM_META.source, '2024_DD_TKVM.pdf');

  assert.deepEqual(
    SEMESTERS.map((s) => s.id),
    ['HK1', 'HK2', 'HK3', 'HK4', 'HK5', 'HK6', 'HK7', 'HK8', 'ELECTIVE']
  );

  // Unique course codes
  const codes = COURSES.map((c) => c.code);
  assert.equal(new Set(codes).size, COURSES.length);
  assert.equal(COURSES.length, 81);

  // Compulsory credit-bearing: 41 courses = 108 TC
  const compulsory = COURSES.filter((c) => c.category === 'compulsory');
  assert.equal(compulsory.length, 41);
  const compulsoryCredits = compulsory.reduce((sum, c) => sum + c.credits, 0);
  assert.equal(compulsoryCredits, 108);

  // Electives: Group B (4), Group C (2), Group A (9) = 15 courses
  const electives = COURSES.filter((c) => c.category === 'elective');
  assert.equal(electives.length, 15);
  assert.equal(ELECTIVE_RULES.groupB.requiredCredits, 3);
  assert.equal(ELECTIVE_RULES.groupB.codes.length, 4);
  assert.equal(ELECTIVE_RULES.groupC.requiredCredits, 3);
  assert.equal(ELECTIVE_RULES.groupC.codes.length, 2);
  assert.equal(ELECTIVE_RULES.groupA.requiredCredits, 9);
  assert.equal(ELECTIVE_RULES.groupA.codes.length, 9);
  assert.equal(ELECTIVE_RULES.free.requiredCredits, 9);

  const electiveRequiredTotal =
    ELECTIVE_RULES.groupB.requiredCredits +
    ELECTIVE_RULES.groupC.requiredCredits +
    ELECTIVE_RULES.groupA.requiredCredits +
    ELECTIVE_RULES.free.requiredCredits;
  assert.equal(electiveRequiredTotal, 24);
  assert.equal(compulsoryCredits + electiveRequiredTotal, 132);

  // Non-credit: MI1003 + 12 PE1 + 12 PE2 = 25 courses (all 0 TC)
  const nonCredit = COURSES.filter((c) => c.category === 'non_credit');
  assert.equal(nonCredit.length, 25);
  assert.ok(nonCredit.every((c) => c.credits === 0));
  assert.equal(NON_CREDIT_RULES.pe1.codes.length, 12);
  assert.equal(NON_CREDIT_RULES.pe2.codes.length, 12);
  assert.equal(getCourseByCode('MI1003').credits, 0);
  assert.equal(getCourseByCode('PE1017').electiveGroup, 'PE1');
  assert.equal(getCourseByCode('PE1041').electiveGroup, 'PE2');

  // Honors markers (15 core honors courses from PDF)
  const honorsCodes = COURSES.filter((c) => c.honors).map((c) => c.code);
  assert.equal(honorsCodes.length, 15);
  for (const code of ['EE2039', 'EE3201', 'EE3211', 'EE3209', 'EE4345', 'EE4349']) {
    assert.equal(getCourseByCode(code).honors, true);
  }
  assert.equal(getCourseByCode('MT1003').honors, false);

  // Career tracks (4 tracks, all recommended codes exist in COURSES)
  assert.deepEqual(
    CAREER_TRACKS.map((tr) => tr.id),
    ['balanced', 'digital_rtl_soc', 'analog_rf', 'verification_embedded']
  );
  for (const track of CAREER_TRACKS) {
    for (const code of [...track.recommendedGroupA, ...track.recommendedFree]) {
      assert.ok(getCourseByCode(code), `Track ${track.id} references unknown code ${code}`);
    }
  }

  // Case-insensitive lookup + unknown handling
  assert.equal(getCourseByCode('  ee3201 ').code, 'EE3201');
  assert.equal(getCourseByCode('UNKNOWN999'), null);
  assert.equal(getCourseByCode(null), null);
});

test('curriculum-data: evaluateEligibility handles TQ, SHT, KN, external KN & capstone chain', () => {
  // TQ: EE2035 requires EE2033(TQ) and EE1007(KN)
  const blocked = evaluateEligibility('ee2035', [], ['EE2033']);
  assert.equal(blocked.eligible, false);
  assert.deepEqual(blocked.blockedByTQ, ['EE2033']); // enrolled does NOT satisfy TQ
  assert.deepEqual(blocked.missingSHT, []);
  assert.deepEqual(blocked.missingKN, ['EE1007']);

  // Passing EE2033 satisfies TQ; missing EE1007(KN) is advisory only
  const eligibleWithKnWarning = evaluateEligibility('EE2035', new Set(['ee2033']), null);
  assert.equal(eligibleWithKnWarning.eligible, true);
  assert.deepEqual(eligibleWithKnWarning.blockedByTQ, []);
  assert.deepEqual(eligibleWithKnWarning.missingKN, ['EE1007']);

  // SHT: EE2039 requires EE1009(SHT) — blocked if neither completed nor enrolled
  assert.equal(evaluateEligibility('EE2039', [], []).eligible, false);
  assert.deepEqual(evaluateEligibility('EE2039', [], []).missingSHT, ['EE1009']);
  // Enrolled concurrently satisfies SHT
  assert.equal(evaluateEligibility('EE2039', [], ['EE1009']).eligible, true);
  // Completed also satisfies SHT
  assert.equal(evaluateEligibility('EE2039', ['EE1009'], []).eligible, true);

  // External legacy KN codes (EE2031, EE3165, EE4051) never crash or block eligible
  const ee1009Elig = evaluateEligibility('EE1009', ['EE1007'], []);
  assert.equal(ee1009Elig.eligible, true);
  assert.deepEqual(ee1009Elig.missingKN, ['EE2031']);

  const ee3117Elig = evaluateEligibility('EE3117', ['EE1009'], []);
  assert.equal(ee3117Elig.eligible, true);
  assert.ok(ee3117Elig.missingKN.includes('EE3165'));
  assert.ok(ee3117Elig.missingKN.includes('EE4051'));

  // Capstone chain: EE4345 requires EE3211(TQ), EE3201(TQ), EE3209(SHT)
  const proj2MissingAll = evaluateEligibility('EE4345', [], []);
  assert.equal(proj2MissingAll.eligible, false);
  assert.deepEqual(proj2MissingAll.blockedByTQ, ['EE3211', 'EE3201']);
  assert.deepEqual(proj2MissingAll.missingSHT, ['EE3209']);

  const proj2WithShtEnrolled = evaluateEligibility('EE4345', ['EE3211', 'EE3201'], ['EE3209']);
  assert.equal(proj2WithShtEnrolled.eligible, true);

  // Final Capstone EE4349 requires EE3209(TQ) and EE4345(TQ)
  assert.equal(evaluateEligibility('EE4349', ['EE3209'], ['EE4345']).eligible, false);
  assert.equal(evaluateEligibility('EE4349', ['EE3209', 'EE4345'], []).eligible, true);

  // Unknown course returns eligible: false gracefully
  const unknown = evaluateEligibility('NOPE123', ['EE1009'], []);
  assert.deepEqual(unknown, {
    eligible: false,
    blockedByTQ: [],
    missingSHT: [],
    missingKN: [],
  });
});

test('curriculum-data: getDownstreamDependents & computeBottleneckScore', () => {
  // EE2033 -> EE2035 -> EE3211 -> EE4345 -> EE4349 (blocks capstone)
  const ee2033Down = getDownstreamDependents('EE2033');
  assert.deepEqual(ee2033Down.direct, ['EE2035']);
  assert.equal(ee2033Down.blocksCapstone, true);
  for (const code of ['EE2035', 'EE3211', 'EE3209', 'EE4345', 'EE4349']) {
    assert.ok(ee2033Down.transitive.includes(code), `Expected ${code} in EE2033 transitive`);
  }

  // EE1009 -> EE3201 -> EE4345 -> EE4349
  const ee1009Down = getDownstreamDependents('EE1009');
  assert.equal(ee1009Down.blocksCapstone, true);
  assert.ok(ee1009Down.direct.includes('EE3201'));
  assert.ok(ee1009Down.direct.includes('EE2039'));
  assert.ok(ee1009Down.transitive.includes('EE4349'));

  // LA1003 -> LA1005 -> LA1007 -> LA1009 (does NOT block capstone)
  const laDown = getDownstreamDependents('LA1003');
  assert.deepEqual(laDown.direct, ['LA1005']);
  assert.deepEqual(laDown.transitive, ['LA1005', 'LA1007', 'LA1009']);
  assert.equal(laDown.blocksCapstone, false);

  // Leaf course & external KN code
  assert.deepEqual(getDownstreamDependents('EE4349'), {
    direct: [],
    transitive: [],
    blocksCapstone: false,
  });
  assert.deepEqual(getDownstreamDependents('EE2031'), {
    direct: [],
    transitive: [],
    blocksCapstone: false,
  });

  // Bottleneck scores: capstone blockers > non-capstone chains > leaf/completed (0)
  const scoreEE2035 = computeBottleneckScore('EE2035', []);
  const scoreEE2033 = computeBottleneckScore('EE2033', []);
  const scoreEE1009 = computeBottleneckScore('EE1009', []);
  const scoreLA1003 = computeBottleneckScore('LA1003', []);
  const scoreLeaf = computeBottleneckScore('PH1003', []);

  assert.ok(scoreEE2035 > scoreLA1003);
  assert.ok(scoreEE2033 > scoreLA1003);
  assert.ok(scoreEE1009 > scoreLA1003);
  assert.ok(scoreLA1003 > 0);
  assert.equal(scoreLeaf, 0);
  assert.equal(computeBottleneckScore('EE2035', ['EE2035']), 0);
  assert.equal(computeBottleneckScore('UNKNOWN', []), 0);

  // Completing all capstones lowers EE3201 bottleneck score to 0
  assert.equal(computeBottleneckScore('EE3201', ['EE4345', 'EE4349']), 0);
  assert.ok(CAPSTONE_CODES.includes('EE4349'));
});

test('academic-store: defaults, defensive clone, atomic persistence & corrupt JSON recovery', (t) => {
  const dir = createTempDir(t);
  const nestedDbPath = path.join(dir, 'nested', 'dir', 'academic-db.json');
  const store = createAcademicStore(nestedDbPath);

  // Initial defaults
  const initial = store.getState();
  assert.equal(initial.profile.majorCode, 'TKVM');
  assert.equal(initial.profile.cohort, 'K2024');
  assert.deepEqual(initial.reminderSettings.lmsOffsetsMinutes, [4320, 1440, 180]);
  assert.deepEqual(initial.reminderSettings.dkmhOffsetsMinutes, [10080, 4320, 1440, 30]);
  assert.deepEqual(initial.reminderSettings.examOffsetsMinutes, [4320, 1440]);
  assert.equal(initial.reminderSettings.quietHours.enabled, true);
  assert.equal(initial.reminderSettings.quietHours.start, '23:00');
  assert.equal(initial.reminderSettings.quietHours.end, '06:30');
  assert.equal(initial.reminderSettings.ntfy.serverUrl, 'https://ntfy.sh');
  assert.equal(initial.reminderSettings.telegram.enabled, false);

  // Defensive clone: external mutation must not leak
  initial.profile.fullName = 'Mutated Outside';
  assert.equal(store.getState().profile.fullName, '');

  // Write persists atomically and cleans up .tmp file
  store.updateCourseStatus('EE2033', { status: 'completed', grade10: 8.6, semesterTaken: 'HK241' });
  assert.equal(fs.existsSync(nestedDbPath), true);
  assert.equal(fs.existsSync(`${nestedDbPath}.tmp`), false);

  // Reload from a fresh store instance
  const reloadedStore = createAcademicStore(nestedDbPath);
  const reloadedState = reloadedStore.getState();
  assert.equal(reloadedState.courses.EE2033.status, 'completed');
  assert.equal(reloadedState.courses.EE2033.grade10, 8.6);
  assert.equal(reloadedState.courses.EE2033.grade4, 4.0);
  assert.equal(reloadedState.courses.EE2033.letter, 'A');

  // Corrupt JSON recovery backs up corrupt file and returns clean default state
  fs.writeFileSync(nestedDbPath, '{not valid json!!!', 'utf8');
  const recovered = reloadedStore.getState();
  assert.equal(recovered.profile.majorCode, 'TKVM');
  assert.deepEqual(recovered.courses, {});
  const backupFiles = fs
    .readdirSync(path.dirname(nestedDbPath))
    .filter((f) => f.includes('.corrupt-'));
  assert.equal(backupFiles.length, 1);
});

test('academic-store: mergeSyncedData idempotency, manualOverride protection & deadline preservation', (t) => {
  const dir = createTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  // Manual edit sets manualOverride: true
  store.updateCourseStatus('EE1009', {
    status: 'completed',
    grade10: 9.0,
    semesterTaken: 'HK242',
  });

  // Automated stinfo sync should NOT overwrite manualOverride course, but should add others
  const stinfoPayload = {
    profile: { studentId: '2410001', fullName: 'Nguyễn Văn A' },
    courses: [
      { code: 'EE1009', status: 'in_progress', grade10: 5.0 },
      { code: 'MT1003', grade10: 8.2, semesterTaken: 'HK241' },
    ],
    timetable: [
      {
        courseCode: 'EE2035',
        group: 'L01',
        day: 2,
        startPeriod: 2,
        endPeriod: 4,
        room: 'B1-204',
        semester: 'HK251',
      },
    ],
    exams: [
      {
        courseCode: 'EE2035',
        examType: 'CK',
        date: '2026-01-15',
        startTime: '07:30',
        room: 'B4-301',
      },
    ],
  };

  store.mergeSyncedData('stinfo', stinfoPayload);
  // Second identical sync must be idempotent (zero duplicates)
  const afterStinfo = store.mergeSyncedData('stinfo', stinfoPayload);

  assert.equal(afterStinfo.profile.studentId, '2410001');
  assert.equal(afterStinfo.courses.EE1009.status, 'completed');
  assert.equal(afterStinfo.courses.EE1009.grade10, 9.0);
  assert.equal(afterStinfo.courses.EE1009.manualOverride, true);
  assert.equal(afterStinfo.courses.MT1003.status, 'completed');
  assert.equal(afterStinfo.courses.MT1003.letter, 'B+');
  assert.equal(afterStinfo.courses.MT1003.grade4, 3.5);
  assert.equal(afterStinfo.timetable.length, 1);
  assert.equal(afterStinfo.exams.length, 1);
  assert.equal(afterStinfo.syncMeta.stinfo.status, 'ok');
  assert.ok(afterStinfo.syncMeta.stinfo.lastSyncAt);

  // Manual source CAN override an existing manualOverride entry
  const afterManual = store.mergeSyncedData('manual', {
    courses: [{ code: 'EE1009', status: 'completed', grade10: 9.6 }],
  });
  assert.equal(afterManual.courses.EE1009.grade10, 9.6);
  assert.equal(afterManual.courses.EE1009.letter, 'A+');

  // LMS sync: deadlines idempotency + preserve local completed: true
  store.mergeSyncedData('lms', {
    lmsCourses: [{ lmsId: '101', courseCode: 'EE2035', name: 'Mạch điện tử' }],
    deadlines: [
      {
        id: 'dl-1',
        courseCode: 'EE2035',
        title: 'Lab 1 Report',
        dueAt: '2026-01-10T23:59:00Z',
        completed: true,
      },
    ],
  });
  const afterLmsResync = store.mergeSyncedData('lms', {
    lmsCourses: [{ lmsId: '101', courseCode: 'EE2035', name: 'Mạch điện tử (Updated)' }],
    deadlines: [
      {
        id: 'dl-1',
        courseCode: 'EE2035',
        title: 'Lab 1 Report',
        dueAt: '2026-01-10T23:59:00Z',
        completed: false,
      },
    ],
  });
  assert.equal(afterLmsResync.lmsCourses.length, 1);
  assert.equal(afterLmsResync.lmsCourses[0].name, 'Mạch điện tử (Updated)');
  assert.equal(afterLmsResync.deadlines.length, 1);
  assert.equal(afterLmsResync.deadlines[0].completed, true);

  // ĐKMH sync idempotency
  const dkmhPayload = {
    dkmhWindows: [
      { semester: 'HK252', title: 'Đợt 1', startAt: '2026-01-05T08:00:00Z' },
    ],
    dkmhSections: [
      { courseCode: 'EE3201', group: 'L01', credits: 3, campus: 'CS1' },
    ],
  };
  store.mergeSyncedData('dkmh', dkmhPayload);
  const afterDkmh = store.mergeSyncedData('dkmh', dkmhPayload);
  assert.equal(afterDkmh.dkmhWindows.length, 1);
  assert.equal(afterDkmh.dkmhSections.length, 1);
  assert.equal(afterDkmh.syncMeta.dkmh.status, 'ok');

  assert.throws(() => store.mergeSyncedData('invalid_source', {}), /không hợp lệ/i);
});

test('academic-store: CRUD methods, reminder settings deep merge & alert dedup', (t) => {
  const dir = createTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  // Course summary
  const s1 = store.saveCourseSummary('ee3201', {
    overview: 'Tổng quan thiết kế vi mạch CMOS',
    keyTopics: ['CMOS Inverter', 'Layout', 'SPICE'],
  });
  assert.equal(s1.summaries.EE3201.code, 'EE3201');
  assert.equal(s1.summaries.EE3201.keyTopics.length, 3);

  // Roadmap
  const s2 = store.saveRoadmap({ track: 'digital_rtl_soc', semesters: [] });
  assert.equal(s2.roadmap.track, 'digital_rtl_soc');
  assert.ok(s2.roadmap.updatedAt);

  // ĐKMH plan save, update, delete
  const s3 = store.saveDkmhPlan({ id: 'plan-1', name: 'Phương án sáng', totalCredits: 17 });
  assert.equal(s3.savedPlans.length, 1);
  const s4 = store.saveDkmhPlan({ id: 'plan-1', name: 'Phương án sáng (chốt)', totalCredits: 18 });
  assert.equal(s4.savedPlans.length, 1);
  assert.equal(s4.savedPlans[0].totalCredits, 18);
  const s5 = store.deleteDkmhPlan('plan-1');
  assert.equal(s5.savedPlans.length, 0);

  // Reminder upsert & delete
  const r1 = store.upsertReminder({
    id: 'rem-1',
    title: 'Nộp bài tập EE2035',
    category: 'lms',
    courseCode: 'ee2035',
    dueAt: '2026-01-20T12:00:00Z',
  });
  assert.equal(r1.reminders.length, 1);
  assert.equal(r1.reminders[0].courseCode, 'EE2035');
  assert.equal(r1.reminders[0].enabled, true);

  const r2 = store.upsertReminder({ id: 'rem-1', title: 'Nộp bài tập EE2035 (Sửa)', enabled: false });
  assert.equal(r2.reminders.length, 1);
  assert.equal(r2.reminders[0].courseCode, 'EE2035');
  assert.equal(r2.reminders[0].enabled, false);
  const r3 = store.deleteReminder('rem-1');
  assert.equal(r3.reminders.length, 0);

  // Reminder settings deep merge preserves untouched nested fields
  const cfg = store.updateReminderSettings({
    ntfy: { enabled: true, topic: 'mybk-student-123' },
    quietHours: { enabled: false },
    lmsOffsetsMinutes: [180, 4320, 1440, 180, -5],
  });
  assert.equal(cfg.reminderSettings.ntfy.enabled, true);
  assert.equal(cfg.reminderSettings.ntfy.topic, 'mybk-student-123');
  assert.equal(cfg.reminderSettings.ntfy.serverUrl, 'https://ntfy.sh');
  assert.equal(cfg.reminderSettings.quietHours.enabled, false);
  assert.equal(cfg.reminderSettings.quietHours.start, '23:00');
  assert.deepEqual(cfg.reminderSettings.lmsOffsetsMinutes, [4320, 1440, 180]);

  // Alert deduplication
  assert.equal(store.hasAlertFired('lms:dl-1:4320'), false);
  store.markAlertFired('lms:dl-1:4320', '2026-01-07T23:59:00Z');
  assert.equal(store.hasAlertFired('lms:dl-1:4320'), true);
});

test('academic-store: computeProgressSummary GPA, 0-credit exclusion, elective overflow & bottlenecks', (t) => {
  const dir = createTempDir(t);
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  // Verify grade conversion helpers
  assert.deepEqual(grade10To4AndLetter(9.5), { grade4: 4.0, letter: 'A+', passed: true });
  assert.deepEqual(grade10To4AndLetter(8.5), { grade4: 4.0, letter: 'A', passed: true });
  assert.deepEqual(grade10To4AndLetter(8.0), { grade4: 3.5, letter: 'B+', passed: true });
  assert.deepEqual(grade10To4AndLetter(7.0), { grade4: 3.0, letter: 'B', passed: true });
  assert.deepEqual(grade10To4AndLetter(3.9), { grade4: 0.0, letter: 'F', passed: false });
  assert.equal(letterToGrade4('B+'), 3.5);
  assert.equal(letterToGrade4('UNKNOWN'), null);

  // Compulsory completed: MT1003 (4 TC, 8.5 -> 4.0), EE2033 (3 TC, 7.5 -> 3.0) => 7 TC
  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 8.5 });
  store.updateCourseStatus('EE2033', { status: 'completed', grade10: 7.5 });

  // Compulsory in-progress: EE2035 (3 TC)
  store.updateCourseStatus('EE2035', { status: 'in_progress' });

  // Zero-credit completed: MI1003 (0 TC, 9.0), PE1017 (0 TC, 9.5) — must NOT affect credits or GPA
  store.updateCourseStatus('MI1003', { status: 'completed', grade10: 9.0 });
  store.updateCourseStatus('PE1017', { status: 'completed', grade10: 9.5 });

  // Group B: 2 courses completed (6 TC total) -> 3 TC counts toward Group B, 3 TC overflows into Free!
  store.updateCourseStatus('IM1023', { status: 'completed', grade10: 8.0 }); // 3 TC, 3.5
  store.updateCourseStatus('IM1025', { status: 'completed', grade10: 8.0 }); // 3 TC, 3.5

  // Group C: 1 course completed (3 TC) -> fills Group C (3 TC)
  store.updateCourseStatus('EN1003', { status: 'completed', grade10: 9.0 }); // 3 TC, 4.0

  // Group A: 4 courses completed (12 TC) -> 9 TC counts toward Group A, 3 TC overflows into Free!
  store.updateCourseStatus('EE3213', { status: 'completed', grade10: 8.5 }); // 3 TC, 4.0
  store.updateCourseStatus('EE3215', { status: 'completed', grade10: 8.5 }); // 3 TC, 4.0
  store.updateCourseStatus('EE3217', { status: 'completed', grade10: 8.5 }); // 3 TC, 4.0
  store.updateCourseStatus('EE3227', { status: 'completed', grade10: 8.5 }); // 3 TC, 4.0

  // Non-curriculum passed course (4 TC) -> overflows Free (3+3+4 = 10 TC, capped at 9 TC!)
  store.updateCourseStatus('CO1005', {
    name: 'Nhập môn Điện toán',
    credits: 4,
    status: 'completed',
    grade10: 8.0, // 3.5
  });

  const summary = store.computeProgressSummary();

  // Credit accounting:
  // Compulsory: 4 + 3 = 7
  // Group B: min(6, 3) = 3 (overflow 3)
  // Group C: min(3, 3) = 3 (overflow 0)
  // Group A: min(12, 9) = 9 (overflow 3)
  // Free: min(4 + 3 + 3 = 10, 9) = 9
  // Total counted completed = 7 + 3 + 3 + 9 + 9 = 31 TC
  assert.equal(summary.totalRequired, 132);
  assert.equal(summary.completedCredits, 31);
  assert.equal(summary.inProgressCredits, 3);
  assert.equal(summary.remainingCredits, 132 - 31);

  assert.equal(summary.electiveProgress.groupB.completed, 3);
  assert.equal(summary.electiveProgress.groupB.remaining, 0);
  assert.equal(summary.electiveProgress.groupC.completed, 3);
  assert.equal(summary.electiveProgress.groupC.remaining, 0);
  assert.equal(summary.electiveProgress.groupA.completed, 9);
  assert.equal(summary.electiveProgress.groupA.remaining, 0);
  assert.equal(summary.electiveProgress.free.overflowCredits, 6);
  assert.equal(summary.electiveProgress.free.rawCompleted, 10);
  assert.equal(summary.electiveProgress.free.completed, 9);
  assert.equal(summary.electiveProgress.free.remaining, 0);

  // Non-credit flags
  assert.equal(summary.nonCreditProgress.gdqpDone, true);
  assert.equal(summary.nonCreditProgress.pe1Done, true);
  assert.equal(summary.nonCreditProgress.pe2Done, false);

  // Weighted GPA across all 32 completed credit-bearing credits (0-credit MI1003/PE1017 excluded):
  // Numerator (10-scale): 4*8.5 + 3*7.5 + 3*8.0 + 3*8.0 + 3*9.0 + 12*8.5 + 4*8.0
  // = 34 + 22.5 + 24 + 24 + 27 + 102 + 32 = 265.5 / 32 = 8.296875 -> 8.30
  assert.equal(summary.gpa10, 8.3);
  // Numerator (4-scale): 4*4.0 + 3*3.0 + 3*3.5 + 3*3.5 + 3*4.0 + 12*4.0 + 4*3.5
  // = 16 + 9 + 10.5 + 10.5 + 12 + 48 + 14 = 120 / 32 = 3.75
  assert.equal(summary.gpa4, 3.75);

  // Bottleneck courses: EE2033 is completed so excluded; EE2035 & EE1009 are at the top!
  assert.ok(summary.bottleneckCourses.length > 0);
  assert.equal(
    summary.bottleneckCourses.some((b) => b.code === 'EE2033'),
    false
  );
  assert.equal(summary.bottleneckCourses[0].code, 'EE2035');
  assert.equal(summary.bottleneckCourses[0].blocksCapstone, true);
  assert.equal(summary.bottleneckCourses[0].eligible, true);
});

test('curriculum-data (R2 regression): non-string code guards & bottleneck traversal stops at completed intermediates', () => {
  // Defect 1: normalizeCode non-string guard
  const nullProto = Object.create(null);
  assert.equal(getCourseByCode(['EE1009']), null);
  assert.equal(getCourseByCode(12345), null);
  assert.equal(getCourseByCode({}), null);
  assert.equal(getCourseByCode(nullProto), null);

  assert.deepEqual(evaluateEligibility(nullProto, [], []), {
    eligible: false,
    blockedByTQ: [],
    missingSHT: [],
    missingKN: [],
  });
  const eligWithJunk = evaluateEligibility('EE2035', [nullProto, ['EE1009'], 'EE2033'], [nullProto]);
  assert.equal(eligWithJunk.eligible, true);
  assert.deepEqual(eligWithJunk.blockedByTQ, []);

  assert.deepEqual(getDownstreamDependents(nullProto), {
    direct: [],
    transitive: [],
    blocksCapstone: false,
  });
  assert.equal(computeBottleneckScore(nullProto, []), 0);

  // Defect 2: computeBottleneckScore stops traversal at already-completed intermediate nodes
  assert.equal(computeBottleneckScore('LA1003', ['LA1005']), 0);
  assert.equal(computeBottleneckScore('EE2033', ['EE2035']), 0);

  // Completing a later intermediate node strictly reduces score while remaining > 0
  const fullLA = computeBottleneckScore('LA1003', []);
  const partialLA = computeBottleneckScore('LA1003', ['LA1007']);
  assert.ok(partialLA > 0);
  assert.ok(partialLA < fullLA);
});

test('academic-store (R2 regression): upsertReminder partial updates, normalizeState hardening & course grade/status transitions', (t) => {
  const dir = createTempDir(t);
  const dbPath = path.join(dir, 'r2-regression-db.json');
  const store = createAcademicStore(dbPath);

  // Defect 3: upsertReminder preserves courseCode & enabled on partial updates
  const rem1 = store.upsertReminder({
    title: 'Submit Lab',
    courseCode: 'mt1003',
    enabled: false,
  });
  const remId = rem1.reminders[0].id;
  assert.equal(rem1.reminders[0].courseCode, 'MT1003');
  assert.equal(rem1.reminders[0].enabled, false);

  const rem2 = store.upsertReminder({ id: remId, title: 'Submit Lab 1 (Urgent)' });
  assert.equal(rem2.reminders[0].title, 'Submit Lab 1 (Urgent)');
  assert.equal(rem2.reminders[0].courseCode, 'MT1003');
  assert.equal(rem2.reminders[0].enabled, false);

  // Explicit empty courseCode still clears it
  const rem3 = store.upsertReminder({ id: remId, courseCode: '' });
  assert.equal(rem3.reminders[0].courseCode, '');
  assert.equal(rem3.reminders[0].enabled, false);

  // Defect 5a: Clearing grade10 to null or '' clears stale grade4 & letter
  store.updateCourseStatus('MT1003', { status: 'completed', grade10: 8.5 });
  assert.equal(store.getState().courses.MT1003.grade4, 4.0);
  assert.equal(store.getState().courses.MT1003.letter, 'A');

  const cleared = store.updateCourseStatus('MT1003', { grade10: null });
  assert.equal(cleared.courses.MT1003.grade10, null);
  assert.equal(cleared.courses.MT1003.grade4, null);
  assert.equal(cleared.courses.MT1003.letter, '');
  assert.equal(store.computeProgressSummary().gpa4, null);

  // Defect 5b: in_progress course auto-promotes to completed/failed when graded without explicit status
  store.mergeSyncedData('stinfo', {
    courses: [
      { code: 'EE2033', status: 'in_progress' },
      { code: 'EE2035', status: 'in_progress' },
    ],
  });
  assert.equal(store.getState().courses.EE2033.status, 'in_progress');
  assert.equal(store.getState().courses.EE2035.status, 'in_progress');

  const promoted = store.mergeSyncedData('stinfo', {
    courses: [
      { code: 'EE2033', grade10: 8.5 },
      { code: 'EE2035', grade10: 3.5 },
    ],
  });
  assert.equal(promoted.courses.EE2033.status, 'completed');
  assert.equal(promoted.courses.EE2033.letter, 'A');
  assert.equal(promoted.courses.EE2035.status, 'failed');
  assert.equal(promoted.courses.EE2035.letter, 'F');

  // Defect 4a: normalizeState guards malformed nested types against arrays/primitives
  const malformedDbPath = path.join(dir, 'malformed-nested.json');
  fs.writeFileSync(
    malformedDbPath,
    JSON.stringify({
      profile: ['bad', 'array'],
      roadmap: ['also', 'array'],
      summaries: ['bad'],
      firedAlerts: ['bad'],
      reminderSettings: { quietHours: { start: '99:99', end: '06:30' } },
      syncMeta: { stinfo: 'not-object', lms: ['arr'] },
      courses: {
        '  ': { status: 'completed' },
        mt1003: { code: 'mt1003', status: 'completed', grade10: 8.0, credits: 4, semesterTaken: 'HK241' },
      },
    }),
    'utf8'
  );
  const malformedStore = createAcademicStore(malformedDbPath);
  const loaded = malformedStore.getState();
  assert.equal('0' in loaded.profile, false);
  assert.equal(loaded.profile.majorCode, 'TKVM');
  assert.equal(loaded.roadmap, null);
  assert.deepEqual(loaded.summaries, {});
  assert.deepEqual(loaded.firedAlerts, {});
  assert.equal(loaded.reminderSettings.quietHours.start, '23:00');
  assert.equal('0' in loaded.syncMeta.stinfo, false);
  assert.equal(loaded.syncMeta.stinfo.status, 'idle');
  assert.equal('0' in loaded.syncMeta.lms, false);

  // Defect 4b: Lowercase course keys normalized on load (no duplicates or double-counted credits)
  assert.deepEqual(Object.keys(loaded.courses), ['MT1003']);
  assert.equal(loaded.courses.MT1003.code, 'MT1003');
  malformedStore.updateCourseStatus('MT1003', { status: 'completed', grade10: 9.0 });
  const afterUpdate = malformedStore.getState();
  assert.deepEqual(Object.keys(afterUpdate.courses), ['MT1003']);
  assert.equal(malformedStore.computeProgressSummary().completedCredits, 4);

  // Both lowercase & uppercase keys in loaded JSON merge deterministically without double-counting
  const dupKeyDbPath = path.join(dir, 'dup-course-keys.json');
  fs.writeFileSync(
    dupKeyDbPath,
    JSON.stringify({
      courses: {
        MT1003: { code: 'MT1003', status: 'completed', grade10: 9.0, credits: 4 },
        mt1003: { code: 'mt1003', status: 'completed', grade10: 7.0, credits: 4, semesterTaken: 'HK241' },
      },
    }),
    'utf8'
  );
  const dupStore = createAcademicStore(dupKeyDbPath);
  const dupState = dupStore.getState();
  assert.deepEqual(Object.keys(dupState.courses), ['MT1003']);
  assert.equal(dupState.courses.MT1003.grade10, 9.0);
  assert.equal(dupState.courses.MT1003.semesterTaken, 'HK241');
  assert.equal(dupStore.computeProgressSummary().completedCredits, 4);
});

