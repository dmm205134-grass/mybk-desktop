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
