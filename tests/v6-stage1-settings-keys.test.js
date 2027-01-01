const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const {
  KEYBINDING_DEFINITIONS,
  DEFAULT_KEYBINDINGS,
  normalizeAccelerator,
  inputToAccelerator,
  sanitizeKeybindings,
  validateAndApplyKeybinding,
} = require('../src/main/keybindings');
const { createSettingsStore } = require('../src/main/settings');

test('v6 Stage 1: normalizeAccelerator & inputToAccelerator validate shortcuts accurately', () => {
  assert.equal(normalizeAccelerator('ctrl+shift+t'), 'Ctrl+Shift+T');
  assert.equal(normalizeAccelerator('Alt+a'), 'Alt+A');
  assert.equal(normalizeAccelerator('control+\\'), 'Ctrl+\\');
  assert.equal(normalizeAccelerator('f5'), 'F5');
  assert.equal(normalizeAccelerator('Ctrl++'), 'Ctrl++');

  // Electron before-input-event & DOM KeyboardEvent inputs
  assert.equal(inputToAccelerator({ control: true, shift: false, alt: false, key: 'k' }), 'Ctrl+K');
  assert.equal(inputToAccelerator({ ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, key: 'q' }), 'Alt+Q');
  assert.equal(inputToAccelerator({ ctrlKey: true, shiftKey: false, altKey: false, key: 'Control' }), '');

  // Invalid / bare keys rejected
  assert.equal(normalizeAccelerator('a'), '');
  assert.equal(normalizeAccelerator('1'), '');
  assert.equal(normalizeAccelerator('Shift+A'), '');
  assert.equal(normalizeAccelerator('Escape'), '');
  assert.equal(normalizeAccelerator('Win+E'), '');
  assert.equal(normalizeAccelerator('Ctrl+'), '');
});

test('v6 Stage 1: validateAndApplyKeybinding blocks reserved OS shortcuts and detects command conflicts', () => {
  const reservedCases = ['Alt+F4', 'Ctrl+W', 'Ctrl+C', 'Ctrl+V', 'F12'];
  for (const key of reservedCases) {
    const res = validateAndApplyKeybinding(DEFAULT_KEYBINDINGS, 'togglePomodoro', key);
    assert.equal(res.ok, false, `Expected ${key} to be blocked as reserved`);
    assert.match(res.error, /hệ thống/i);
  }

  // Conflict with existing command
  const conflict = validateAndApplyKeybinding(DEFAULT_KEYBINDINGS, 'togglePomodoro', 'Ctrl+K');
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflictActionId, 'commandPalette');
  assert.match(conflict.error, /Trùng với lệnh/i);

  // Valid rebind
  const valid = validateAndApplyKeybinding(DEFAULT_KEYBINDINGS, 'togglePomodoro', 'alt+shift+p');
  assert.equal(valid.ok, true);
  assert.equal(valid.accelerator, 'Alt+Shift+P');
  assert.equal(valid.keybindings.togglePomodoro, 'Alt+Shift+P');
  assert.equal(valid.keybindings.commandPalette, 'Ctrl+K');
});

test('v6 Stage 1: settings store loads legacy settings.json cleanly, swaps/sanitizes keybindings, and resets defaults', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s1-'));
  try {
    const settingsPath = path.join(tmpDir, 'settings.json');
    // Legacy v5 settings without keybindings field
    fs.writeFileSync(settingsPath, JSON.stringify({ theme: 'dark', zoomFactor: 1.0 }), 'utf8');

    const store = createSettingsStore(tmpDir);
    const loaded = store.load();
    assert.deepEqual(loaded.keybindings, DEFAULT_KEYBINDINGS);
    assert.equal(Object.keys(loaded.keybindings).length, KEYBINDING_DEFINITIONS.length);

    // Swap Ctrl+1 and Ctrl+2 cleanly via two-pass sanitizer
    const swapped = sanitizeKeybindings({ portalLms: 'Ctrl+2', portalStinfo: 'Ctrl+1' });
    assert.equal(swapped.portalLms, 'Ctrl+2');
    assert.equal(swapped.portalStinfo, 'Ctrl+1');

    // Corrupt / reserved / duplicate saved values get sanitized safely
    // (modeExam appears before toggleCalculator in KEYBINDING_DEFINITIONS, so modeExam wins Alt+M)
    const saved = store.save({
      keybindings: {
        togglePomodoro: 'Alt+F4',
        toggleCalculator: 'Alt+M',
        modeExam: 'Alt+M',
      },
    });
    assert.equal(saved.keybindings.togglePomodoro, DEFAULT_KEYBINDINGS.togglePomodoro);
    assert.equal(saved.keybindings.modeExam, 'Alt+M');
    assert.equal(saved.keybindings.toggleCalculator, DEFAULT_KEYBINDINGS.toggleCalculator);

    // Reset back to defaults
    const reset = store.save({ keybindings: { ...DEFAULT_KEYBINDINGS } });
    assert.deepEqual(reset.keybindings, DEFAULT_KEYBINDINGS);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6 Stage 1: index.html renders 2-column Settings with 6 categories, preserves legacy IDs, and scripts compile cleanly', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'src', 'renderer', 'index.html'), 'utf8');

  const requiredIds = [
    'settings-modal',
    'settings-search-input',
    'settings-cat-nav',
    'settings-content-col',
    'keybindings-list',
    'btn-reset-keybindings',
    'keybinding-error-banner',
    // Preserved legacy IDs
    'theme-grid',
    'dark-preset-grid',
    'toggle-wallpaper',
    'wp-crop-wrap',
    'btn-zoom-out',
    'btn-zoom-in',
    'btn-zoom-reset',
    'toggle-autologin',
    'credentials-form',
    'input-username',
    'input-password',
    'btn-toggle-pass',
    'btn-clear-creds',
    'btn-clear-session',
    'music-source-badge',
    'btn-music-play-modal',
    'btn-apply-music-url',
    'toggle-tray',
    'btn-check-updates',
    'btn-quit-app',
    'input-backup-password',
    'btn-backup-export',
    'btn-backup-import',
    'selector-config-badge',
    'btn-refresh-selectors',
    // New Stage 1 controls
    'settings-ai-key-status',
    'input-settings-ai-key',
    'btn-settings-save-ai-key',
    'settings-pomo-focus',
    'settings-pomo-break',
    'btn-settings-pomo-save',
  ];
  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing id="${id}"`);
  }

  for (const cat of ['appearance', 'account', 'keybindings', 'sync', 'study', 'data']) {
    assert.ok(html.includes(`data-settings-cat="${cat}"`), `index.html missing settings category "${cat}"`);
  }

  for (const rel of [
    'src/main/keybindings.js',
    'src/main/settings.js',
    'src/main/main.js',
    'src/main/preload.js',
    'src/renderer/renderer.js',
    'src/renderer/exam-studio.js',
    'src/renderer/study-tools.js',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.doesNotThrow(() => new vm.Script(src), `${rel} must compile cleanly`);
  }
});
