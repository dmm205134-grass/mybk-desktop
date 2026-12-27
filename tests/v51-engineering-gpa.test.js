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
