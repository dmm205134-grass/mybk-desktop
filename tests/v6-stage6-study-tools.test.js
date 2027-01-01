'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const { computeSm2Next, createFlashcardsStore } = require('../src/main/flashcards-store');
const { summarizePomodoroWeek, createPomodoroStore } = require('../src/main/pomodoro-store');
const { createAcademicStore } = require('../src/main/academic-store');
const { createReminderEngine } = require('../src/main/reminder-engine');
const { createBackupArchive, restoreBackupToDir } = require('../src/main/backup-manager');

const ROOT = path.join(__dirname, '..');

function loadStudyToolsWindowSandbox(extraWindow = {}) {
  const code = fs.readFileSync(path.join(ROOT, 'src/renderer/study-tools.js'), 'utf8');
  const sandbox = {
    window: { ...extraWindow },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      documentElement: { getAttribute: () => 'dark', style: { setProperty: () => {} } },
      body: { classList: { toggle: () => {} } },
    },
    localStorage: { getItem: () => null, setItem: () => {} },
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    ArrayBuffer,
    DataView,
    encodeURIComponent,
    decodeURIComponent,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window;
}

test('v6 Stage 6: computeSm2Next & createFlashcardsStore schedule SM-2 intervals, deduplicate cards, and persist flashcards.json', () => {
  const t0 = new Date('2027-01-01T08:00:00.000Z');

  // 1st good review (q=4): interval 1d, reps=1, EF=2.5
  const s1 = computeSm2Next({}, 4, t0);
  assert.equal(s1.repetitions, 1);
  assert.equal(s1.intervalDays, 1);
  assert.equal(s1.easeFactor, 2.5);

  // 2nd good review (q=5): interval 6d, reps=2, EF=2.6
  const s2 = computeSm2Next(s1, 5, new Date('2027-01-02T08:00:00.000Z'));
  assert.equal(s2.repetitions, 2);
  assert.equal(s2.intervalDays, 6);
  assert.equal(s2.easeFactor, 2.6);

  // 3rd review (q=4): interval round(6 * 2.6) = 16d, reps=3
  const s3 = computeSm2Next(s2, 4, new Date('2027-01-08T08:00:00.000Z'));
  assert.equal(s3.repetitions, 3);
  assert.equal(s3.intervalDays, 16);

  // Forgotten review (q=1): resets repetitions to 0 and intervalDays to 1, EF never drops below 1.3
  const sFail = computeSm2Next({ repetitions: 4, intervalDays: 30, easeFactor: 1.32 }, 1, t0);
  assert.equal(sFail.repetitions, 0);
  assert.equal(sFail.intervalDays, 1);
  assert.equal(sFail.easeFactor, 1.3);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s6-fc-'));
  try {
    const store = createFlashcardsStore(tmpDir);
    const batch = store.upsertBatch(
      [
        {
          courseCode: 'EE1009',
          courseName: 'Kỹ thuật số',
          front: 'Setup time là gì?',
          back: 'Thời gian dữ liệu phải ổn định trước cạnh tích cực của xung clock.',
          source: 'exam',
          sourceRef: 'exam1:q1',
        },
        {
          courseCode: 'MT1003',
          courseName: 'Giải tích 1',
          front: 'Đạo hàm của $\\sin(x)$',
          back: '$\\cos(x)$',
          source: 'notes',
        },
      ],
      t0
    );
    assert.equal(batch.addedCount, 2);
    assert.equal(batch.summary.dueCount, 2);
    assert.ok(fs.existsSync(path.join(tmpDir, 'flashcards.json')));

    // Review first card so its due date moves to tomorrow
    const firstId = batch.cards.find((c) => c.courseCode === 'EE1009').id;
    const reviewed = store.reviewCard(firstId, 4, t0);
    assert.equal(reviewed.card.sm2.intervalDays, 1);
    assert.equal(reviewed.summary.dueCount, 1); // Only MT1003 remains due at t0

    // Re-upserting same sourceRef updates content without resetting SM-2 progress
    const dedup = store.upsertCard(
      {
        courseCode: 'EE1009',
        courseName: 'Kỹ thuật số',
        front: 'Setup time ($t_{su}$) là gì?',
        back: 'Khoảng thời gian tối thiểu dữ liệu ổn định trước cạnh clock.',
        source: 'exam',
        sourceRef: 'exam1:q1',
      },
      t0
    );
    assert.equal(dedup.isNew, false);
    assert.equal(dedup.card.sm2.repetitions, 1);
    assert.equal(dedup.summary.totalCards, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6 Stage 6: Reminder Engine dispatches daily SM-2 due flashcard alerts while strictly respecting Quiet Hours', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s6-rem-'));
  try {
    const academicStore = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    const flashcardsStore = createFlashcardsStore(tmpDir);

    const createdTime = new Date(2027, 0, 2, 20, 0, 0); // Jan 2, 2027 20:00 local
    flashcardsStore.upsertCard(
      {
        courseCode: 'EE3201',
        courseName: 'Cơ sở TKVM',
        front: 'Hiệu ứng kênh ngắn trong MOSFET?',
        back: 'DIBL, vận tốc bão hòa và suy giảm điện áp ngưỡng.',
        source: 'notes',
      },
      createdTime
    );

    const notifications = [];
    const engine = createReminderEngine({
      store: academicStore,
      flashcardsStore,
      onInAppNotify: (alert) => notifications.push(alert),
    });

    // At 23:30 local (inside default Quiet Hours 23:00-06:30): must NOT fire and must NOT burn alertKey
    const quietTime = new Date(2027, 0, 2, 23, 30, 0);
    const firedAtNight = await engine.checkNow(quietTime);
    assert.equal(firedAtNight.some((a) => a.category === 'flashcards_due'), false);

    // At 08:15 next morning (outside Quiet Hours): fires once with EE3201 count
    const morningTime = new Date(2027, 0, 3, 8, 15, 0);
    const firedMorning = await engine.checkNow(morningTime);
    const fcAlert = firedMorning.find((a) => a.category === 'flashcards_due');
    assert.ok(fcAlert, 'Expected flashcards_due reminder in the morning');
    assert.match(fcAlert.body, /EE3201 \(1\)/);

    // Re-checking later the same day does not spam a duplicate alert
    const firedNoon = await engine.checkNow(new Date(2027, 0, 3, 12, 0, 0));
    assert.equal(firedNoon.some((a) => a.category === 'flashcards_due'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6 Stage 6: Pomodoro store records per-course sessions, computes 7-day weekly stats & streak, and survives encrypted backup', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s6-pomo-'));
  const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s6-pomo-res-'));
  try {
    const pomoStore = createPomodoroStore(tmpDir);
    const fcStore = createFlashcardsStore(tmpDir);

    const dayMinus2 = new Date(2027, 0, 3, 10, 0, 0);
    const dayMinus1 = new Date(2027, 0, 4, 14, 0, 0);
    const today = new Date(2027, 0, 5, 16, 0, 0);

    pomoStore.recordSession({ courseCode: 'EE1009', courseName: 'Kỹ thuật số', durationMin: 25 }, dayMinus2);
    pomoStore.recordSession({ courseCode: 'EE1009', courseName: 'Kỹ thuật số', durationMin: 50 }, dayMinus1);
    pomoStore.recordSession({ courseCode: 'MT1003', courseName: 'Giải tích 1', durationMin: 25 }, today);

    fcStore.upsertCard({ courseCode: 'EE1009', front: 'Flip-flop D', back: 'Lưu 1 bit dữ liệu' }, today);

    const stats = pomoStore.getWeeklyStats(today);
    assert.equal(stats.todayMinutes, 25);
    assert.equal(stats.todaySessions, 1);
    assert.equal(stats.weekMinutes, 100);
    assert.equal(stats.weekSessions, 3);
    assert.equal(stats.streakDays, 3);
    assert.equal(stats.dailySeries.length, 7);
    assert.equal(stats.byCourse[0].courseCode, 'EE1009');
    assert.equal(stats.byCourse[0].minutes, 75);
    assert.equal(stats.byCourse[0].percent, 75);

    // Verify encrypted Backup/Restore round-trips flashcards.json & pomodoro-stats.json
    const { envelope, fileNames } = createBackupArchive(tmpDir, { password: 'Stage6Password!' });
    assert.ok(fileNames.includes('flashcards.json'));
    assert.ok(fileNames.includes('pomodoro-stats.json'));

    restoreBackupToDir(restoreDir, JSON.stringify(envelope), { password: 'Stage6Password!' });
    const restoredPomo = createPomodoroStore(restoreDir).getWeeklyStats(today);
    const restoredFc = createFlashcardsStore(restoreDir).getAll(today);
    assert.equal(restoredPomo.weekMinutes, 100);
    assert.equal(restoredFc.cards.length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(restoreDir, { recursive: true, force: true });
  }
});

test('v6 Stage 6: Split Notes code highlighter (C, Verilog/SV, Python, R, JS), strict Mermaid SVG sanitizer/renderer & Note-to-Flashcard parser are CSP-safe', () => {
  const rawToolsSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/study-tools.js'), 'utf8');
  assert.equal(rawToolsSrc.includes('eval('), false);
  assert.equal(rawToolsSrc.includes('Function('), false);

  const win = loadStudyToolsWindowSandbox();

  // Language normalization for C, SystemVerilog, Python, R, JS
  assert.equal(win.normalizeHighlightLang('sv'), 'verilog');
  assert.equal(win.normalizeHighlightLang('SystemVerilog'), 'verilog');
  assert.equal(win.normalizeHighlightLang('c'), 'c');
  assert.equal(win.normalizeHighlightLang('py'), 'python');
  assert.equal(win.normalizeHighlightLang('r'), 'r');
  assert.equal(win.normalizeHighlightLang('js'), 'javascript');

  // Offline syntax highlighting escapes HTML & highlights Verilog/R/C tokens cleanly
  const svBlock = win.renderNoteCodeBlock(
    "module cnt(input logic clk);\n  always_ff @(posedge clk) q <= 4'b1010;\nendmodule",
    'systemverilog'
  );
  assert.ok(svBlock.includes('SYSTEMVERILOG'));
  assert.ok(svBlock.includes('always_ff'));
  assert.ok(svBlock.includes('vsc-control'));

  const cBlock = win.renderNoteCodeBlock('#include <stdio.h>\nint main(void) { return 0; }', 'c');
  assert.ok(cBlock.includes('&lt;stdio.h&gt;'), 'Header angle brackets must be XSS-escaped');

  const rBlock = win.renderNoteCodeBlock('df <- data.frame(x = 1:10)', 'r');
  assert.ok(rBlock.includes('language-r'));
  assert.ok(rBlock.includes('&lt;-'));

  // With window.hljs present, delegates to hljs.highlight
  const winWithHljs = loadStudyToolsWindowSandbox({
    hljs: {
      getLanguage: (l) => ['verilog', 'c', 'python', 'r', 'javascript'].includes(l),
      highlight: (code, { language }) => ({ value: `<span class="hljs-mock-${language}">${code.length}</span>` }),
    },
  });
  assert.ok(winWithHljs.highlightNoteCode('x = 1', 'python').includes('hljs-mock-python'));

  // Strict Mermaid SVG sanitizer strips <script>, event handlers, and javascript: URIs
  const dirtySvg = '<svg viewBox="0 0 100 50" onload="alert(1)"><script>evil()</script><a href="javascript:evil()"><rect width="10" height="10" onclick="steal()"/></a></svg>';
  const cleanSvg = win.sanitizeMermaidSvg(dirtySvg);
  assert.ok(cleanSvg.startsWith('<svg'));
  assert.equal(cleanSvg.includes('<script'), false);
  assert.equal(cleanSvg.includes('onload='), false);
  assert.equal(cleanSvg.includes('onclick='), false);
  assert.equal(cleanSvg.includes('javascript:'), false);

  // Offline CSP-safe Mermaid flowchart & stateDiagram SVG renderer
  const flowSvg = win.renderMermaidFallbackSvg('flowchart LR\n  A[Input <script>] --> B{Valid?}\n  B -->|Yes| C(Output)');
  assert.ok(flowSvg.includes('<svg'));
  assert.ok(flowSvg.includes('<path'));
  assert.ok(flowSvg.includes('<polygon'));
  assert.equal(flowSvg.includes('<script>'), false);

  const stateSvg = win.renderMermaidFallbackSvg('stateDiagram-v2\n  [*] --> Idle\n  Idle --> Active : start');
  assert.ok(stateSvg.includes('<svg'));
  assert.ok(stateSvg.includes('Idle'));
  assert.ok(stateSvg.includes('Active'));

  // Note-to-Flashcard extraction
  const qa = win.extractFlashcardFromNoteText('Hỏi: Định luật Ohm?\nĐáp: $V = I \\cdot R$', 'EE2033');
  assert.equal(qa.complete, true);
  assert.equal(qa.front, 'Định luật Ohm?');
  assert.equal(qa.back, '$V = I \\cdot R$');

  const dblColon = win.extractFlashcardFromNoteText('Setup Time :: Dữ liệu ổn định trước cạnh clock', 'EE1009');
  assert.equal(dblColon.complete, true);
  assert.equal(dblColon.front, 'Setup Time');
});
