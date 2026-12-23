const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const { createSettingsStore, DEFAULT_SETTINGS } = require('../src/main/settings');
const { createCredentialVault } = require('../src/main/credentials');
const {
  PORTALS,
  getPortalById,
  isHcmutUrl,
  isSsoUrl,
  isLmsLoginUrl,
  matchPortalIdForUrl,
} = require('../src/main/portals');
const { getThemeCss } = require('../src/main/themes');
const {
  buildSsoAutofillScript,
  buildLmsSsoRedirectScript,
  buildMyBkLoginClickScript,
} = require('../src/main/sso-autofill');
const { buildWebInteractionsScript } = require('../src/main/interactions');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-desktop-test-'));
}

test('settings store loads defaults, saves updates, and sanitizes invalid values', () => {
  const dir = makeTempDir();
  const store = createSettingsStore(dir);

  const initial = store.load();
  assert.equal(initial.theme, DEFAULT_SETTINGS.theme);
  assert.equal(initial.autoLogin, true);

  const updated = store.save({
    theme: 'light',
    zoomFactor: 3.5, // should clamp to 1.5
    sidebarCollapsed: true,
    lastTab: 'lms',
  });
  assert.equal(updated.theme, 'light');
  assert.equal(updated.zoomFactor, 1.5);
  assert.equal(updated.sidebarCollapsed, true);
  assert.equal(updated.lastTab, 'lms');

  const reloaded = store.load();
  assert.equal(reloaded.theme, 'light');
  assert.equal(reloaded.lastTab, 'lms');

  const sanitized = store.save({ theme: 'invalid-theme', zoomFactor: 0.1 });
  assert.equal(sanitized.theme, DEFAULT_SETTINGS.theme);
  assert.equal(sanitized.zoomFactor, 0.7);
});

test('credential vault encrypts via safeStorage and never writes plaintext to disk', () => {
  const dir = makeTempDir();
  const mockSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from(`ENC::${Buffer.from(plain, 'utf8').toString('hex')}`, 'utf8'),
    decryptString: (buf) => {
      const str = buf.toString('utf8');
      assert.ok(str.startsWith('ENC::'));
      return Buffer.from(str.slice(5), 'hex').toString('utf8');
    },
  };

  const vault = createCredentialVault(dir, mockSafeStorage);
  assert.equal(vault.getStatus().hasCredentials, false);

  vault.saveCredentials('sv.bachkhoa', 'SuperSecret!123');

  const rawFile = fs.readFileSync(vault.filePath, 'utf8');
  assert.equal(rawFile.includes('SuperSecret!123'), false);
  assert.equal(rawFile.includes('sv.bachkhoa'), false);

  const loaded = vault.loadCredentials();
  assert.equal(loaded.username, 'sv.bachkhoa');
  assert.equal(loaded.password, 'SuperSecret!123');
  assert.equal(vault.getStatus().hasCredentials, true);
  assert.equal(vault.getStatus().username, 'sv.bachkhoa');

  vault.clearCredentials();
  assert.equal(vault.getStatus().hasCredentials, false);
  assert.equal(vault.loadCredentials(), null);
});

test('credential vault refuses to save when OS encryption is unavailable', () => {
  const dir = makeTempDir();
  const disabledSafeStorage = { isEncryptionAvailable: () => false };
  const vault = createCredentialVault(dir, disabledSafeStorage);

  assert.throws(() => vault.saveCredentials('user', 'pass'));
});

test('portals helpers classify HCMUT URLs and match portal tabs accurately', () => {
  assert.equal(PORTALS.length, 5);
  assert.equal(getPortalById('lms').id, 'lms');
  assert.equal(getPortalById('dkmh').id, 'dkmh');
  assert.equal(getPortalById('unknown').id, 'lms');

  assert.equal(isHcmutUrl('https://mybk.hcmut.edu.vn/my/index.action'), true);
  assert.equal(isHcmutUrl('https://lms.hcmut.edu.vn/course/view.php?id=10'), true);
  assert.equal(isHcmutUrl('https://google.com'), false);

  assert.equal(isSsoUrl('https://sso.hcmut.edu.vn/cas/login?service=https://mybk.hcmut.edu.vn'), true);
  assert.equal(isSsoUrl('https://mybk.hcmut.edu.vn/my/index.action'), false);

  assert.equal(isLmsLoginUrl('https://lms.hcmut.edu.vn/login/index.php'), true);
  assert.equal(isLmsLoginUrl('https://lms.hcmut.edu.vn/my/'), false);

  assert.equal(matchPortalIdForUrl('https://mybk.hcmut.edu.vn/my/index.action'), 'mybk');
  assert.equal(matchPortalIdForUrl('https://mybk.hcmut.edu.vn/app/'), 'stinfo');
  assert.equal(matchPortalIdForUrl('https://mybk.hcmut.edu.vn/stinfo/lichhoc'), 'stinfo');
  assert.equal(matchPortalIdForUrl('https://mybk.hcmut.edu.vn/dkmh/home.action'), 'dkmh');
  assert.equal(matchPortalIdForUrl('https://lms.hcmut.edu.vn/my/'), 'lms');
  assert.equal(matchPortalIdForUrl('https://bkpay.hcmut.edu.vn/'), 'bkpay');
  assert.equal(matchPortalIdForUrl('https://example.com'), null);
});

test('themes generator outputs appropriate CSS for dark, light, original, and SSO', () => {
  assert.equal(getThemeCss('original', 'https://mybk.hcmut.edu.vn/my/index.action'), '');

  const darkMyBk = getThemeCss('dark', 'https://mybk.hcmut.edu.vn/my/index.action');
  assert.ok(darkMyBk.includes('color-scheme: dark'));
  assert.ok(!darkMyBk.includes('form#fm1'));

  const darkSso = getThemeCss('dark', 'https://sso.hcmut.edu.vn/cas/login');
  assert.ok(darkSso.includes('form#fm1'));

  const lightLms = getThemeCss('light', 'https://lms.hcmut.edu.vn/my/');
  assert.ok(lightLms.includes('color-scheme: light'));
});

test('SSO autofill, LMS redirect, MyBK login, and neon FX scripts are syntactically valid', () => {
  const ssoScript = buildSsoAutofillScript('user"test', "p@ss'word\\123");
  assert.doesNotThrow(() => new vm.Script(ssoScript));
  assert.ok(ssoScript.includes('captcha_or_2fa'));
  assert.ok(ssoScript.includes('error_present'));
  assert.ok(ssoScript.includes('isVisible'));

  const lmsScript = buildLmsSsoRedirectScript();
  assert.doesNotThrow(() => new vm.Script(lmsScript));
  assert.ok(lmsScript.includes('authCAS'));
  assert.ok(lmsScript.includes('sso.hcmut.edu.vn'));

  const mybkScript = buildMyBkLoginClickScript();
  assert.doesNotThrow(() => new vm.Script(mybkScript));

  const fxEnabled = buildWebInteractionsScript(true);
  assert.doesNotThrow(() => new vm.Script(fxEnabled));
  assert.ok(fxEnabled.includes('mybk-fx-spark'));

  const fxDisabled = buildWebInteractionsScript(false);
  assert.doesNotThrow(() => new vm.Script(fxDisabled));
  assert.ok(fxDisabled.includes('window.__mybkNeonEnabled = false'));
});
