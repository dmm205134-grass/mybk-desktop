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
const { createExamsStore } = require('../src/main/exams-store');
const {
  createAiKeyVault,
  parseJsonResponse,
  extractExamWithAi,
  solveAndGradeExamWithAi,
} = require('../src/main/exam-ai');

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

  const presetAndWallpaper = store.save({
    darkPreset: 'carbon',
    wallpaper: {
      enabled: true,
      source: 'https://example.com/wall.jpg',
      posX: 150, // clamp to 100
      posY: -20, // clamp to 0
      zoom: 350, // clamp to 200
      dim: 120,  // clamp to 85
      blur: 40,  // clamp to 24
      rotation: -90, // normalize to 270
    },
  });
  assert.equal(presetAndWallpaper.darkPreset, 'carbon');
  assert.equal(presetAndWallpaper.wallpaper.enabled, true);
  assert.equal(presetAndWallpaper.wallpaper.source, 'https://example.com/wall.jpg');
  assert.equal(presetAndWallpaper.wallpaper.posX, 100);
  assert.equal(presetAndWallpaper.wallpaper.posY, 0);
  assert.equal(presetAndWallpaper.wallpaper.zoom, 200);
  assert.equal(presetAndWallpaper.wallpaper.dim, 85);
  assert.equal(presetAndWallpaper.wallpaper.blur, 24);
  assert.equal(presetAndWallpaper.wallpaper.rotation, 270);

  const invalidPreset = store.save({ darkPreset: 'unknown-preset' });
  assert.equal(invalidPreset.darkPreset, 'vscode-agy');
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

test('exams store manages subjects, exams, moving between subjects, and attempt history', () => {
  const dir = makeTempDir();
  const store = createExamsStore(dir);

  const initial = store.getState();
  assert.ok(initial.subjects.length >= 4);
  assert.equal(initial.exams.length, 0);

  const { subject: newSubj } = store.addSubject('Xác suất thống kê');
  assert.equal(newSubj.name, 'Xác suất thống kê');

  const { exam } = store.addExam({
    subjectId: newSubj.id,
    title: 'Đề giữa kỳ XSTK HK251',
    durationMinutes: 45,
    questions: [{ id: 'q-1', number: 1, type: 'mcq', prompt: 'Tính P(A)?', options: [{ key: 'A', text: '0.5' }], points: 1 }],
  });
  assert.equal(exam.subjectId, newSubj.id);
  assert.equal(store.getState().exams.length, 1);

  const otherSubj = initial.subjects[0];
  store.moveExam(exam.id, otherSubj.id);
  assert.equal(store.getState().exams[0].subjectId, otherSubj.id);

  store.saveAttempt(exam.id, { score10: 9.5, totalEarned: 9.5, totalPossible: 10, results: [] });
  assert.equal(store.getState().exams[0].attempts.length, 1);
  assert.equal(store.getState().exams[0].attempts[0].score10, 9.5);

  store.deleteExam(exam.id);
  assert.equal(store.getState().exams.length, 0);
});

test('AI key vault encrypts Gemini API key and exam AI extractor/solver handle structured JSON', async () => {
  const dir = makeTempDir();
  const mockSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from(`KEY::${Buffer.from(plain, 'utf8').toString('hex')}`, 'utf8'),
    decryptString: (buf) => Buffer.from(buf.toString('utf8').slice(5), 'hex').toString('utf8'),
  };

  const vault = createAiKeyVault(dir, mockSafeStorage);
  assert.equal(vault.getStatus().hasApiKey, false);
  vault.saveApiKey('AIzaSyTestSecretKey123456');
  assert.equal(vault.getStatus().hasApiKey, true);
  assert.equal(fs.readFileSync(vault.filePath, 'utf8').includes('AIzaSyTestSecretKey123456'), false);
  assert.equal(vault.loadApiKey(), 'AIzaSyTestSecretKey123456');

  assert.deepEqual(parseJsonResponse('```json\n{"ok":true}\n```'), { ok: true });

  const mockExtractFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  title: 'Đề Giải tích 1',
                  durationMinutes: 60,
                  questions: [
                    {
                      number: 1,
                      type: 'mcq',
                      prompt: 'Tính $\\lim_{x\\to 0} \\frac{\\sin x}{x}$',
                      options: [
                        { key: 'A', text: '0' },
                        { key: 'B', text: '1' },
                      ],
                      points: 1,
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const extracted = await extractExamWithAi({
    apiKey: 'AIzaTest',
    filePaths: [],
    pastedText: 'Câu 1: Tính lim sin(x)/x khi x->0. A. 0 B. 1',
    fetchImpl: mockExtractFetch,
  });
  assert.equal(extracted.title, 'Đề Giải tích 1');
  assert.equal(extracted.questions.length, 1);
  assert.equal(extracted.questions[0].type, 'mcq');

  const mockGradeFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  totalEarned: 1,
                  totalPossible: 1,
                  summary: 'Làm bài rất tốt!',
                  studyTips: 'Tiếp tục phát huy.',
                  results: [
                    {
                      id: 'q-1',
                      correctAnswer: 'B',
                      status: 'correct',
                      earnedPoints: 1,
                      maxPoints: 1,
                      explanation: 'Áp dụng giới hạn cơ bản $\\lim_{x\\to 0}\\frac{\\sin x}{x} = 1$.',
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const graded = await solveAndGradeExamWithAi({
    apiKey: 'AIzaTest',
    exam: extracted,
    userAnswers: { 'q-1': 'B' },
    fetchImpl: mockGradeFetch,
  });
  assert.equal(graded.score10, 10);
  assert.equal(graded.results[0].status, 'correct');
  assert.equal(graded.results[0].correctAnswer, 'B');
});

test('exams store includes full TKVM 2024 curriculum and safely migrates legacy v1 exams', () => {
  const dir = makeTempDir();
  // Simulate legacy v1 exams-db.json
  fs.writeFileSync(
    path.join(dir, 'exams-db.json'),
    JSON.stringify({
      subjects: [{ id: 'subj-gt', name: 'Giải tích' }, { id: 'subj-custom', name: 'Môn riêng' }],
      exams: [{ id: 'exam-old', subjectId: 'subj-gt', title: 'Đề cũ', questions: [], attempts: [] }],
    }),
    'utf8'
  );

  const store = createExamsStore(dir);
  const state = store.getState();

  assert.equal(state.curriculumVersion, 2);
  assert.ok(state.subjects.some((s) => s.code === 'EE3201' && s.semester === 'HK5'));
  assert.ok(state.subjects.some((s) => s.code === 'EE3117' && s.semester === 'HK6'));
  assert.ok(state.subjects.some((s) => s.id === 'subj-custom'));
  // Legacy exam under subj-gt should be remapped cleanly to MT1003 (Giải tích 1)
  assert.equal(state.exams[0].subjectId, 'MT1003');
});

test('extractExamWithAi detects matching curriculum subjectId when subjects catalog is provided', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  title: 'Midterm C Programming',
                  detectedSubjectId: 'EE2081',
                  durationMinutes: 60,
                  questions: [
                    {
                      number: 1,
                      type: 'mcq',
                      prompt: 'What is the output?\n```c\nint main() { return 0; }\n```',
                      options: [{ key: 'A', text: '0' }, { key: 'B', text: '1' }],
                      points: 1,
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const extracted = await extractExamWithAi({
    apiKey: 'AIzaTest',
    filePaths: [],
    pastedText: 'C pointer exam',
    subjects: [
      { id: 'MT1003', code: 'MT1003', name: 'Giải tích 1', semester: 'HK1' },
      { id: 'EE2081', code: 'EE2081', name: 'Ngôn ngữ lập trình', semester: 'HK3' },
    ],
    fetchImpl: mockFetch,
  });

  assert.equal(extracted.detectedSubjectId, 'EE2081');
});

test('music URL parser handles Spotify, YouTube Music, YouTube, transport & dark guard scripts', () => {
  const {
    parseMusicUrl,
    buildMusicVolumeScript,
    buildMusicControlScript,
    buildMusicStateReadScript,
  } = require('../src/main/music-url');
  const { buildDarkModeGuardScript } = require('../src/main/themes');

  const sp = parseMusicUrl('https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS?si=abc');
  assert.equal(sp.ok, true);
  assert.equal(sp.provider, 'spotify');
  assert.equal(sp.compactHeight, 156);
  assert.ok(sp.url.startsWith('https://open.spotify.com/embed/playlist/37i9dQZF1DX8Uebhn9wzrS'));

  const spTrack = parseMusicUrl('https://open.spotify.com/track/12345abc');
  assert.equal(spTrack.ok, true);
  assert.equal(spTrack.compactHeight, 84);

  const ytm = parseMusicUrl('https://music.youtube.com/playlist?list=RDCLAK5uy_test');
  assert.equal(ytm.ok, true);
  assert.equal(ytm.provider, 'ytmusic');

  const yt = parseMusicUrl('https://youtu.be/jfKfPfyJRdk');
  assert.equal(yt.ok, true);
  assert.equal(yt.provider, 'youtube');

  const bad = parseMusicUrl('https://example.com/song');
  assert.equal(bad.ok, false);

  const volScript = buildMusicVolumeScript(18);
  assert.doesNotThrow(() => new vm.Script(volScript));
  assert.ok(volScript.includes('0.180'));

  assert.doesNotThrow(() => new vm.Script(buildMusicControlScript('next')));
  assert.doesNotThrow(() => new vm.Script(buildMusicControlScript('seek', 42)));
  assert.doesNotThrow(() => new vm.Script(buildMusicStateReadScript()));
  assert.doesNotThrow(() => new vm.Script(buildDarkModeGuardScript(true)));
  assert.doesNotThrow(() => new vm.Script(buildDarkModeGuardScript(false)));

  const dir = makeTempDir();
  const store = createSettingsStore(dir);
  const saved = store.save({
    minimizeToTray: false,
    splitRatio: 0.9, // clamp to 0.7
    music: { mode: 'custom', customUrl: 'https://open.spotify.com/playlist/123', volume: 150, spotifyMode: 'web' },
    pomodoro: { focusMin: 30, breakMin: 10 },
  });
  assert.equal(saved.minimizeToTray, false);
  assert.equal(saved.splitRatio, 0.7);
  assert.equal(saved.music.mode, 'custom');
  assert.equal(saved.music.volume, 100);
  assert.equal(saved.music.spotifyMode, 'web');
  assert.equal(saved.pomodoro.focusMin, 30);

  const spWeb = parseMusicUrl('https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS', { spotifyMode: 'web' });
  assert.equal(spWeb.ok, true);
  assert.equal(spWeb.url, 'https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS');
  assert.equal(spWeb.compactHeight, 360);
});

test('updater compares semver and picks Windows Setup .exe asset from GitHub Release', async () => {
  const { compareSemver, pickSetupAsset, checkForUpdates } = require('../src/main/updater');

  assert.equal(compareSemver('3.0.0', '2.5.1'), 1);
  assert.equal(compareSemver('2.5.1', '2.5.1'), 0);
  assert.equal(compareSemver('2.4.9', '2.5.0'), -1);

  const asset = pickSetupAsset([
    { name: 'MyBK-Desktop-Portable-3.0.0.exe', browser_download_url: 'https://example.com/portable.exe', size: 100 },
    { name: 'MyBK.Desktop.Setup.3.0.0.exe', browser_download_url: 'https://example.com/setup.exe', size: 200 },
  ]);
  assert.equal(asset.name, 'MyBK.Desktop.Setup.3.0.0.exe');

  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      tag_name: 'v3.1.0',
      name: 'MyBK Desktop v3.1.0',
      html_url: 'https://github.com/test/repo/releases/tag/v3.1.0',
      assets: [{ name: 'MyBK.Desktop.Setup.3.1.0.exe', browser_download_url: 'https://example.com/setup310.exe', size: 1234 }],
    }),
  });
  const res = await checkForUpdates({ currentVersion: '3.0.0', fetchImpl: mockFetch });
  assert.equal(res.ok, true);
  assert.equal(res.hasUpdate, true);
  assert.equal(res.latestVersion, '3.1.0');
  assert.equal(res.downloadUrl, 'https://example.com/setup310.exe');
});

test('notes store persists per-subject notes and exams store builds mistake review exams', () => {
  const { createNotesStore } = require('../src/main/notes-store');
  const dir = makeTempDir();

  const notes = createNotesStore(dir);
  notes.saveNote('EE1009', '# Kỹ thuật số\n$Y = A \\cdot B$');
  assert.ok(notes.getAll().EE1009.content.includes('Kỹ thuật số'));
  notes.deleteNote('EE1009');
  assert.equal(notes.getAll().EE1009, undefined);

  const exams = createExamsStore(dir);
  const { exam } = exams.addExam({
    subjectId: 'EE1009',
    title: 'GK Kỹ thuật số',
    durationMinutes: 45,
    questions: [
      { id: 'q-1', number: 1, type: 'mcq', prompt: '1+1=?', options: [{ key: 'A', text: '2' }], points: 1 },
      { id: 'q-2', number: 2, type: 'mcq', prompt: '2+2=?', options: [{ key: 'B', text: '4' }], points: 1 },
    ],
  });
  exams.saveAttempt(exam.id, {
    score10: 5,
    results: [
      { id: 'q-1', status: 'correct', correctAnswer: 'A', explanation: 'OK' },
      { id: 'q-2', status: 'wrong', correctAnswer: 'B', explanation: '2+2=4' },
    ],
  });

  const mistakes = exams.getMistakes('EE1009');
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].question.prompt, '2+2=?');

  const review = exams.buildMistakeExam('EE1009');
  assert.equal(review.exam.questions.length, 1);
  assert.ok(review.exam.title.includes('Ôn câu sai'));
});
