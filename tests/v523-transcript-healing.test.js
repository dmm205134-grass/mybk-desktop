const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const {
  buildStInfoExtractScript,
  normalizeStInfoPayload,
  normalizeLmsPayload,
  cleanLmsCourseName,
} = require('../src/main/portal-sync');
const { createAcademicStore } = require('../src/main/academic-store');
const { analyzeLearningStyle } = require('../src/main/learning-profile');

test('v5.2.3: normalizeState self-heals poisoned academic-db.json on load', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v523-heal-'));
  try {
    const dbPath = path.join(tmpDir, 'academic-db.json');
    const poisoned = {
      version: 1,
      profile: {
        name: 'Test Student',
        gpa4: 3.8,
        completedCredits: 42,
      },
      lmsCourses: [
        {
          id: '201',
          courseCode: 'EE1010',
          shortName: '79738_EE1010_004118_CLC',
          name: 'Course name Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG (CLC_HK261) [CC01,CC04,CC06] Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG ...',
          semester: 'HK261',
        },
        {
          id: '202',
          courseCode: 'EE1009',
          shortName: '79738_EE1009_004374_CLC',
          name: 'Digital Designs (EE1009)_Trần Phương Thảo',
          semester: 'HK261',
        },
        {
          id: '203',
          shortName: '79738_LCN_DD_002976_CTTA',
          name: 'Lớp Chủ nhiệm (LCN)_PHAN VÕ KIM ANH (CTTA_HK261)',
          semester: 'HK261',
        },
      ],
      courses: {
        CH1003: {
          code: 'CH1003',
          name: 'Hóa đại cương',
          credits: 0,
          status: 'failed',
          grade10: 3,
          grade4: 0,
          letter: '',
          semesterTaken: '',
          manualOverride: false,
        },
        EE1001: {
          code: 'EE1001',
          name: 'Nhập môn về kỹ thuật',
          credits: 0,
          status: 'completed',
          grade10: null,
          grade4: null,
          letter: '',
          semesterTaken: '',
          manualOverride: false,
        },
        EE1009: {
          code: 'EE1009',
          name: 'Thiết kế số',
          credits: 1,
          status: 'in_progress',
          grade10: null,
          grade4: null,
          letter: '',
          semesterTaken: 'HK261',
          manualOverride: false,
        },
        EE1010: {
          code: 'EE1010',
          name: 'Course name Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG (CLC_HK261) [CC01,CC04,CC06] Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG ...',
          credits: 0,
          status: 'in_progress',
          grade10: null,
          grade4: null,
          letter: '',
          semesterTaken: 'HK261',
          manualOverride: false,
        },
        // 6 additional poisoned Chưa rõ HK failed ghosts (grade4: 0, credits: 0)
        MT1003: { code: 'MT1003', name: 'Giải tích 1', credits: 0, status: 'failed', grade10: 4, grade4: 0, semesterTaken: '', manualOverride: false },
        MT1005: { code: 'MT1005', name: 'Giải tích 2', credits: 0, status: 'failed', grade10: 4, grade4: 0, semesterTaken: '', manualOverride: false },
        MT1007: { code: 'MT1007', name: 'Đại số tuyến tính', credits: 0, status: 'failed', grade10: 3, grade4: 0, semesterTaken: '', manualOverride: false },
        MT1009: { code: 'MT1009', name: 'Phương pháp tính', credits: 0, status: 'failed', grade10: 3, grade4: 0, semesterTaken: '', manualOverride: false },
        PH1003: { code: 'PH1003', name: 'Vật lý 1', credits: 0, status: 'failed', grade10: 4, grade4: 0, semesterTaken: '', manualOverride: false },
        PH1007: { code: 'PH1007', name: 'Thí nghiệm Vật lý', credits: 0, status: 'failed', grade10: 1, grade4: 0, semesterTaken: '', manualOverride: false },
      },
      termSummaries: {
        HK252: { semester: 'HK252', termGpa4: 3.9, termCredits: 14, cumulativeGpa4: 3.8, cumulativeCredits: 37 },
        HK253: { semester: 'HK253', termGpa4: 4.0, termCredits: 5, cumulativeGpa4: 3.8, cumulativeCredits: 42 },
      },
    };
    fs.writeFileSync(dbPath, JSON.stringify(poisoned, null, 2), 'utf8');

    const store = createAcademicStore(dbPath);
    const st = store.getState();

    // Poisoned un-semestered failed ghosts & 0-TC completed record purged
    assert.equal(st.courses.CH1003, undefined);
    assert.equal(st.courses.EE1001, undefined);
    assert.equal(st.courses.MT1003, undefined);
    assert.equal(st.courses.PH1007, undefined);

    // LCN stripped from persisted lmsCourses
    assert.equal(st.lmsCourses.some((c) => /LCN/i.test(`${c.shortName || ''} ${c.name || ''}`)), false);

    // Credits healed
    assert.equal(st.courses.EE1009.credits, 3);
    assert.equal(st.courses.EE1010.credits, 1);
    assert.equal(
      st.courses.EE1010.name,
      'Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG (CLC_HK261) [CC01,CC04,CC06]',
    );

    // Analysis has zero unassigned GPA courses
    const analysis = analyzeLearningStyle(st);
    assert.equal(analysis.unassignedGpaCourses.length, 0);

    // Official completedCredits and gpa4 preferred
    const prog = store.computeProgressSummary();
    assert.equal(prog.completedCredits, 42);
    assert.equal(prog.gpa4, 3.8);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5.2.3: StInfo rejects CTĐT checklist table, self-repairs shifted transcript columns, and builds official termSummaries', () => {
  const makeCell = (text, colspan = null) => ({
    innerText: text,
    textContent: text,
    getAttribute: (attr) => (attr === 'colspan' ? colspan : null),
  });
  const makeRow = (cells) => ({
    querySelectorAll: (sel) => (sel.includes('td') || sel.includes('th') ? cells : []),
    innerText: cells.map((c) => c.innerText).join(' '),
    textContent: cells.map((c) => c.textContent).join(' '),
  });

  // Table 1: CTĐT checklist table (generic Học kỳ 1..4, unstudied courses, no real grades)
  const ctdtHeader = makeRow([
    makeCell('Stt'),
    makeCell('Mã môn học'),
    makeCell('Tên môn học'),
    makeCell('Số tín chỉ'),
    makeCell('Điểm'),
  ]);
  const ctdtRows = [
    makeRow([makeCell('Học kỳ 1')]),
    makeRow([makeCell('1'), makeCell('MT1003'), makeCell('Giải tích 1'), makeCell('4'), makeCell('')]),
    makeRow([makeCell('2'), makeCell('PH1003'), makeCell('Vật lý 1'), makeCell('4'), makeCell('')]),
    makeRow([makeCell('Học kỳ 2')]),
    makeRow([makeCell('3'), makeCell('MT1005'), makeCell('Giải tích 2'), makeCell('4'), makeCell('')]),
    makeRow([makeCell('4'), makeCell('EE1007'), makeCell('Vật lý bán dẫn'), makeCell('4'), makeCell('')]),
    makeRow([makeCell('Học kỳ 3')]),
    makeRow([makeCell('5'), makeCell('EE3021'), makeCell('Chưa học 1'), makeCell('3'), makeCell('')]),
    makeRow([makeCell('Học kỳ 4')]),
    makeRow([makeCell('6'), makeCell('EE3025'), makeCell('Chưa học 2'), makeCell('3'), makeCell('')]),
  ];
  const ctdtTable = {
    querySelectorAll: (sel) => (sel.includes('tr') ? [ctdtHeader, ...ctdtRows] : []),
    querySelector: () => null,
    previousElementSibling: { innerText: 'Chương trình đào tạo', textContent: 'Chương trình đào tạo', previousElementSibling: null },
    parentElement: null,
  };

  // Table 2: Real "Bảng điểm học kỳ" with intentionally shifted/swapped headers
  // Header says ["Stt", "Mã môn học", "Tên môn học", "Tín chỉ", "Điểm tổng kết", "Ghi chú"]
  // while actual data cells are [stt, code, name, score, letter, credits, pass, status, group, note]
  const transcriptHeader = makeRow([
    makeCell('Stt'),
    makeCell('Mã môn học'),
    makeCell('Tên môn học'),
    makeCell('Tín chỉ'),
    makeCell('Điểm tổng kết'),
    makeCell('Ghi chú'),
  ]);
  const transcriptRows = [
    makeRow([makeCell('Năm học 2025 - 2026 / Học kỳ 3'), makeCell('3.8'), makeCell('42'), makeCell('Tích lũy chung')]),
    makeRow([makeCell('4.0'), makeCell('5'), makeCell('Tích lũy học kỳ')]),
    makeRow([makeCell('1'), makeCell('SP1031'), makeCell('Triết học Mác - Lênin'), makeCell('8.5'), makeCell('A'), makeCell('3'), makeCell('✓'), makeCell(''), makeCell('DT03'), makeCell('')]),
    makeRow([makeCell('2'), makeCell('SP1007'), makeCell('Pháp luật VN đại cương'), makeCell('8.7'), makeCell('A'), makeCell('2'), makeCell('✓'), makeCell(''), makeCell('DT05'), makeCell('')]),
    makeRow([makeCell('Năm học 2025 - 2026 / Học kỳ 2'), makeCell('3.8'), makeCell('37'), makeCell('Tích lũy chung')]),
    makeRow([makeCell('3.9'), makeCell('14'), makeCell('Tích lũy học kỳ')]),
    makeRow([makeCell('1'), makeCell('CH1003'), makeCell('Hóa đại cương'), makeCell('9.7'), makeCell('A+'), makeCell('3'), makeCell('✓'), makeCell(''), makeCell('CC01'), makeCell('')]),
    makeRow([makeCell('2'), makeCell('MT1005'), makeCell('Giải tích 2'), makeCell('9.9'), makeCell('A+'), makeCell('4'), makeCell('✓'), makeCell(''), makeCell('CC02'), makeCell('')]),
    makeRow([makeCell('3'), makeCell('MT1009'), makeCell('Phương pháp tính'), makeCell('8.7'), makeCell('A'), makeCell('3'), makeCell('✓'), makeCell(''), makeCell('CC02'), makeCell('')]),
    makeRow([makeCell('4'), makeCell('EE1007'), makeCell('Vật lý bán dẫn'), makeCell('8.3'), makeCell('B+'), makeCell('4'), makeCell('✓'), makeCell(''), makeCell('CC02'), makeCell('')]),
  ];
  const transcriptTable = {
    querySelectorAll: (sel) => (sel.includes('tr') ? [transcriptHeader, ...transcriptRows] : []),
    querySelector: () => null,
    previousElementSibling: { innerText: 'Bảng điểm học kỳ', textContent: 'Bảng điểm học kỳ', previousElementSibling: null },
    parentElement: null,
  };

  const sandbox = {
    location: { href: 'https://mybk.hcmut.edu.vn/app/he-thong-quan-ly/sinh-vien/ket-qua-hoc-tap' },
    document: {
      title: 'Bảng điểm học kỳ',
      body: { innerText: 'Bảng điểm học kỳ' },
      querySelectorAll: (sel) => (sel.includes('table') ? [ctdtTable, transcriptTable] : []),
    },
  };

  const raw = vm.runInNewContext(buildStInfoExtractScript(), sandbox);
  const norm = normalizeStInfoPayload(raw);

  assert.equal(norm.profile.gpa4, 3.8);
  assert.equal(norm.profile.completedCredits, 42);

  const byCode = Object.fromEntries(norm.courses.map((c) => [c.code, c]));
  // CTĐT-only unstudied courses must NOT leak in
  assert.equal(byCode.EE3021, undefined);
  assert.equal(byCode.EE3025, undefined);
  assert.equal(byCode.MT1003, undefined);
  assert.equal(byCode.PH1003, undefined);

  // Shifted header columns self-repaired via letter-grade anchor
  assert.deepEqual(
    { g: byCode.CH1003.grade10, l: byCode.CH1003.letter, c: byCode.CH1003.credits, s: byCode.CH1003.semesterTaken },
    { g: 9.7, l: 'A+', c: 3, s: 'HK252' },
  );
  assert.deepEqual(
    { g: byCode.MT1005.grade10, l: byCode.MT1005.letter, c: byCode.MT1005.credits, s: byCode.MT1005.semesterTaken },
    { g: 9.9, l: 'A+', c: 4, s: 'HK252' },
  );
  assert.deepEqual(
    { g: byCode.MT1009.grade10, l: byCode.MT1009.letter, c: byCode.MT1009.credits, s: byCode.MT1009.semesterTaken },
    { g: 8.7, l: 'A', c: 3, s: 'HK252' },
  );
  assert.deepEqual(
    { g: byCode.EE1007.grade10, l: byCode.EE1007.letter, c: byCode.EE1007.credits, s: byCode.EE1007.semesterTaken },
    { g: 8.3, l: 'B+', c: 4, s: 'HK252' },
  );

  // Official termSummaries captured
  assert.deepEqual(norm.termSummaries.HK252, {
    semester: 'HK252',
    termGpa4: 3.9,
    termCredits: 14,
    cumulativeGpa4: 3.8,
    cumulativeCredits: 37,
  });
  assert.deepEqual(norm.termSummaries.HK253, {
    semester: 'HK253',
    termGpa4: 4.0,
    termCredits: 5,
    cumulativeGpa4: 3.8,
    cumulativeCredits: 42,
  });

  // analyzeLearningStyle uses official termSummaries for GPA chart with no Chưa rõ HK point
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v523-chart-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    store.mergeSyncedData('stinfo', norm);
    const analysis = analyzeLearningStyle(store.getState());
    assert.equal(analysis.unassignedGpaCourses.length, 0);
    const hk252 = analysis.gpaHistory.find((p) => p.semester === 'HK252');
    const hk253 = analysis.gpaHistory.find((p) => p.semester === 'HK253');
    assert.ok(hk252 && hk253);
    assert.equal(hk252.gpa4, 3.9);
    assert.equal(hk252.cumulativeGpa4, 3.8);
    assert.equal(hk253.gpa4, 4.0);
    assert.equal(hk253.cumulativeGpa4, 3.8);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5.2.3: smart BK-LMS latest-semester filter drops older HKxxx courses and replaces stale lmsCourses', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v523-lms-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    store.mergeSyncedData('lms', {
      lmsCourses: [
        { id: 'old1', code: 'CH1003', courseCode: 'CH1003', name: 'Hóa đại cương (CH1003)_HK252', semester: 'HK252' },
        { id: 'old2', code: 'EE1007', courseCode: 'EE1007', name: 'Vật lý bán dẫn (EE1007)_HK252', semester: 'HK252' },
      ],
    });
    assert.equal(store.getState().lmsCourses.length, 2);

    const payload = normalizeLmsPayload({
      rawCourses: [
        { id: '1', shortName: '75000_CH1003_001_CLC', name: 'Hóa đại cương (CH1003) (CLC_HK252)' },
        { id: '2', shortName: '79738_EE1009_004374_CLC', name: 'Course name Digital Designs (EE1009)_Trần Phương Thảo (CLC_HK261) Digital Designs (EE1009)_Trần Phương Thảo' },
        { id: '3', shortName: '79738_EE1010_004118_CLC', name: 'Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG (CLC_HK261)' },
        { id: '4', shortName: '', name: 'Học kỳ (Semester) 1/2026-2027' },
      ],
    });

    assert.equal(payload.replaceStaleInProgress, true);
    assert.deepEqual(payload.lmsCourses.map((c) => c.code).sort(), ['EE1009', 'EE1010']);
    assert.equal(
      cleanLmsCourseName('Course name Digital Designs (EE1009)_Trần Phương Thảo (CLC_HK261) Digital Designs (EE1009)_Trần Phương Thảo ...'),
      'Digital Designs (EE1009)_Trần Phương Thảo (CLC_HK261)',
    );

    store.mergeSyncedData('lms', payload);
    const st = store.getState();
    assert.deepEqual(st.lmsCourses.map((c) => c.courseCode).sort(), ['EE1009', 'EE1010']);
    assert.equal(st.courses.CH1003.status, 'not_started');
    assert.equal(st.courses.EE1007.status, 'not_started');
    assert.equal(st.courses.EE1009.status, 'in_progress');
    assert.equal(st.courses.EE1010.status, 'in_progress');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5.2.3: resetSyncedAcademicData wipes synced data (including manualOverride courses) while preserving reminders and savedPlans', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v523-reset-'));
  try {
    const dbPath = path.join(tmpDir, 'academic-db.json');
    const store = createAcademicStore(dbPath);
    store.mergeSyncedData('stinfo', {
      profile: { gpa4: 3.8, gpa10: 9.1, completedCredits: 42 },
      courses: [
        { code: 'CH1003', name: 'Hóa đại cương', credits: 3, grade10: 9.7, letter: 'A+', status: 'completed', semesterTaken: 'HK252' },
        { code: 'EE3021', name: 'Manual Course', credits: 3, status: 'in_progress', manualOverride: true },
      ],
      termSummaries: {
        HK252: { semester: 'HK252', termGpa4: 3.9, termCredits: 14, cumulativeGpa4: 3.8, cumulativeCredits: 37 },
      },
      timetable: [{ courseCode: 'EE1009', day: 2, startPeriod: 1, endPeriod: 3, room: 'H1-101' }],
      exams: [{ courseCode: 'EE1009', date: '2026-12-20', room: 'H1-202' }],
    });
    store.mergeSyncedData('lms', {
      lmsCourses: [{ id: '2', code: 'EE1009', courseCode: 'EE1009', name: 'Digital Designs', semester: 'HK261' }],
    });
    store.saveRoadmap({ customLabel: 'My Plan', terms: { HK261: ['EE1009'] } });
    // Seed a reminder directly into db file
    const raw = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    raw.reminders = [{ id: 'r1', title: 'Nộp bài lab', dueAt: '2026-12-30T10:00:00Z' }];
    raw.savedPlans = [{ id: 'p1', name: 'Kế hoạch HK261' }];
    fs.writeFileSync(dbPath, JSON.stringify(raw, null, 2), 'utf8');

    const resetState = store.resetSyncedAcademicData();
    assert.deepEqual(resetState.courses, {});
    assert.deepEqual(resetState.lmsCourses, []);
    assert.deepEqual(resetState.termSummaries, {});
    assert.deepEqual(resetState.timetable, []);
    assert.deepEqual(resetState.exams, []);
    assert.equal(resetState.profile.gpa4, null);
    assert.equal(resetState.profile.gpa10, null);
    assert.equal(resetState.profile.completedCredits, null);
    assert.equal(resetState.reminders.length, 1);
    assert.equal(resetState.reminders[0].id, 'r1');
    assert.equal(resetState.savedPlans.length, 1);
    assert.equal(resetState.savedPlans[0].id, 'p1');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
