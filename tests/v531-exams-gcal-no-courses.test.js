const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('v5.3.1: Courses tab is removed and Exam Schedule filters near-today exams in Google Calendar view', () => {
  const root = path.join(__dirname, '..');
  const htmlSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'index.html'), 'utf8');
  const rendererSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'renderer.js'), 'utf8');
  const plannerSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'study-planner.js'), 'utf8');

  assert.equal(htmlSrc.includes('data-tab="courses"'), false, 'index.html must not render Môn học tab');
  assert.equal(rendererSrc.includes("'planner:courses'"), false, 'renderer.js must not expose planner:courses');

  assert.ok(plannerSrc.includes('gcal-exam-event'), 'study-planner.js must render Google Calendar exam events');
  assert.ok(plannerSrc.includes('exam-week-select'), 'study-planner.js must include exam week stepper');
  assert.ok(plannerSrc.includes('btn-exam-view'), 'study-planner.js must include calendar/list toggle for exams');

  // Execute study-planner.js in sandbox to test window.filterNearExams
  const sandbox = {
    window: {},
    document: { getElementById: () => null },
    localStorage: { getItem: () => null, setItem: () => {} },
  };
  vm.runInNewContext(plannerSrc, sandbox);
  assert.equal(typeof sandbox.window.filterNearExams, 'function');

  const nowMs = new Date(2026, 11, 29, 10, 0, 0).getTime(); // 29/12/2026 10:00
  const exams = [
    { id: 'old', courseCode: 'MT1003', name: 'Giải tích 1', date: '15/05/2026', time: '07:30' },
    { id: 'yesterday', courseCode: 'PH1003', name: 'Vật lý 1', date: '28/12/2026', time: '09:00' },
    { id: 'today', courseCode: 'EE1009', name: 'Thiết kế số', date: '29/12/2026', time: '13:30 - 15:00', room: 'H6-302' },
    { id: 'nextWeek', courseCode: 'EE2081', name: 'Ngôn ngữ lập trình', date: '05/01/2027', time: '07:30', room: 'B4-201' },
    { id: 'tooFar', courseCode: 'EE3021', name: 'Môn kỳ sau', date: '20/03/2027', time: '09:00' },
  ];

  const near = sandbox.window.filterNearExams(exams, nowMs, 45);
  assert.deepEqual(
    near.map((e) => e.id),
    ['today', 'nextWeek'],
    'filterNearExams must keep only exams from today up to 45 days ahead in chronological order',
  );
  assert.equal(near[0]._startHour, 13.5);
  assert.equal(near[0]._endHour, 15);
  assert.equal(near[1]._startHour, 7.5);
  assert.equal(near[1]._endHour, 9);
});
