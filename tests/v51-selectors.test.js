const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  loadBundledSelectors,
  validateSelectorConfig,
  createSelectorConfigManager,
} = require('../src/main/selector-config');
const { buildStInfoSpaNavScript } = require('../src/main/sync-orchestrator');

test('v5.1 P0.2: remote selector config fetches, validates, caches, and falls back offline safely', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-sel-'));
  try {
    const bundled = loadBundledSelectors();
    const remotePayload = {
      ...bundled,
      configVersion: '5.1.0-hotfix-1',
      updatedAt: '2026-12-28',
      selectors: {
        ...bundled.selectors,
        sidebarToggle: '.new-sidebar-btn',
      },
    };

    const mgr = createSelectorConfigManager({
      userDataDir: tmpDir,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => remotePayload }),
    });
    assert.equal(mgr.getStatus().source, 'bundled');

    const res = await mgr.refresh();
    assert.equal(res.ok, true);
    assert.equal(res.status.source, 'remote');
    assert.equal(res.status.configVersion, '5.1.0-hotfix-1');
    assert.equal(mgr.getConfig().selectors.sidebarToggle, '.new-sidebar-btn');

    // Verify dynamic injection into buildStInfoSpaNavScript
    const script = buildStInfoSpaNavScript(['thoi khoa bieu'], mgr.getConfig().selectors);
    assert.ok(script.includes('.new-sidebar-btn'));

    // Fresh manager should load from cache
    const mgr2 = createSelectorConfigManager({
      userDataDir: tmpDir,
      fetchImpl: async () => ({ ok: false, status: 503 }),
    });
    assert.equal(mgr2.getStatus().source, 'cache');
    assert.equal(mgr2.getStatus().configVersion, '5.1.0-hotfix-1');

    // Failed remote refresh must keep cached config intact
    const failRes = await mgr2.refresh();
    assert.equal(failRes.ok, false);
    assert.equal(mgr2.getConfig().configVersion, '5.1.0-hotfix-1');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v5.1 P0.2: validateSelectorConfig rejects non-HCMUT URLs and unsafe selectors', () => {
  const bundled = loadBundledSelectors();

  assert.throws(
    () =>
      validateSelectorConfig({
        ...bundled,
        portals: { ...bundled.portals, lmsUrl: 'https://evil.example.com/login' },
      }),
    /hcmut\.edu\.vn/i
  );

  assert.throws(
    () =>
      validateSelectorConfig({
        ...bundled,
        selectors: { ...bundled.selectors, domReady: '<script>alert(1)</script>' },
      }),
    /CSS selector không hợp lệ/i
  );
});
