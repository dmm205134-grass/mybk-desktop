const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { normalizeLmsPayload } = require('../src/main/portal-sync');
const { createAcademicStore } = require('../src/main/academic-store');

test('v5.2.0: normalizeLmsPayload skips LCN (Lớp Chủ nhiệm), keeps only current semester group, and resets stale in_progress', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v52-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));

    // Seed stale phantom in_progress courses (like EE3021, EE3201, PE1027) + a manual override
    store.mergeSyncedData('lms', {
      lmsCourses: [
        { code: 'EE3021', name: 'Old phantom' },
        { code: 'PE1027', name: 'Quần vợt' },
      ],
    });
    store.mergeSyncedData('manual', {
      courses: [{ code: 'EE3211', name: 'Manual InProg', status: 'in_progress', manualOverride: true }],
    });

    const payload = normalizeLmsPayload({
      rawCourses: [
        {
          id: '101',
          shortName: '79738_EE1009_004374_CLC',
          name: 'Digital Designs (EE1009)_Trần Phương Thảo',
          semesterGroup: 'Học kỳ (Semester) 1/2026-2027',
        },
        {
          id: '102',
          shortName: '79738_LCN_DD_002976_CTTA',
          name: 'Lớp Chủ nhiệm (LCN)_PHAN VÕ KIM ANH (CTTA_HK261)',
          semesterGroup: 'Học kỳ (Semester) 1/2026-2027',
        },
        {
          id: '103',
          shortName: '79738_EE2081_004359_CLC',
          name: 'Programming Languages (EE2081)_Cao Khả Bảo Khánh',
          semesterGroup: 'Học kỳ (Semester) 1/2026-2027',
        },
        {
          id: '099',
          shortName: '70001_EE3021_001111_CLC',
          name: 'Older Semester Course (EE3021)',
          semesterGroup: 'Học kỳ (Semester) 2/2025-2026',
        },
      ],
    });

    assert.equal(payload.replaceStaleInProgress, true);
    const codes = payload.lmsCourses.map((c) => c.code);
    assert.deepEqual(codes.sort(), ['EE1009', 'EE2081']);

    store.mergeSyncedData('lms', payload);
    const st = store.getState();
    assert.equal(st.courses.EE1009.status, 'in_progress');
    assert.equal(st.courses.EE2081.status, 'in_progress');
    assert.equal(st.courses.EE3021.status, 'not_started', 'Stale automated in_progress must reset to not_started');
    assert.equal(st.courses.PE1027.status, 'not_started', 'Stale automated PE in_progress must reset to not_started');
    assert.equal(st.courses.EE3211.status, 'in_progress', 'Manual override must be preserved');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5.2.1: StInfo colspan="2" on Điểm tổng kết, 4-cell semester summary, and HCMUT codes 11/12/13/21', () => {
  const vm = require('vm');
  const { buildStInfoExtractScript, normalizeStInfoPayload } = require('../src/main/portal-sync');

  // Replicate exact table from user screenshot (image_2.png):
  // Header has 9 columns ("Điểm tổng kết" is 1 header cell spanning 2 data cells: score + letter)
  // Data rows have 10 cells!
  const makeRow = (texts, tag = 'td') => ({
    querySelectorAll: (sel) =>
      sel.includes(tag) || sel.includes('td') || sel.includes('th')
        ? texts.map((t) => ({ innerText: t, textContent: t, getAttribute: () => null }))
        : [],
    innerText: texts.join(' '),
    textContent: texts.join(' '),
  });

  const headerRow = makeRow(['Stt', 'Mã môn học', 'Tên môn học', 'Điểm tổng kết', 'Tín chỉ', 'Đạt', 'Tình trạng', 'Nhóm', 'Ghi chú'], 'th');
  const dataRows = [
    makeRow(['Năm học 2025 - 2026 / Học kỳ 3', '3.8', '42', 'Tích lũy chung']),
    makeRow(['4.0', '5', 'Tích lũy học kỳ']),
    makeRow(['1', 'SP1031', 'Triết học Mác - Lênin', '8.5', 'A', '3', '✓', '', 'DT03', '']),
    makeRow(['2', 'SP1007', 'Pháp luật Việt Nam Đại cương', '8.7', 'A', '2', '✓', '', 'DT05', '']),
    makeRow(['Năm học 2025 - 2026 / Học kỳ 2', '3.8', '37', 'Tích lũy chung']),
    makeRow(['4', 'EE1007', 'Vật lý Bán dẫn', '8.3', 'B+', '4', '✓', '', 'CC02', '']),
    makeRow(['6', 'MI1003', 'Giáo dục Quốc phòng', '21', 'DT', '0', '✓', '', '', '']),
    makeRow(['7', 'LA1003', 'Anh văn 1', '12', 'MT', '2', '✓', '', '', '']),
    makeRow(['8', 'EE2099', 'Môn rớt', '11', 'F', '3', '', '', '', '']),
    makeRow(['9', 'EE2098', 'Môn vắng thi', '13', 'VT', '3', '', '', '', '']),
  ];

  const fakeTable = {
    querySelectorAll: (sel) => (sel.includes('tr') ? [headerRow, ...dataRows] : []),
    querySelector: () => null,
    parentElement: null,
  };
  const sandbox = {
    location: { href: 'https://mybk.hcmut.edu.vn/app/he-thong-quan-ly/sinh-vien/ket-qua-hoc-tap' },
    document: {
      title: 'Kết quả học tập',
      body: { innerText: 'Kết quả học tập' },
      querySelectorAll: (sel) => (sel.includes('table') ? [fakeTable] : []),
    },
  };

  const raw = vm.runInNewContext(buildStInfoExtractScript(), sandbox);
  const norm = normalizeStInfoPayload(raw);

  assert.equal(norm.profile.gpa4, 3.8);
  assert.equal(norm.profile.completedCredits, 42);

  const byCode = Object.fromEntries(norm.courses.map((c) => [c.code, c]));
  // Credits must NOT be shifted to letter or grade!
  assert.equal(byCode.SP1031.credits, 3);
  assert.equal(byCode.SP1031.grade10, 8.5);
  assert.equal(byCode.SP1031.letter, 'A');
  assert.equal(byCode.SP1031.semesterTaken, 'HK253');

  assert.equal(byCode.EE1007.credits, 4);
  assert.equal(byCode.EE1007.grade10, 8.3);
  assert.equal(byCode.EE1007.semesterTaken, 'HK252');

  // 12 (MT) & 21 (DT) -> completed, excluded from GPA (grade10=null, grade4=null)
  assert.equal(byCode.LA1003.credits, 2);
  assert.equal(byCode.LA1003.status, 'completed');
  assert.equal(byCode.LA1003.grade10, null);
  assert.equal(byCode.MI1003.status, 'completed');
  assert.equal(byCode.MI1003.grade10, null);

  // 11 (F) & 13 (VT) -> failed, 0.0
  assert.equal(byCode.EE2099.status, 'failed');
  assert.equal(byCode.EE2099.grade10, 0);
  assert.equal(byCode.EE2098.status, 'failed');
  assert.equal(byCode.EE2098.grade10, 0);
});

test('v5.2.2: null/0 credits never overwrite catalog credits, official profile.gpa4 is preferred, and Moodle duplicated titles are cleaned', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v522-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    store.mergeSyncedData('stinfo', {
      profile: { gpa4: 3.8, completedCredits: 42 },
      courses: [
        { code: 'CH1003', name: 'Hóa đại cương', credits: null, grade10: 9.7, letter: 'A+', status: 'completed', semesterTaken: 'HK252' },
        { code: 'EE1001', name: 'Nhập môn Về kỹ thuật', credits: 0, grade10: 9.4, letter: 'A', status: 'completed', semesterTaken: 'HK251' },
      ],
    });
    const st = store.getState();
    assert.equal(st.courses.CH1003.credits, 3, 'null credits must fall back to catalog (3 TC), not 0');
    assert.equal(st.courses.EE1001.credits, 3, 'spurious 0 credits must preserve catalog (3 TC)');

    const prog = store.computeProgressSummary();
    assert.equal(prog.gpa4, 3.8, 'official profile.gpa4 from MyBK Tích lũy chung must be preferred');

    const lms = normalizeLmsPayload({
      rawCourses: [
        {
          id: '201',
          shortName: '79738_EE1010_004118_CLC',
          name: 'Course name Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG (CLC_HK261) [CC01] Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG',
        },
      ],
    });
    assert.equal(lms.lmsCourses[0].name, 'Digital Designs (Lab) (EE1010)_NGUYỄN TUẤN HÙNG (CLC_HK261) [CC01]');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


