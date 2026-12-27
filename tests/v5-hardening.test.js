const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const { parseJsonResponse } = require('../src/main/ai-client');
const { exportToIcs } = require('../src/main/dkmh-scheduler');
const { createExamsStore } = require('../src/main/exams-store');
const { sendNtfyNotification, createReminderEngine } = require('../src/main/reminder-engine');
const { createAcademicStore } = require('../src/main/academic-store');

test('v5: ai-client parseJsonResponse handles JSON containing markdown code fences inside string values', () => {
  const payload = {
    title: 'Đề C++',
    questions: [
      {
        id: 'q1',
        prompt: 'Cho đoạn code:\n```cpp\nint x = 5;\nreturn x;\n```\nHỏi giá trị x?',
      },
    ],
  };
  const rawJson = JSON.stringify(payload);
  const parsedRaw = parseJsonResponse(rawJson);
  assert.equal(parsedRaw.title, 'Đề C++');
  assert.ok(parsedRaw.questions[0].prompt.includes('```cpp'));

  const fencedJson = '```json\n' + rawJson + '\n```';
  const parsedFenced = parseJsonResponse(fencedJson);
  assert.equal(parsedFenced.questions[0].id, 'q1');
  assert.ok(parsedFenced.questions[0].prompt.includes('int x = 5;'));
});

test('v5: dkmh-scheduler exportToIcs outputs VTIMEZONE Asia/Ho_Chi_Minh and week-accurate RDATE entries', () => {
  const ics = exportToIcs({
    calendarName: 'MyBK Test',
    timetable: [
      {
        courseCode: 'EE3201',
        name: 'Thiết kế Vi mạch số',
        group: 'L01',
        room: 'B1-201',
        day: 2,
        startPeriod: 2,
        endPeriod: 4,
        weeks: [35, 37, 39],
        semester: '20261',
      },
    ],
    exams: [
      {
        courseCode: 'EE3201',
        name: 'Thiết kế Vi mạch số',
        date: '2026-12-20',
        time: '7:30',
        room: 'H6-201',
      },
    ],
  });

  assert.ok(ics.includes('BEGIN:VTIMEZONE'), 'ICS must define VTIMEZONE');
  assert.ok(ics.includes('TZID:Asia/Ho_Chi_Minh'), 'ICS must specify Asia/Ho_Chi_Minh');
  assert.ok(ics.includes('RDATE;TZID=Asia/Ho_Chi_Minh:'), 'Week-filtered slot must emit exact RDATE occurrences');
  assert.ok(ics.includes('Thiết kế Vi mạch số'), 'Slot and exam names must be preserved');
  // 07:30+07:00 == 00:30:00Z in UTC
  assert.ok(ics.includes('20261220T003000Z'), 'Single-digit exam hour 7:30+07:00 must convert cleanly to 20261220T003000Z');
});

test('v5: exams-store getMistakes includes incorrect, wrong, partial, and unanswered results', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v5-exams-'));
  try {
    const store = createExamsStore(tmpDir);
    const db = store.getState();
    const subjId = db.subjects[0].id;
    const { exam } = store.addExam({
      subjectId: subjId,
      title: 'Đề test ôn câu sai',
      questions: [
        { id: 'q1', number: 1, type: 'mcq', prompt: 'Câu 1', options: [{ key: 'A', text: '1' }], points: 1 },
        { id: 'q2', number: 2, type: 'mcq', prompt: 'Câu 2', options: [{ key: 'A', text: '1' }], points: 1 },
        { id: 'q3', number: 3, type: 'essay', prompt: 'Câu 3', points: 2 },
        { id: 'q4', number: 4, type: 'short', prompt: 'Câu 4', points: 1 },
      ],
    });
    store.saveAttempt(exam.id, {
      score10: 2.5,
      results: [
        { id: 'q1', status: 'correct' },
        { id: 'q2', status: 'incorrect' },
        { id: 'q3', status: 'partial' },
        { id: 'q4', status: 'unanswered' },
      ],
    });
    const mistakes = store.getMistakes(subjId);
    assert.equal(mistakes.length, 3);
    const ids = mistakes.map((m) => m.question.id).sort();
    assert.deepEqual(ids, ['q2', 'q3', 'q4']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5: sendNtfyNotification sends UTF-8 JSON body so Vietnamese/emoji titles never crash', async () => {
  let capturedUrl = '';
  let capturedOpts = null;
  const fakeFetch = async (url, opts) => {
    capturedUrl = url;
    capturedOpts = opts;
    return { ok: true, status: 200 };
  };

  const res = await sendNtfyNotification({
    serverUrl: 'https://ntfy.sh/',
    topic: 'mybk-test-topic',
    title: '⏰ Sắp tới hạn bài tập Bách Khoa!',
    body: 'Nộp lab Vi mạch số trước 23:59',
    priority: 'urgent',
    fetchImpl: fakeFetch,
  });

  assert.equal(res.ok, true);
  assert.equal(capturedUrl, 'https://ntfy.sh');
  assert.equal(capturedOpts.headers['Content-Type'], 'application/json; charset=utf-8');
  const parsedBody = JSON.parse(capturedOpts.body);
  assert.equal(parsedBody.topic, 'mybk-test-topic');
  assert.equal(parsedBody.title, '⏰ Sắp tới hạn bài tập Bách Khoa!');
  assert.equal(parsedBody.priority, 5);
});

test('v5: reminder-engine respects weekly timetable ISO weeks and quiet hours on non-urgent custom reminders', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v5-rem-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    // Add a timetable slot that ONLY meets in week 1, and a custom reminder due at 23:30
    store.mergeSyncedData('stinfo', {
      timetable: [
        {
          courseCode: 'EE3201',
          name: 'Vi mạch số',
          day: 2, // Monday
          startPeriod: 2,
          endPeriod: 4,
          room: 'B1-101',
          weeks: [1],
        },
      ],
    });
    store.updateReminderSettings({
      quietHours: { enabled: true, start: '23:00', end: '06:30' },
      todayClassesEnabled: true,
    });
    store.upsertReminder({
      title: 'Ôn bài nhẹ',
      remindAt: '2026-06-15T16:25:00.000Z', // 23:25 UTC+7
      urgent: false,
    });

    const dispatched = [];
    const engine = createReminderEngine({
      store,
      telegramVault: null,
      onDesktopNotify: (a) => dispatched.push(a),
      onInAppNotify: () => {},
    });

    // Check on Monday 2026-06-15 (ISO week 25, NOT week 1!) at 23:30 local time (quiet hours)
    const nowQuiet = new Date(2026, 5, 15, 23, 30, 0);
    await engine.checkNow(nowQuiet);
    assert.equal(dispatched.length, 0, 'Non-urgent custom reminder during quiet hours and off-week class must not fire');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5: CSP-safe recursive-descent scientific calculator evaluates expressions accurately without eval', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'study-tools.js'), 'utf8');
  assert.equal(src.includes('Function('), false, 'study-tools.js must not use new Function / Function()');
  assert.equal(src.includes('eval('), false, 'study-tools.js must not use eval()');

  const sandbox = { window: {}, document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem: () => {} } };
  vm.runInNewContext(src, sandbox);
  const evalMath = sandbox.window.evaluateMathExpression;
  assert.equal(typeof evalMath, 'function');

  assert.equal(evalMath('2 + 3 * 4'), '14');
  assert.equal(evalMath('(2 + 3) * 4'), '20');
  assert.equal(evalMath('2^3^2'), '512'); // right-associative power
  assert.equal(evalMath('sqrt(3^2 + 4^2)'), '5');
  assert.equal(evalMath('sin(pi / 6)'), '0.5');
  assert.equal(evalMath('log(1000) + ln(e^2)'), '5');
  assert.equal(evalMath('2pi / pi'), '2');
  assert.equal(evalMath('-5 + 12'), '7');
  assert.throws(() => evalMath('1 / 0'), /Chia cho 0/);
  assert.throws(() => evalMath('alert(1)'), /không hỗ trợ/i);
});

test('v5.0.1: academic-store normalizes common course status aliases without aborting sync', () => {
  const { createAcademicStore } = require('../src/main/academic-store');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v501-alias-'));
  try {
    const store = createAcademicStore(path.join(tmpDir, 'academic-db.json'));
    store.mergeSyncedData('stinfo', {
      courses: [
        { code: 'MT1003', status: 'passed', grade10: 8.5 },
        { code: 'CO1005', status: 'đang học' },
        { code: 'EE1001', status: 'rớt', grade10: 3.0 },
        { code: 'PH1003', status: 'chưa học' },
      ],
    });
    const st = store.getState();
    assert.equal(st.courses.MT1003.status, 'completed');
    assert.equal(st.courses.CO1005.status, 'in_progress');
    assert.equal(st.courses.EE1001.status, 'failed');
    assert.equal(st.courses.PH1003.status, 'not_started');
    assert.throws(
      () => store.mergeSyncedData('stinfo', { courses: [{ code: 'XX9999', status: 'invalid_xyz' }] }),
      /không hợp lệ/i
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5.0.1: every renderer window.mybk.* call exists in preload and every preload IPC channel has a main handler', () => {
  const root = path.join(__dirname, '..');
  const preloadSrc = fs.readFileSync(path.join(root, 'src', 'main', 'preload.js'), 'utf8');
  const mainSrc = fs
    .readdirSync(path.join(root, 'src', 'main'))
    .filter((f) => f.endsWith('.js') && f !== 'preload.js')
    .map((f) => fs.readFileSync(path.join(root, 'src', 'main', f), 'utf8'))
    .join('\n');

  const exported = new Set([...preloadSrc.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map((m) => m[1]));
  const missingInPreload = [];
  for (const f of fs.readdirSync(path.join(root, 'src', 'renderer')).filter((n) => n.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(root, 'src', 'renderer', f), 'utf8');
    for (const m of s.matchAll(/window\.mybk\??\.([A-Za-z0-9_]+)/g)) {
      if (!exported.has(m[1])) missingInPreload.push(`${f}:${m[1]}`);
    }
  }
  assert.deepEqual(missingInPreload, [], 'Renderer calls missing in preload.js');

  const handled = new Set([...mainSrc.matchAll(/ipcMain\.(?:handle|on)\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]));
  const invoked = [...preloadSrc.matchAll(/ipcRenderer\.(?:invoke|send)\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(
    invoked.filter((ch) => !handled.has(ch)),
    [],
    'Preload IPC channels missing in main process'
  );
});

