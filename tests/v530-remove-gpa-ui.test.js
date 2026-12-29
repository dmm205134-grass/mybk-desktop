const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('v5.3.0: GPA calculation and GPA chart UI are removed while Exam Schedule & Timetable remain wired', () => {
  const root = path.join(__dirname, '..');
  const plannerSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'study-planner.js'), 'utf8');
  const rendererSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'renderer.js'), 'utf8');

  assert.doesNotThrow(() => new vm.Script(plannerSrc), 'study-planner.js must compile cleanly');
  assert.doesNotThrow(() => new vm.Script(rendererSrc), 'renderer.js must compile cleanly');

  const removedPlannerStrings = [
    'panel-gpa-chart',
    'gpa-line-svg',
    'Biểu đồ GPA theo học kỳ',
    'GPA tích lũy',
    'Mô phỏng kỳ tới',
    'Mô phỏng học cải thiện GPA',
    'Giữ GPA cao',
  ];
  for (const s of removedPlannerStrings) {
    assert.equal(plannerSrc.includes(s), false, `study-planner.js must not contain "${s}"`);
  }

  const requiredPlannerStrings = [
    'data-open-panel="exams"',
    'panel-exams-schedule',
    'Lịch thi sắp tới',
    'data-open-panel="timetable"',
  ];
  for (const s of requiredPlannerStrings) {
    assert.ok(plannerSrc.includes(s), `study-planner.js must contain "${s}"`);
  }

  assert.equal(rendererSrc.includes("'planner:gpa'"), false, "renderer.js must not contain 'planner:gpa'");
  assert.equal(rendererSrc.includes('Biểu đồ GPA'), false, "renderer.js must not contain 'Biểu đồ GPA'");
  assert.ok(rendererSrc.includes("'planner:exams'"), "renderer.js must contain 'planner:exams'");
  assert.ok(rendererSrc.includes('Lịch thi sắp tới'), "renderer.js must contain 'Lịch thi sắp tới'");
});
