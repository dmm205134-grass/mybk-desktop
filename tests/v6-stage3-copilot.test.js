const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const { callGeminiStream } = require('../src/main/ai-client');
const {
  detectCourseIdFromContext,
  buildCopilotUserPrompt,
  buildGeminiContents,
  createCopilotStore,
} = require('../src/main/copilot-store');
const { createSettingsStore } = require('../src/main/settings');

const ROOT = path.join(__dirname, '..');

test('v6 Stage 3: callGeminiStream parses SSE chunks, falls back on 429, and respects AbortSignal', async () => {
  const calls = [];
  const sseChunks = [
    'data: {"candidates":[{"content":{"parts":[{"text":"Xin chào "}]}}]}\n\n',
    'data: {"candidates":[{"content":{"parts":[{"text":"Bách Khoa!"}]}}]}\n\n',
    'data: [DONE]\n\n',
  ];

  const makeStreamResponse = () => {
    const encoder = new TextEncoder();
    let idx = 0;
    return {
      ok: true,
      status: 200,
      body: {
        getReader() {
          return {
            async read() {
              if (idx >= sseChunks.length) return { done: true, value: undefined };
              const value = encoder.encode(sseChunks[idx]);
              idx += 1;
              return { done: false, value };
            },
          };
        },
      },
    };
  };

  const received = [];
  const res = await callGeminiStream({
    apiKey: 'AIzaTestKey',
    contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
    models: ['model-rate-limited', 'model-ok'],
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.includes('model-rate-limited')) {
        return { ok: false, status: 429, json: async () => ({ error: { message: 'Rate limited' } }) };
      }
      return makeStreamResponse();
    },
    onChunk: (delta) => received.push(delta),
  });

  assert.equal(res.ok, true);
  assert.equal(res.model, 'model-ok');
  assert.equal(res.text, 'Xin chào Bách Khoa!');
  assert.deepEqual(received, ['Xin chào ', 'Bách Khoa!']);
  assert.equal(calls.length, 2);

  // External abort returns aborted=true cleanly
  const ac = new AbortController();
  ac.abort();
  const abortedRes = await callGeminiStream({
    apiKey: 'AIzaTestKey',
    contents: [{ role: 'user', parts: [{ text: 'Cancel me' }] }],
    signal: ac.signal,
    fetchImpl: async () => makeStreamResponse(),
  });
  assert.equal(abortedRes.aborted, true);
});

test('v6 Stage 3: copilot-store persists per-course threads, detects course context, and builds Highlight-to-Ask prompts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s3-copilot-'));
  try {
    assert.equal(
      detectCourseIdFromContext({ pageTitle: 'EE2033 - Giải tích mạch (HK252)', pageUrl: 'https://lms.hcmut.edu.vn/course/view.php?id=999' }),
      'EE2033'
    );
    assert.equal(
      detectCourseIdFromContext({
        pageTitle: 'Trang môn học',
        pageUrl: 'https://lms.hcmut.edu.vn/course/view.php?id=4201',
        knownCourses: [{ id: '4201', code: 'MT1003', url: 'https://lms.hcmut.edu.vn/course/view.php?id=4201' }],
      }),
      'MT1003'
    );
    assert.equal(detectCourseIdFromContext({ pageTitle: 'MyBK Home', pageUrl: 'https://mybk.hcmut.edu.vn/' }), 'GENERAL');

    const prompt = buildCopilotUserPrompt({
      action: 'explain',
      context: {
        pageTitle: 'EE2033 - Tuần 4',
        pageUrl: 'https://lms.hcmut.edu.vn/course/view.php?id=123',
        selection: 'Định lý Thevenin biến đổi mạch tuyến tính thành nguồn áp nối tiếp trở kháng.',
      },
    });
    assert.ok(prompt.includes('Giải thích chi tiết') || prompt.includes('giải thích chi tiết'));
    assert.ok(prompt.includes('EE2033 - Tuần 4'));
    assert.ok(prompt.includes('Định lý Thevenin'));

    const store = createCopilotStore(tmpDir);
    store.appendMessage('EE2033', { role: 'user', content: 'Giải thích Thevenin' }, 'EE2033 · Giải tích mạch');
    store.appendMessage('EE2033', { role: 'assistant', content: 'Định lý Thevenin...', model: 'gemini-3.5-flash-lite' });

    const thread = store.getThread('ee2033');
    assert.equal(thread.courseId, 'EE2033');
    assert.equal(thread.messages.length, 2);
    assert.equal(fs.existsSync(path.join(tmpDir, 'copilot-history.json')), true);

    const contents = buildGeminiContents(thread.messages, 'Cho ví dụ');
    assert.equal(contents.length, 3);
    assert.equal(contents[1].role, 'model');
    assert.equal(contents[2].role, 'user');

    const cleared = store.clearThread('EE2033');
    assert.equal(cleared.messages.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6 Stage 3: renderCopilotMarkdown sanitizes XSS, formats Markdown, and preserves KaTeX display math', () => {
  const copilotSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/copilot.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(copilotSrc, sandbox);
  assert.equal(typeof sandbox.window.renderCopilotMarkdown, 'function');

  const md = [
    '## Định luật Ohm',
    'Công thức: **V = I * R** và <script>alert(1)</script>',
    '- Dòng điện $I$',
    '- Điện áp $V$',
    '$$P = I^2 R$$',
    '```c',
    'int x = 1 < 2;',
    '```',
  ].join('\n');

  const html = sandbox.window.renderCopilotMarkdown(md);
  assert.equal(html.includes('<script>'), false, 'Script tags must be escaped');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('<h3>Định luật Ohm</h3>'));
  assert.ok(html.includes('<strong>V = I * R</strong>'));
  assert.ok(html.includes('<ul><li>Dòng điện $I$</li><li>Điện áp $V$</li></ul>'));
  assert.ok(html.includes('$$P = I^2 R$$'));
  assert.ok(html.includes('<pre class="note-code-block" data-lang="c"><code>int x = 1 &lt; 2;</code></pre>'));
});

test('v6 Stage 3: settings clamp copilotRatio, main.js wires context-menu & bounds, and index.html includes Copilot DOM', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s3-set-'));
  try {
    const store = createSettingsStore(tmpDir);
    assert.equal(store.load().copilotRatio, 0.68);
    assert.equal(store.save({ copilotRatio: 0.72 }).copilotRatio, 0.72);
    assert.equal(store.save({ copilotRatio: 0.99 }).copilotRatio, 0.8);
    assert.equal(store.save({ copilotRatio: 0.1 }).copilotRatio, 0.5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main/main.js'), 'utf8');
  for (const needle of [
    "wc.on('context-menu'",
    'Hỏi AI về đoạn này',
    'Giải thích chi tiết',
    'Tóm tắt ý chính',
    'Lưu vào Ghi chú',
    'copilotState.open',
    "ipcMain.handle('copilot:set-state'",
    "ipcMain.handle('copilot:send-message'",
    "ipcMain.handle('copilot:append-to-note'",
  ]) {
    assert.ok(mainSrc.includes(needle), `main.js missing expected Stage 3 wiring: ${needle}`);
  }

  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  for (const id of [
    'btn-copilot-toggle',
    'copilot-resizer',
    'copilot-drawer',
    'copilot-course-select',
    'btn-copilot-ask-sel',
    'copilot-messages',
    'copilot-input',
    'btn-copilot-send',
    'btn-copilot-stop',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing Copilot DOM ID #${id}`);
  }
  assert.ok(html.includes('<script src="copilot.js"></script>'));
});
