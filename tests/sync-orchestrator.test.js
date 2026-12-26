'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createSyncOrchestrator } = require('../src/main/sync-orchestrator');
const { createAcademicStore } = require('../src/main/academic-store');
const portalSync = require('../src/main/portal-sync');

function createMockHiddenWindow({ onLoadUrl, onExecJs } = {}) {
  let currentUrl = 'about:blank';
  let destroyed = false;
  let shown = false;
  const visitedUrls = [];

  return {
    visitedUrls,
    isShown: () => shown,
    show: () => { shown = true; },
    hide: () => { shown = false; },
    focus: () => {},
    isDestroyed: () => destroyed,
    destroy: () => { destroyed = true; },
    loadURL: async (url) => {
      visitedUrls.push(url);
      currentUrl = typeof onLoadUrl === 'function' ? await onLoadUrl(url) : url;
    },
    webContents: {
      getURL: () => currentUrl,
      executeJavaScript: async (script) => {
        if (typeof onExecJs === 'function') {
          return onExecJs(script, currentUrl, (nextUrl) => { currentUrl = nextUrl; });
        }
        return {};
      },
    },
  };
}

test('sync-orchestrator quick mode traverses StInfo, BK-LMS, and empty ĐKMH without aborting and emits progress', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-sync-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  const progressEvents = [];
  let mockWin = null;

  const orch = createSyncOrchestrator({
    createHiddenWindow: () => {
      mockWin = createMockHiddenWindow({
        onExecJs: (script, url) => {
          if (script.includes('kws')) return { clicked: false };
          if (url.includes('/app/')) {
            return {
              profile: { studentId: '2410001', fullName: 'Nguyễn Văn BK' },
              transcript: [{ code: 'MT1003', name: 'Giải tích 1', credits: 4, grade10: 8.5, letter: 'B+', semester: 'HK241' }],
              timetable: [],
              exams: [],
            };
          }
          if (url.includes('lms.hcmut.edu.vn')) {
            return {
              courses: [{ code: 'EE3201', name: 'Thiết kế Vi mạch số', url: 'https://lms.hcmut.edu.vn/course/view.php?id=101' }],
              deadlines: [{ courseCode: 'EE3201', title: 'Lab 1', dueAt: '2027-01-10T23:59:00Z' }],
            };
          }
          if (url.includes('/dkmh/')) {
            return { windows: [], sections: [] }; // Empty outside ĐKMH season
          }
          return { title: '', tablesText: '', bodyText: '' };
        },
      });
      return mockWin;
    },
    academicStore: store,
    portalSync,
    onProgress: (p) => progressEvents.push(p),
    settleDelayMs: 5,
  });

  const res = await orch.syncAll({ mode: 'quick' });
  assert.equal(res.ok, true);
  assert.equal(res.portalStatus.stinfo, 'done');
  assert.equal(res.portalStatus.lms, 'done');
  assert.equal(res.portalStatus.dkmh, 'empty');
  assert.equal(res.portalStatus.analysis, 'done');
  assert.ok(progressEvents.length >= 4);
  assert.equal(progressEvents[progressEvents.length - 1].running, false);
  assert.equal(progressEvents[progressEvents.length - 1].percent, 100);
  assert.ok(store.getState().courses.MT1003);
  assert.equal(store.getState().deadlines.length, 1);
  assert.ok(store.getState().lastSyncAllAt);
});

test('sync-orchestrator deep mode recovers from SSO redirect via DPAPI auto-login, visits LMS course pages, and runs AI roadmap + summary', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-sync-deep-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  let ssoTriggered = false;
  let aiRoadmapCalls = 0;
  let aiSummaryCalls = 0;
  let mockWin = null;

  const orch = createSyncOrchestrator({
    createHiddenWindow: () => {
      mockWin = createMockHiddenWindow({
        onLoadUrl: (url) => {
          // Simulate first visit to StInfo redirecting to SSO
          if (url.includes('/app/') && !ssoTriggered) {
            ssoTriggered = true;
            return 'https://sso.hcmut.edu.vn/cas/login';
          }
          return url;
        },
        onExecJs: (script, url, setUrl) => {
          if (url.includes('sso.hcmut.edu.vn')) {
            // Auto-login script succeeds and redirects back
            setUrl('https://mybk.hcmut.edu.vn/app/');
            return { ok: true };
          }
          if (script.includes('kws')) return { clicked: false };
          if (url.includes('/app/')) {
            return {
              transcript: [{ code: 'MT1003', name: 'Giải tích 1', credits: 4, grade10: 8.5, letter: 'B+', semester: 'HK241' }],
            };
          }
          if (url.includes('course/view.php?id=101')) {
            return {
              courses: [{ code: 'EE3201', name: 'Thiết kế Vi mạch số', url }],
              deadlines: [{ courseCode: 'EE3201', title: 'Lab 2', dueAt: '2027-01-12T23:59:00Z' }],
            };
          }
          if (url.includes('lms.hcmut.edu.vn/my/')) {
            return {
              courses: [{ code: 'EE3201', name: 'Thiết kế Vi mạch số', url: 'https://lms.hcmut.edu.vn/course/view.php?id=101' }],
              deadlines: [],
            };
          }
          return { windows: [], sections: [] };
        },
      });
      return mockWin;
    },
    loadSsoCredentials: () => ({ username: 'test.user', password: 'secret' }),
    buildAutoLoginScript: () => '(() => true)();',
    academicStore: store,
    portalSync,
    aiKeyVault: { loadApiKey: () => 'AIza-test-key' },
    plannerAi: {
      generateRoadmapWithAi: async (opts) => {
        aiRoadmapCalls += 1;
        assert.ok(opts.learningAnalysis, 'Must pass learningAnalysis to AI roadmap');
        assert.ok(opts.deterministicPlan, 'Must pass deterministicPlan to AI roadmap');
        return { track: opts.track, summary: 'AI personalized roadmap', semesters: [] };
      },
      summarizeCourseWithAi: async ({ course }) => {
        aiSummaryCalls += 1;
        return { courseCode: course.code, overview: 'Tóm tắt AI' };
      },
    },
    settleDelayMs: 5,
  });

  const res = await orch.syncAll({ mode: 'deep' });
  assert.equal(res.ok, true);
  assert.equal(ssoTriggered, true);
  assert.equal(res.stats.lmsPagesScanned, 1);
  assert.equal(aiRoadmapCalls, 1);
  assert.equal(aiSummaryCalls, 1);
  assert.ok(store.getState().summaries.EE3201);
  assert.equal(store.getState().roadmap.summary, 'AI personalized roadmap');
});

test('sync-orchestrator supports Live Watch toggleWindowVisibility and manual captureCurrentPage for StInfo TKB', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createAcademicStore(path.join(dir, 'academic-db.json'));

  let mockWin = null;
  const orch = createSyncOrchestrator({
    createHiddenWindow: () => {
      mockWin = createMockHiddenWindow({
        onLoadUrl: (url) => url,
        onExecJs: (_script, url) => {
          if (url.includes('mybk.hcmut.edu.vn')) {
            return {
              timetable: [
                { code: 'EE3201', name: 'Thiết kế Vi mạch số', group: 'L01', day: 'Thứ 3', periods: '2-4', room: 'B1-204' },
              ],
            };
          }
          return {};
        },
      });
      return mockWin;
    },
    academicStore: store,
    portalSync,
    settleDelayMs: 5,
  });

  const vis = orch.toggleWindowVisibility(true);
  assert.equal(vis.ok, true);
  assert.equal(vis.visible, true);
  assert.equal(mockWin.isShown(), true);
  await new Promise((r) => setTimeout(r, 10));

  const cap = await orch.captureCurrentPage();
  assert.equal(cap.ok, true);
  assert.equal(cap.extractedCount, 1);
  assert.equal(store.getState().timetable.length, 1);
  assert.equal(store.getState().courses.EE3201.status, 'in_progress');
});
