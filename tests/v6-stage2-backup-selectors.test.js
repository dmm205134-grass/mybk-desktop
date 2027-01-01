const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const {
  ALLOWED_BACKUP_FILES,
  createBackupArchive,
  inspectBackupEnvelope,
  restoreBackupToDir,
} = require('../src/main/backup-manager');
const {
  DEFAULT_REMOTE_URL,
  DEFAULT_LMS_COURSE_PAGE_SELECTORS,
  isValidRemoteSelectorUrl,
  loadBundledSelectors,
  validateSelectorConfig,
  createSelectorConfigManager,
} = require('../src/main/selector-config');
const { createSettingsStore } = require('../src/main/settings');
const {
  buildLmsExtractScript,
  buildDkmhExtractScript,
} = require('../src/main/portal-sync');
const {
  buildDomReadyCheckScript,
} = require('../src/main/sync-orchestrator');

const ROOT = path.join(__dirname, '..');

test('v6 Stage 2: encrypted backup covers v5 + v6 stores, exposes fileCount metadata, excludes DPAPI vaults, and restores with .bak', () => {
  const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s2-bak-src-'));
  const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s2-bak-dst-'));
  try {
    const sampleFiles = {
      'settings.json': { theme: 'light', remoteSelectorUrl: 'https://example.com/selectors.json', keybindings: { modePlanner: 'Ctrl+7' } },
      'academic-db.json': { profile: { studentId: '2412345' } },
      'exams-db.json': { exams: [{ id: 'ex1' }] },
      'notes-db.json': { GENERAL: { content: '# Note' } },
      'copilot-history.json': { sessions: [{ id: 's1' }] },
      'course-materials.json': { EE1009: { chapters: [] } },
      'flashcards-db.json': { cards: [{ id: 'c1' }] },
      'pomodoro-stats.json': { sessions: [{ minutes: 25 }] },
    };
    for (const [name, data] of Object.entries(sampleFiles)) {
      assert.ok(ALLOWED_BACKUP_FILES.includes(name), `Expected ${name} in ALLOWED_BACKUP_FILES`);
      fs.writeFileSync(path.join(srcDir, name), JSON.stringify(data));
    }
    // DPAPI secret vaults must never be exported
    fs.writeFileSync(path.join(srcDir, 'credentials.json'), JSON.stringify({ enc: 'secret' }));
    fs.writeFileSync(path.join(srcDir, 'ai-key.json'), JSON.stringify({ enc: 'secret-ai' }));
    fs.writeFileSync(path.join(srcDir, 'telegram-vault.json'), JSON.stringify({ enc: 'secret-tg' }));

    const { envelope, fileNames } = createBackupArchive(srcDir, {
      password: 'stage2-strong-password',
      appVersion: '6.0.0',
    });
    assert.equal(envelope.encrypted, true);
    assert.equal(envelope.fileCount, Object.keys(sampleFiles).length);
    assert.equal(fileNames.length, Object.keys(sampleFiles).length);

    const raw = JSON.stringify(envelope);
    const meta = inspectBackupEnvelope(raw);
    assert.equal(meta.encrypted, true);
    assert.equal(meta.appVersion, '6.0.0');
    assert.equal(meta.fileCount, Object.keys(sampleFiles).length);

    // Pre-existing file creates .bak
    fs.writeFileSync(path.join(dstDir, 'settings.json'), JSON.stringify({ theme: 'dark' }));

    const restored = restoreBackupToDir(dstDir, raw, { password: 'stage2-strong-password' });
    assert.equal(restored.restoredFiles.length, Object.keys(sampleFiles).length);
    assert.deepEqual(restored.backedUpFiles, ['settings.json.bak']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'settings.json.bak'), 'utf8')).theme, 'dark');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'copilot-history.json'), 'utf8')).sessions[0].id, 's1');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'course-materials.json'), 'utf8')).EE1009.chapters.length, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'flashcards-db.json'), 'utf8')).cards[0].id, 'c1');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'pomodoro-stats.json'), 'utf8')).sessions[0].minutes, 25);
    assert.equal(fs.existsSync(path.join(dstDir, 'credentials.json')), false);
    assert.equal(fs.existsSync(path.join(dstDir, 'ai-key.json')), false);
    assert.equal(fs.existsSync(path.join(dstDir, 'telegram-vault.json')), false);
  } finally {
    fs.rmSync(srcDir, { recursive: true, force: true });
    fs.rmSync(dstDir, { recursive: true, force: true });
  }
});

test('v6 Stage 2: selector config v6 validates lmsCoursePage, accepts legacy v5.1 payloads, and guards custom remote URLs', async () => {
  const bundled = loadBundledSelectors();
  assert.equal(bundled.schemaVersion, 1);
  assert.equal(bundled.configVersion, '6.0.0-default');
  for (const key of Object.keys(DEFAULT_LMS_COURSE_PAGE_SELECTORS)) {
    assert.ok(typeof bundled.selectors.lmsCoursePage[key] === 'string' && bundled.selectors.lmsCoursePage[key].length > 0);
  }

  // Legacy v5.1 config without lmsCoursePage or lmsCourseCards must still pass with defaults filled
  const legacyValidated = validateSelectorConfig({
    schemaVersion: 1,
    configVersion: '5.1.0-legacy',
    updatedAt: '2026-12-27',
    portals: bundled.portals,
    selectors: {
      sidebarToggle: '.toggle',
      navVisible: 'nav a',
      spaNavCandidates: 'a, button',
      domReady: 'table tr',
    },
  });
  assert.equal(legacyValidated.selectors.lmsCourseCards, bundled.selectors.lmsCourseCards);
  assert.equal(legacyValidated.selectors.lmsCoursePage.sectionContainer, DEFAULT_LMS_COURSE_PAGE_SELECTORS.sectionContainer);

  // Unsafe selectors inside optional fields and lmsCoursePage must be rejected
  assert.throws(
    () =>
      validateSelectorConfig({
        ...bundled,
        selectors: { ...bundled.selectors, lmsCourseCards: '.card <script>alert(1)</script>' },
      }),
    /CSS selector không hợp lệ.*lmsCourseCards/i
  );
  assert.throws(
    () =>
      validateSelectorConfig({
        ...bundled,
        selectors: {
          ...bundled.selectors,
          lmsCoursePage: { ...bundled.selectors.lmsCoursePage, activityItem: 'li.activity`boom`' },
        },
      }),
    /CSS selector không hợp lệ.*lmsCoursePage\.activityItem/i
  );

  // Remote URL validation & setRemoteUrl
  assert.equal(isValidRemoteSelectorUrl('https://cdn.example.com/selectors.json'), true);
  assert.equal(isValidRemoteSelectorUrl('http://insecure.example.com/selectors.json'), false);
  assert.equal(isValidRemoteSelectorUrl('javascript:alert(1)'), false);
  assert.equal(isValidRemoteSelectorUrl('https://user:pass@example.com/selectors.json'), false);

  const fetchedUrls = [];
  const mgr = createSelectorConfigManager({
    fetchImpl: async (url) => {
      fetchedUrls.push(url);
      return { ok: true, status: 200, json: async () => ({ ...bundled, configVersion: '6.0.1-custom' }) };
    },
  });
  assert.equal(mgr.getStatus().isDefaultUrl, true);
  assert.equal(mgr.setRemoteUrl('http://bad.example.com/x.json').ok, false);
  assert.equal(mgr.setRemoteUrl('https://custom.example.com/mybk-selectors.json').ok, true);
  assert.equal(mgr.getStatus().isDefaultUrl, false);
  const res = await mgr.refresh();
  assert.equal(res.ok, true);
  assert.deepEqual(fetchedUrls, ['https://custom.example.com/mybk-selectors.json']);
  assert.equal(mgr.getStatus().configVersion, '6.0.1-custom');

  // Reset to default URL
  const reset = mgr.setRemoteUrl('');
  assert.equal(reset.ok, true);
  assert.equal(reset.isDefaultUrl, true);
  assert.equal(mgr.getStatus().remoteUrl, DEFAULT_REMOTE_URL);
});

test('v6 Stage 2: dynamic selectors inject cleanly into LMS, DKMH, and DOM-ready scripts and compile via vm.Script', () => {
  const customSelectors = {
    domReady: '.custom-ready-row',
    stinfoTableRow: '.custom-stinfo-tr',
    lmsCourseCards: '.custom-lms-card',
    lmsCourseLink: 'a.custom-course-link',
    lmsCourseTitle: '.custom-course-title',
    lmsCourseShortname: '.custom-short',
    lmsEventItem: '.custom-deadline-item',
    lmsAnnouncementItem: '.custom-announcement-item',
    dkmhWindowNotice: '.custom-dkmh-banner',
    dkmhTable: 'table.custom-dkmh-table',
    lmsCoursePage: {
      sectionContainer: '.custom-section-wrap',
      sectionTitle: '.custom-section-heading',
      sectionSummary: '.custom-section-desc',
    },
  };

  const lmsScript = buildLmsExtractScript(customSelectors);
  const dkmhScript = buildDkmhExtractScript(customSelectors);
  const readyLms = buildDomReadyCheckScript(customSelectors, 'lms');
  const readyTranscript = buildDomReadyCheckScript(customSelectors, 'transcript');

  new vm.Script(lmsScript);
  new vm.Script(dkmhScript);
  new vm.Script(readyLms);
  new vm.Script(readyTranscript);

  assert.ok(lmsScript.includes('.custom-lms-card'));
  assert.ok(lmsScript.includes('.custom-deadline-item'));
  assert.ok(lmsScript.includes('.custom-section-wrap'));
  assert.ok(dkmhScript.includes('.custom-dkmh-banner'));
  assert.ok(dkmhScript.includes('table.custom-dkmh-table'));
  assert.ok(readyLms.includes('.custom-lms-card'));
  assert.ok(readyTranscript.includes('.custom-stinfo-tr'));
});

test('v6 Stage 2: settings sanitize remoteSelectorUrl, main.js fixes settingsStore.get() bug, and Stage 2 DOM IDs exist', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s2-set-'));
  try {
    const store = createSettingsStore(tmpDir);
    assert.equal(store.load().remoteSelectorUrl, '');
    assert.equal(
      store.save({ remoteSelectorUrl: 'https://raw.githubusercontent.com/org/repo/main/selectors.json' }).remoteSelectorUrl,
      'https://raw.githubusercontent.com/org/repo/main/selectors.json'
    );
    assert.equal(store.save({ remoteSelectorUrl: 'http://evil.example.com/x.json' }).remoteSelectorUrl, '');
    assert.equal(store.save({ remoteSelectorUrl: 'https://user:pass@evil.example.com/x.json' }).remoteSelectorUrl, '');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main/main.js'), 'utf8');
  assert.equal(/settingsStore\.get\s*\(/.test(mainSrc), false, 'main.js must not call undefined settingsStore.get()');
  assert.ok(mainSrc.includes("ipcMain.handle('sync:set-selector-url'"), 'sync:set-selector-url IPC handler must exist');

  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  for (const id of [
    'planner-selector-version-badge',
    'btn-planner-refresh-selectors',
    'selector-config-meta',
    'input-selector-remote-url',
    'btn-save-selector-url',
    'btn-reset-selector-url',
    'btn-toggle-backup-pass',
    'backup-status-banner',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM ID #${id} in index.html`);
  }
});
