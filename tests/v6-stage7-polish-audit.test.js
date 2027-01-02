'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createSettingsStore } = require('../src/main/settings');
const { createAcademicStore } = require('../src/main/academic-store');
const { createNotesStore } = require('../src/main/notes-store');
const { createExamsStore } = require('../src/main/exams-store');
const { createCopilotStore } = require('../src/main/copilot-store');
const { createCourseMaterialsStore } = require('../src/main/lms-course-parser');
const { createFlashcardsStore } = require('../src/main/flashcards-store');
const { createPomodoroStore } = require('../src/main/pomodoro-store');
const { ALLOWED_BACKUP_FILES } = require('../src/main/backup-manager');

const ROOT = path.join(__dirname, '..');

test('v6 Stage 7: styles.css has balanced braces, 3-theme parity (dark/light/original), and prefers-reduced-motion coverage across all v6 components', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/renderer/styles.css'), 'utf8');

  // Verify balanced braces (stripping /* ... */ comments and quoted strings first)
  const stripped = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  let depth = 0;
  for (let i = 0; i < stripped.length; i += 1) {
    if (stripped[i] === '{') depth += 1;
    else if (stripped[i] === '}') depth -= 1;
    assert.ok(depth >= 0, `Unexpected closing brace in styles.css near offset ${i}`);
  }
  assert.equal(depth, 0, 'styles.css must have balanced { } blocks');

  // Verify both light and original theme overrides exist for every Stage 1-6 UI surface
  const themedSelectors = [
    '.settings-cat-btn.active',
    '.keybinding-error-banner',
    '.selector-meta-line.error',
    '.backup-status-banner',
    '.copilot-msg.assistant',
    '.copilot-input',
    '.coursehub-chapter',
    '.roadmap-sticky-header',
    '.roadmap-map-node',
    '.roadmap-detail-drawer',
    '.notes-snippet-bar',
    '.note-mermaid-card',
    '.fc-flip-card',
    '.pomo-chart-card',
  ];
  for (const sel of themedSelectors) {
    assert.ok(
      css.includes(`html[data-theme="light"] ${sel}`),
      `Missing light theme override for ${sel}`
    );
    assert.ok(
      css.includes(`html[data-theme="original"] ${sel}`),
      `Missing original theme override for ${sel}`
    );
  }

  // Verify prefers-reduced-motion covers animated v6 components
  const reducedBlocks = css.match(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{[\s\S]*?\n\}/g) || [];
  const reducedAll = reducedBlocks.join('\n');
  for (const sel of [
    '.kb-record-btn',
    '.copilot-streaming-dot',
    '.coursehub-course-pill',
    '.roadmap-map-node',
    '.rm-progress-ring',
    '.fc-flip-card',
    '.pomo-bar-fill',
  ]) {
    assert.ok(reducedAll.includes(sel), `Missing prefers-reduced-motion guard for ${sel}`);
  }
});

test('v6 Stage 7: CSP & Electron 35 security invariants hold across all renderer & main JS modules', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '6.2.0');

  const rendererDir = path.join(ROOT, 'src/renderer');
  const mainDir = path.join(ROOT, 'src/main');

  for (const file of fs.readdirSync(rendererDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(rendererDir, file), 'utf8');
    assert.equal(/\beval\s*\(/.test(src), false, `Renderer file ${file} must not call eval()`);
    assert.equal(/\bnew\s+Function\s*\(/.test(src), false, `Renderer file ${file} must not call new Function()`);
  }

  for (const file of fs.readdirSync(mainDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(mainDir, file), 'utf8');
    assert.equal(/\beval\s*\(/.test(src), false, `Main file ${file} must not call eval()`);
    assert.equal(/\bnew\s+Function\s*\(/.test(src), false, `Main file ${file} must not call new Function()`);
  }

  const mainSrc = fs.readFileSync(path.join(mainDir, 'main.js'), 'utf8');
  assert.equal(mainSrc.includes('nodeIntegration: true'), false);
  assert.equal(mainSrc.includes('contextIsolation: false'), false);
  assert.equal(mainSrc.includes('sandbox: false'), false);

  const studyToolsSrc = fs.readFileSync(path.join(rendererDir, 'study-tools.js'), 'utf8');
  assert.ok(studyToolsSrc.includes("securityLevel: 'strict'"), 'Mermaid must run in strict securityLevel');

  // Verify v6 userData stores are all covered by encrypted backup whitelist (and no DPAPI vaults included)
  for (const storeFile of [
    'settings.json',
    'academic-db.json',
    'exams-db.json',
    'notes-db.json',
    'copilot-history.json',
    'course-materials.json',
    'flashcards.json',
    'pomodoro-stats.json',
  ]) {
    assert.ok(ALLOWED_BACKUP_FILES.includes(storeFile), `Backup whitelist missing ${storeFile}`);
  }
  for (const forbiddenVault of ['credentials.json', 'ai-key.json', 'telegram-vault.json']) {
    assert.equal(ALLOWED_BACKUP_FILES.includes(forbiddenVault), false, `DPAPI vault ${forbiddenVault} must never be in backup whitelist`);
  }
});

test('v6 Stage 7: Legacy v5.0.1 userData directory upgrades cleanly across all v6.0.0 stores with zero data loss', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s7-mig-'));
  try {
    // Seed minimal legacy v5.0.1 files
    fs.writeFileSync(
      path.join(tmpDir, 'settings.json'),
      JSON.stringify({ theme: 'light', zoomFactor: 1.1, lastTab: 'stinfo' }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'academic-db.json'),
      JSON.stringify({
        courses: {
          MT1003: { code: 'MT1003', name: 'Giải tích 1', credits: 4, status: 'completed' },
        },
        reminders: [{ id: 'r1', title: 'Nộp bài Lab 1', remindAt: '2027-02-01T10:00:00.000Z' }],
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'notes-db.json'),
      JSON.stringify({ EE1009: { content: '# Kỹ thuật số\nFlip-flop D', updatedAt: '2026-12-01T00:00:00.000Z' } }),
      'utf8'
    );

    const settings = createSettingsStore(tmpDir).load();
    assert.equal(settings.theme, 'light');
    assert.equal(settings.zoomFactor, 1.1);
    assert.equal(settings.keybindings.openFlashcards, 'Alt+S');
    assert.equal(settings.keybindings.toggleCopilot, 'Alt+A');

    const academic = createAcademicStore(path.join(tmpDir, 'academic-db.json')).getState();
    assert.equal(academic.courses.MT1003.status, 'completed');
    assert.equal(academic.reminders.length, 1);

    const notes = createNotesStore(tmpDir).getAll();
    assert.match(notes.EE1009.content, /Flip-flop D/);

    const exams = createExamsStore(tmpDir).getState();
    assert.ok(Array.isArray(exams.subjects) && exams.subjects.length > 0);

    // Brand-new v6 stores initialize cleanly on a legacy v5 directory
    assert.deepEqual(createCopilotStore(tmpDir).getThread('GENERAL').messages, []);
    assert.deepEqual(createCourseMaterialsStore(tmpDir).getAll(), {});
    assert.equal(createFlashcardsStore(tmpDir).getAll().cards.length, 0);
    assert.equal(createPomodoroStore(tmpDir).getWeeklyStats().weekSessions, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
