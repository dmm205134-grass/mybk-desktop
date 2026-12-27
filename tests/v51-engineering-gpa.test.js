const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('v5.1 P0.3: CSP-safe Programmer/Bitwise & IEEE-754 32-bit float calculator', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'study-tools.js'), 'utf8');
  assert.equal(src.includes('eval('), false);
  assert.equal(src.includes('Function('), false);

  const sandbox = { window: {}, document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem: () => {} } };
  vm.runInNewContext(src, sandbox);

  // Base conversion
  const c = sandbox.window.convertBaseInteger('255', 10);
  assert.equal(c.hex, '0xFF');
  assert.equal(c.bin, '11111111');
  assert.equal(c.oct, '0o377');

  const cHex = sandbox.window.convertBaseInteger('0x1A', 10);
  assert.equal(cHex.dec, '26');

  // Bitwise ops
  assert.equal(sandbox.window.computeBitwiseOp('0xF0', 'AND', '0x3C', 10).hex, '0x30');
  assert.equal(sandbox.window.computeBitwiseOp('0xF0', 'OR', '0x0F', 10).hex, '0xFF');
  assert.equal(sandbox.window.computeBitwiseOp('0xAA', 'XOR', '0xFF', 10).hex, '0x55');
  assert.equal(sandbox.window.computeBitwiseOp('1', '<<', '4', 10).dec, '16');
  assert.equal(sandbox.window.computeBitwiseOp('32', '>>', '2', 10).dec, '8');
  assert.equal(sandbox.window.computeBitwiseOp('0', 'NOT', '0', 10).dec, '-1');

  // IEEE-754 32-bit float: -12.375 -> 0xC1460000
  const f = sandbox.window.float32ToIeee754('-12.375');
  assert.equal(f.hex, 'C1460000');
  assert.equal(f.sign, '1');
  assert.equal(f.exponentBits, '10000010');
  assert.equal(f.exponentUnbiased, 3);

  const back = sandbox.window.ieee754HexToFloat32('C1460000');
  assert.equal(back.value, -12.375);
});

test('v5.1 P0.3: simulateRetakeGpa computes cumulative GPA delta and strictly excludes PE/GDQP', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'study-planner.js'), 'utf8');
  const sandbox = { window: {}, document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem: () => {} } };
  vm.runInNewContext(src, sandbox);

  const courses = [
    { code: 'MT1003', credits: 4, status: 'completed', grade10: 5.5, grade4: 2.0 },
    { code: 'PH1003', credits: 4, status: 'completed', grade10: 8.5, grade4: 4.0 },
    { code: 'PE1003', credits: 2, status: 'completed', grade10: 10.0, grade4: 4.0 }, // Must be excluded
    { code: 'MI1003', credits: 4, status: 'completed', grade10: 10.0, grade4: 4.0 }, // Must be excluded
  ];

  // Current: (4*2.0 + 4*4.0) / 8 = 3.00
  // Retake MT1003 to 8.5 (4.0) -> (4*4.0 + 4*4.0) / 8 = 4.00 (+1.00)
  const sim = sandbox.window.simulateRetakeGpa(courses, { MT1003: 8.5 });
  assert.equal(sim.totalCredits, 8);
  assert.equal(sim.currentGpa4, 3.0);
  assert.equal(sim.projectedGpa4, 4.0);
  assert.equal(sim.delta4, 1.0);
  assert.equal(sim.modifiedCount, 1);
});

test('v5.1.1: phantom 0.0 grades without letter F are not marked failed and failed rows do not drag semester GPA chart', () => {
  const { normalizeStInfoPayload } = require('../src/main/portal-sync');
  const { analyzeLearningStyle } = require('../src/main/learning-profile');

  // Simulate StInfo payload with a bare 0 (no letter F) vs explicit F
  const normalized = normalizeStInfoPayload({
    courses: [
      { code: 'EE2023', name: 'Untaken', credits: 3, grade10: '0', letter: '' },
      { code: 'EE2025', name: 'Real Fail', credits: 3, grade10: '0', letter: 'F', semesterTaken: 'HK251' },
      { code: 'MT1003', name: 'Giai tich 1', credits: 4, grade10: '8.5', letter: 'A', semesterTaken: 'HK252' },
    ],
  });
  const byCode = Object.fromEntries(normalized.courses.map((c) => [c.code, c]));
  assert.equal(byCode.EE2023.status, 'not_started');
  assert.equal(byCode.EE2023.grade10, null);
  assert.equal(byCode.EE2025.status, 'failed');

  // Even if legacy academic-db.json already has phantom failed 0.0 rows without semester,
  // analyzeLearningStyle must exclude them from GPA buckets and retakeCandidates.
  const analysis = analyzeLearningStyle({
    courses: {
      EE2023: { code: 'EE2023', credits: 3, status: 'failed', grade10: 0, grade4: 0, letter: 'F' },
      MT1003: { code: 'MT1003', credits: 4, status: 'completed', grade10: 8.5, grade4: 4.0, semesterTaken: '' },
    },
  });
  assert.equal(analysis.retakeCandidates.some((x) => x.code === 'EE2023'), false);
  const khac = analysis.gpaHistory.find((s) => s.semester === 'KHAC');
  assert.ok(khac);
  assert.equal(khac.gpa10, 8.5);
});

test('v5.1.2: semester transcript skips creditless Đã đạt rows, wipes stale non-manual data, and weights credit-bearing grades', () => {
  const os = require('os');
  const { normalizeStInfoPayload } = require('../src/main/portal-sync');
  const { createAcademicStore } = require('../src/main/academic-store');
  const { analyzeLearningStyle } = require('../src/main/learning-profile');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v512-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    // Seed stale corrupt course + manual override course
    store.mergeSyncedData('stinfo', {
      courses: [{ code: 'STALE999', name: 'Stale', credits: 3, status: 'failed', grade10: 0 }],
    });
    store.mergeSyncedData('manual', {
      courses: [{ code: 'MAN101', name: 'Manual', credits: 2, status: 'completed', grade10: 9.0, manualOverride: true }],
    });

    const payload = normalizeStInfoPayload({
      courses: [
        { code: 'PE1003', name: 'GDTC', credits: '', grade10: '', letter: 'Đã đạt', semesterTaken: 'HK251' },
        { code: 'MT1003', name: 'Giai tich 1', credits: 4, grade10: '8.0', letter: 'B+', semesterTaken: 'HK251' },
        { code: 'PH1003', name: 'Vat ly 1', credits: 4, grade10: '2.0', letter: 'F', semesterTaken: 'HK251' },
      ],
    });
    assert.equal(payload.replaceStaleTranscript, true);
    const pe = payload.courses.find((c) => c.code === 'PE1003');
    assert.ok(pe);
    assert.equal(pe.grade10, null);
    assert.equal(pe.grade4, null);

    store.mergeSyncedData('stinfo', payload);
    const state = store.getState();
    assert.equal(Boolean(state.courses.STALE999), false, 'Stale automated course must be wiped');
    assert.equal(Boolean(state.courses.MAN101), true, 'Manual override course must be preserved');

    const analysis = analyzeLearningStyle(state);
    const hk251 = analysis.gpaHistory.find((s) => s.semester === 'HK251');
    assert.ok(hk251);
    // Weighted average of 4*8.0 + 4*2.0 / 8 = 5.0
    assert.equal(hk251.gpa10, 5.0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


