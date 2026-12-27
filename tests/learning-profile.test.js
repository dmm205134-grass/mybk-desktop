'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  analyzeLearningStyle,
  buildPersonalizedRoadmap,
  normalizeLearningProfile,
  normalizeRoadmapRules,
} = require('../src/main/learning-profile');
const { createAcademicStore } = require('../src/main/academic-store');

test('analyzeLearningStyle infers credit pace, summer term, domain strengths, non-curriculum courses, and retake candidates', () => {
  const state = {
    courses: {
      MT1003: { code: 'MT1003', name: 'Giải tích 1', credits: 4, status: 'completed', grade10: 8.5, letter: 'B+', semester: 'HK241' },
      PH1003: { code: 'PH1003', name: 'Vật lý 1', credits: 4, status: 'completed', grade10: 5.2, letter: 'D+', semester: 'HK241' },
      EE1009: { code: 'EE1009', name: 'Nhập môn Kỹ thuật Điện', credits: 3, status: 'completed', grade10: 9.0, letter: 'A', semester: 'HK241' },
      MT1005: { code: 'MT1005', name: 'Giải tích 2', credits: 4, status: 'completed', grade10: 8.0, letter: 'B', semester: 'HK242' },
      EE2033: { code: 'EE2033', name: 'Mạch điện', credits: 4, status: 'completed', grade10: 9.2, letter: 'A', semester: 'HK242' },
      SP1031: { code: 'SP1031', name: 'Triết học Mác - Lênin', credits: 3, status: 'completed', grade10: 7.0, letter: 'C+', semester: 'HK243' },
      CS9999: { code: 'CS9999', name: 'Môn tự chọn ngoài khung', credits: 3, status: 'completed', grade10: 8.8, letter: 'A', semester: 'HK242' },
      EE2035: { code: 'EE2035', name: 'Hệ thống số', credits: 3, status: 'failed', grade10: 3.5, letter: 'F', semester: 'HK242' },
    },
  };

  const analysis = analyzeLearningStyle(state);
  assert.equal(analysis.completedMainTerms, 2);
  assert.equal(analysis.avgCreditsPerMainTerm, 11);
  assert.equal(analysis.usesSummerTerm, true);
  assert.deepEqual(analysis.detectedSummerTerms, ['HK243']);
  assert.ok(analysis.nonCurriculumCourses.some((c) => c.code === 'CS9999'));
  assert.ok(analysis.retakeCandidates.some((c) => c.code === 'PH1003'));
  assert.ok(analysis.retakeCandidates.some((c) => c.code === 'EE2035'));
  assert.ok(analysis.insights.length >= 4);
});

test('buildPersonalizedRoadmap supports summer terms, genEdStrategy defer, custom courses, and warns on TQ pin violations', () => {
  const state = {
    courses: {
      MT1003: { code: 'MT1003', status: 'completed', credits: 4, semester: 'HK241' },
    },
    learningProfile: {
      targetCreditsMainTerm: 16,
      enableSummerTerm: true,
      targetCreditsSummer: 6,
      genEdStrategy: 'defer',
      graduationGoal: 'standard',
      maxHeavyPerTerm: 2,
    },
    customRoadmapRules: {
      pinnedCourses: {
        // EE3201 requires prerequisites not yet completed -> should trigger pinWarning
        EE3201: 'HK242',
      },
      customCourses: [
        { code: 'CO2003', name: 'Cấu trúc dữ liệu & Giải thuật', credits: 4, targetSemester: 'HK243 (Hè)' },
      ],
      retakeCodes: [],
    },
  };

  const plan = buildPersonalizedRoadmap(state);
  assert.ok(plan.semesters.length >= 3);
  assert.ok(plan.semesters.some((s) => s.isSummer), 'Must generate summer semester when enableSummerTerm is true');
  assert.ok(plan.pinWarnings.some((w) => w.code === 'EE3201'), 'Must warn when pinned course violates TQ prerequisites');
  const summerSem = plan.semesters.find((s) => s.semester === 'HK243 (Hè)');
  assert.ok(summerSem && summerSem.courses.includes('CO2003'), 'Custom non-curriculum course must be scheduled in its target summer term');
});

test('academic-store persists learningProfile, customRoadmapRules, custom courses, and lastSyncAllAt across reloads', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-lp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'academic-db.json');

  const store1 = createAcademicStore(dbPath);
  store1.updateLearningProfile({
    targetCreditsMainTerm: 18,
    enableSummerTerm: true,
    genEdStrategy: 'spread',
    autoSyncOnStartup: true,
  });
  store1.updateCustomRoadmapRules({ pinCourse: { code: 'SP1031', semester: 'HK263 (Hè)' }, toggleRetakeCode: 'PH1003' });
  store1.addCustomCourse({ code: 'CO2003', name: 'DSA', credits: 4, targetSemester: 'HK263 (Hè)' });
  store1.setSyncAllTimestamp('2026-12-26T10:00:00.000Z');

  const store2 = createAcademicStore(dbPath);
  const st = store2.getState();
  assert.equal(st.learningProfile.targetCreditsMainTerm, 18);
  assert.equal(st.learningProfile.enableSummerTerm, true);
  assert.equal(st.learningProfile.genEdStrategy, 'spread');
  assert.equal(st.learningProfile.autoSyncOnStartup, true);
  assert.equal(st.customRoadmapRules.pinnedCourses.SP1031, 'HK263 (Hè)');
  assert.deepEqual(st.customRoadmapRules.retakeCodes, ['PH1003']);
  assert.equal(st.customRoadmapRules.customCourses.length, 1);
  assert.equal(st.lastSyncAllAt, '2026-12-26T10:00:00.000Z');

  store2.removeCustomCourse('CO2003');
  assert.equal(store2.getState().customRoadmapRules.customCourses.length, 0);

  // Sanity check normalizers
  assert.equal(normalizeLearningProfile({ targetCreditsMainTerm: 999 }).targetCreditsMainTerm, 24);
  assert.deepEqual(normalizeRoadmapRules(null).customCourses, []);
});

test('buildPersonalizedRoadmap covers full 132 TC with balanced 14-18 TC main semesters (zero 2-3 TC intermediate orphan terms)', () => {
  for (const track of ['balanced', 'digital_rtl_soc', 'analog_rf', 'verification_embedded']) {
    const plan = buildPersonalizedRoadmap({ learningProfile: { targetCreditsMainTerm: 16 } }, { track });
    const totalScheduled = plan.semesters.reduce((sum, s) => sum + s.totalCredits, 0);
    assert.equal(totalScheduled, 132, `Track ${track} must schedule full 132 credits, got ${totalScheduled}`);
    assert.equal(plan.unscheduled.length, 0, `Track ${track} must have 0 unscheduled courses`);

    // Every non-final main term must have >= 13 TC (no 2-3 TC broken terms!)
    for (let i = 0; i < plan.semesters.length - 1; i += 1) {
      const sem = plan.semesters[i];
      if (!sem.isSummer) {
        assert.ok(
          sem.totalCredits >= 13,
          `Track ${track} intermediate term ${sem.semester} has only ${sem.totalCredits} TC`
        );
      }
    }
  }
});

test('academic-store sanitizes non-HCMUT deadline codes like CC03 and infers in_progress from LMS/timetable', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v42-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  store.mergeSyncedData('lms', {
    lmsCourses: [{ code: 'EE3201', courseCode: 'EE3201', name: 'Thiết kế Vi mạch số', url: 'https://lms.hcmut.edu.vn/course/view.php?id=101' }],
    deadlines: [
      { courseCode: 'CC03', title: 'Submission CC03', dueAt: '2025-12-02T16:59:00.000Z' },
      { courseCode: 'EE3201', title: 'Lab 5', dueAt: '2027-02-01T16:59:00.000Z' },
    ],
  });

  const st = store.getState();
  assert.equal(st.courses.EE3201.status, 'in_progress', 'Synced LMS course must auto-set in_progress');
  const cc03 = st.deadlines.find((d) => d.title === 'Submission CC03');
  assert.equal(cc03.courseCode, '', 'Group code CC03 must be sanitized to empty string');

  store.clearDeadlines('past');
  assert.equal(store.getState().deadlines.length, 1, 'clearDeadlines(past) must drop expired deadlines');
});

test('parseValidHcmutSemester rejects bogus HK801/course codes and analyzeLearningStyle builds cumulative gpaHistory', () => {
  const { parseValidHcmutSemester } = require('../src/main/learning-profile');
  assert.equal(parseValidHcmutSemester('HK801'), null);
  assert.equal(parseValidHcmutSemester('EE2081'), null);
  assert.equal(parseValidHcmutSemester('800'), null);
  assert.equal(parseValidHcmutSemester('HK252').id, 'HK252');
  assert.equal(parseValidHcmutSemester('HK253').label, 'HK253 (Hè)');
  assert.equal(parseValidHcmutSemester('241').id, 'HK241');

  const analysis = analyzeLearningStyle({
    courses: {
      MT1003: { code: 'MT1003', name: 'Giải tích 1', credits: 4, status: 'completed', grade10: 8.5, grade4: 4.0, letter: 'A', semester: 'HK241' },
      PH1003: { code: 'PH1003', name: 'Vật lý 1', credits: 4, status: 'completed', grade10: 7.5, grade4: 3.0, letter: 'B', semester: 'HK242' },
    },
  });
  assert.equal(analysis.gpaHistory.length, 2);
  assert.equal(analysis.gpaHistory[0].gpa4, 4.0);
  assert.equal(analysis.gpaHistory[1].gpa4, 3.0);
  assert.equal(analysis.gpaHistory[1].cumulativeGpa4, 3.5);
  assert.equal(analysis.gpaHistory[1].courses.length, 1);
});

test('buildPersonalizedRoadmap supports 3 modes (ai/curriculum/manual), startSemester, extra summer terms, 2-way unschedule, and full electiveCatalog', () => {
  // 1. Manual sandbox mode leaves semesters empty and puts all compulsory in dockCompulsory
  const manualPlan = buildPersonalizedRoadmap(
    {
      learningProfile: { roadmapMode: 'manual', startSemester: 'HK252' },
      customRoadmapRules: {
        extraSemesters: ['HK253 (Hè)'],
        pinnedCourses: { EE3201: 'HK253 (Hè)' },
      },
    }
  );
  assert.equal(manualPlan.mode, 'manual');
  assert.equal(manualPlan.startSemester, 'HK252');
  assert.ok(manualPlan.semesters.some((s) => s.semester === 'HK253 (Hè)' && s.courses.includes('EE3201')));
  assert.ok(manualPlan.dockCompulsory.length > 20, 'Manual mode must place unscheduled compulsory courses in Dock');
  assert.ok(manualPlan.electiveCatalog.groupA.courses.length >= 6, 'Elective catalog must list Group A courses');
  assert.ok(manualPlan.electiveCatalog.groupB.courses.length >= 3, 'Elective catalog must list Group B courses');
  assert.ok(manualPlan.electiveCatalog.groupC.courses.length >= 2, 'Elective catalog must list Group C courses');

  // 2. Bogus HK801 semester in synced data must never produce HK801/HK802 labels
  const cleanPlan = buildPersonalizedRoadmap({
    courses: {
      EE2081: { code: 'EE2081', status: 'in_progress', semester: 'HK800' },
    },
  });
  for (const sem of cleanPlan.semesters) {
    assert.ok(!/^HK[789]\d{2}/.test(sem.semester), `Found bogus semester label: ${sem.semester}`);
  }

  // 3. Curriculum mode follows catalog sequence and respects unscheduledCodes
  const currPlan = buildPersonalizedRoadmap({
    learningProfile: { roadmapMode: 'curriculum', startSemester: 'HK252' },
    customRoadmapRules: { unscheduledCodes: ['SP1031'] },
  });
  assert.equal(currPlan.mode, 'curriculum');
  assert.ok(currPlan.dockCompulsory.some((c) => c.code === 'SP1031'), 'Unscheduled course must move to Dock');
});

test('v4.5.0: reads semesterTaken + 5-digit/Vietnamese semesters, excludes PE/MI/SA/SK from GPA, parses HCMUT pipe weeks, and supports adding main semesters in manual mode', () => {
  const { parseValidHcmutSemester, isNonGpaCourse } = require('../src/main/learning-profile');
  const { parseWeeks, normalizeStInfoPayload } = require('../src/main/portal-sync');

  // 1. 5-digit & Vietnamese semester strings
  assert.equal(parseValidHcmutSemester('20261').id, 'HK261');
  assert.equal(parseValidHcmutSemester('Học kỳ 1 năm học 2024 - 2025').id, 'HK241');
  assert.equal(parseValidHcmutSemester('Học kỳ hè năm học 2024-2025').id, 'HK243');
  assert.equal(parseValidHcmutSemester('Học kỳ 2 (2025-2026)').id, 'HK252');

  // 2. Non-GPA course exclusion (even unknown PE codes with credits > 0)
  assert.equal(isNonGpaCourse('PE1009', { credits: 1 }), true);
  assert.equal(isNonGpaCourse('PE2099', { credits: 2 }), true);
  assert.equal(isNonGpaCourse('MI1003', { credits: 4 }), true);
  assert.equal(isNonGpaCourse('SA0002', { credits: 0 }), true);
  assert.equal(isNonGpaCourse('SK2001', { credits: 0 }), true);
  assert.equal(isNonGpaCourse('EE2033', { credits: 3 }), false);

  // 3. Per-semester GPA splits cleanly using semesterTaken AND completely ignores PE/MI/SA/SK
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v45-'));
  const store = createAcademicStore(path.join(tmpDir, 'db.json'));
  store.mergeSyncedData('stinfo', {
    courses: [
      { code: 'MT1003', name: 'Giải tích 1', credits: 4, status: 'completed', grade10: 9.0, grade4: 4.0, letter: 'A', semesterTaken: '20241' },
      { code: 'PE1009', name: 'Bóng đá 1', credits: 1, status: 'completed', grade10: 5.0, grade4: 1.5, letter: 'D+', semesterTaken: '20241' },
      { code: 'PE2099', name: 'Thể dục tự chọn', credits: 2, status: 'completed', grade10: 5.0, grade4: 1.5, letter: 'D+', semesterTaken: '20242' },
      { code: 'PH1003', name: 'Vật lý 1', credits: 4, status: 'completed', grade10: 7.5, grade4: 3.0, letter: 'B', semesterTaken: 'Học kỳ 2 năm học 2024 - 2025' },
      { code: 'EE2033', name: 'Giải tích mạch', credits: 3, status: 'completed', grade10: 8.2, grade4: 3.5, letter: 'B+', semesterTaken: '20251' },
    ],
  });
  const progress = store.computeProgressSummary();
  // GPA must exclude PE1009 & PE2099: (4*4 + 4*3 + 3*3.5) / 11 = 38.5 / 11 = 3.50
  assert.equal(progress.gpa4, 3.5);

  const analysis = analyzeLearningStyle(store.getState());
  assert.equal(analysis.gpaHistory.length, 3, 'Must split into 3 individual semesters HK241, HK242, HK251');
  assert.deepEqual(analysis.gpaHistory.map((h) => h.semester), ['HK241', 'HK242', 'HK251']);
  assert.equal(analysis.gpaHistory[0].gpa4, 4.0, 'HK241 GPA must ignore PE1009');
  assert.equal(analysis.gpaHistory[1].gpa4, 3.0, 'HK242 GPA must ignore PE2099');
  assert.equal(analysis.gpaHistory[2].gpa4, 3.5);
  assert.equal(analysis.retakeCandidates.some((c) => c.code.startsWith('PE')), false, 'PE must never appear in retake suggestions');

  // 4. Pipe-separated HCMUT weeks from real StInfo timetable
  assert.deepEqual(parseWeeks('35|36|37|38|39|--|--|--|43|44|45|46|47|48|49|50|'), [35, 36, 37, 38, 39, 43, 44, 45, 46, 47, 48, 49, 50]);
  assert.deepEqual(parseWeeks('--|--|--|38|--|40|--|--|--|44|--|46|--|48|-|50|'), [38, 40, 44, 46, 48, 50]);
  assert.deepEqual(parseWeeks('--|--|37|'), [37]);

  const normalized = normalizeStInfoPayload({
    rawTimetableRows: [
      { code: 'EE2082', name: 'Ngôn ngữ lập trình', group: 'CC05', day: '4', periods: '2 - 6', room: 'B1-114', campus: 'BK-CS1', weeks: '--|--|--|38|--|40|--|--|--|44|--|46|--|48|-|50|', semester: '20261' },
      { code: 'SP1033', name: 'Kinh tế Chính trị', group: 'CC01', day: '7', periods: '2 - 3', room: 'B4-305', campus: 'BK-CS1', weeks: '--|--|37|', semester: '20261' },
    ],
  });
  assert.equal(normalized.timetable.length, 2);
  assert.equal(normalized.timetable[0].semester, 'HK261');
  assert.deepEqual(normalized.timetable[0].weeks, [38, 40, 44, 46, 48, 50]);
  assert.deepEqual(normalized.timetable[1].weeks, [37]);

  // 5. Manual mode supports adding main semesters (e.g. HK291, HK292) alongside summer semesters in chronological order
  const manualWithMain = buildPersonalizedRoadmap({
    learningProfile: { roadmapMode: 'manual', startSemester: 'HK252' },
    customRoadmapRules: {
      extraSemesters: ['HK291', 'HK263 (Hè)', 'HK292'],
    },
  });
  const ids = manualWithMain.semesters.map((s) => s.id);
  assert.ok(ids.includes('HK291') && ids.includes('HK292') && ids.includes('HK263'), 'Must include added main & summer semesters');
  assert.ok(ids.indexOf('HK263') < ids.indexOf('HK291') && ids.indexOf('HK291') < ids.indexOf('HK292'), 'Must be sorted chronologically');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

