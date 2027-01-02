const fs = require('fs');
const path = require('path');
const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  safeStorage,
  session,
  shell,
  Menu,
  Tray,
  Notification,
  nativeImage,
  dialog,
} = require('electron');

const { createSettingsStore } = require('./settings');
const {
  KEYBINDING_DEFINITIONS,
  DEFAULT_KEYBINDINGS,
  inputToAccelerator,
  validateAndApplyKeybinding,
} = require('./keybindings');
const { createCredentialVault } = require('./credentials');
const { createExamsStore } = require('./exams-store');
const { createNotesStore } = require('./notes-store');
const {
  createBackupArchive,
  inspectBackupEnvelope,
  restoreBackupToDir,
} = require('./backup-manager');
const { checkForUpdates, downloadUpdateInstaller } = require('./updater');
const {
  CURRICULUM_META,
  SEMESTERS: CURRICULUM_SEMESTERS,
  CAREER_TRACKS,
  ELECTIVE_RULES,
  COURSES: CURRICULUM_COURSES,
  getCourseByCode,
} = require('./curriculum-data');
const { createAcademicStore } = require('./academic-store');
const {
  buildStInfoExtractScript,
  buildLmsExtractScript,
  buildDkmhExtractScript,
  buildPageTextExtractScript,
  buildDkmhHighlightScript,
  normalizeStInfoPayload,
  normalizeLmsPayload,
  normalizeDkmhPayload,
  parseManualDkmhText,
  parseManualTranscriptText,
} = require('./portal-sync');
const portalSync = require('./portal-sync');
const { buildTimetableOptions, exportToIcs } = require('./dkmh-scheduler');
const { createTelegramVault, createReminderEngine } = require('./reminder-engine');
const plannerAi = require('./planner-ai');
const {
  summarizeCourseWithAi,
  generateRoadmapWithAi,
  extractPortalPageWithAi,
  analyzeDkmhWithAi,
} = plannerAi;
const {
  analyzeLearningStyle,
  buildPersonalizedRoadmap,
} = require('./learning-profile');
const { createSyncOrchestrator } = require('./sync-orchestrator');
const { createSelectorConfigManager } = require('./selector-config');
const { callGeminiStream } = require('./ai-client');
const {
  COPILOT_SYSTEM_INSTRUCTION,
  normalizeCourseId,
  detectCourseIdFromContext,
  buildCopilotUserPrompt,
  buildGeminiContents,
  createCopilotStore,
} = require('./copilot-store');
const {
  buildLmsCourseScanScript,
  normalizeCourseMaterialsPayload,
  organizeCourseWithAi,
  classifyCourseFilesWithAi,
  scanAllCurrentLmsCourses,
  createCourseMaterialsStore,
} = require('./lms-course-parser');
const { createFlashcardsStore } = require('./flashcards-store');
const { createPomodoroStore } = require('./pomodoro-store');
const {
  createAiKeyVault,
  extractExamWithAi,
  solveAndGradeExamWithAi,
} = require('./exam-ai');
const {
  PORTALS,
  getPortalById,
  isHcmutUrl,
  isSsoUrl,
  isLmsLoginUrl,
  matchPortalIdForUrl,
} = require('./portals');
const { getThemeCss, buildDarkModeGuardScript } = require('./themes');
const {
  buildSsoAutofillScript,
  buildLmsSsoRedirectScript,
  buildMyBkLoginClickScript,
} = require('./sso-autofill');
const { buildWebInteractionsScript } = require('./interactions');
const {
  MUSIC_VIEW_DARK_CSS,
  parseMusicUrl,
  buildMusicVolumeScript,
  buildMusicControlScript,
  buildMusicStateReadScript,
} = require('./music-url');

const SESSION_PARTITION = 'persist:mybk-session';
const TITLEBAR_HEIGHT = 46; // 44px titlebar + 2px loading bar
const SPLIT_HEADER_HEIGHT = 38;
const SIDEBAR_EXPANDED_WIDTH = 212;
const SIDEBAR_COLLAPSED_WIDTH = 64;
const SIDEBAR_EDGE_WIDTH = 6;
const SIDEBAR_ANIM_MS = 320;
const SSO_COOLDOWN_MS = 15000;

let mainWindow = null;
let tray = null;
let isQuitting = false;
let settingsStore = null;
let credentialVault = null;
let examsStore = null;
let notesStore = null;
let copilotStore = null;
let flashcardsStore = null;
let pomodoroStore = null;
let courseMaterialsStore = null;
let aiKeyVault = null;
let academicStore = null;
let telegramVault = null;
let reminderEngine = null;
let syncOrchestrator = null;
let selectorConfigManager = null;
let currentSettings = null;
let activePortalId = 'lms';
let activeMode = 'portal'; // 'portal' | 'exam' | 'planner'
let isModalOpen = false;
let isKeyRecording = false;
let isTransitioning = false;
let isSidebarPeeking = false;
let portalRevealTimer = null;

/** @type {{ active: boolean, type: 'notes' | 'portal', portalId: string, ratio: number }} */
let splitState = { active: false, type: 'notes', portalId: 'stinfo', ratio: 0.52 };
/** @type {{ open: boolean, ratio: number }} */
let copilotState = { open: false, ratio: 0.68 };
/** @type {AbortController | null} */
let activeCopilotAbort = null;
/** @type {{ view: WebContentsView, portalId: string, cssKeys: string[], lastSsoSubmitAt: number, lastLmsRedirectAt: number, lastMyBkLoginAt: number } | null} */
let secondaryEntry = null;

/** @type {Array<{ id: string, filename: string, savePath: string, receivedBytes: number, totalBytes: number, state: string, startedAt: string }>} */
let downloadsHistory = [];
let latestUpdateInfo = null;

/** @type {WebContentsView | null} */
let musicView = null;
let musicLoadedUrl = '';
let musicCompactHeight = 156;
let musicPollTimer = null;
let isMusicDrawerOpen = false;

let animatedSidebarWidth = SIDEBAR_EXPANDED_WIDTH;
let sidebarAnimTimer = null;

/** @type {Map<string, { view: WebContentsView, cssKeys: string[], lastSsoSubmitAt: number, lastLmsRedirectAt: number, lastMyBkLoginAt: number }>} */
const portalViews = new Map();

function sendToShell(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function getTargetSidebarWidth() {
  if (!currentSettings) return SIDEBAR_EXPANDED_WIDTH;
  if (currentSettings.sidebarHidden) {
    if (isSidebarPeeking) {
      return currentSettings.sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH;
    }
    return SIDEBAR_EDGE_WIDTH;
  }
  return currentSettings.sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH;
}

function getContentBounds(sidebarWidthOverride = null) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { x: SIDEBAR_EXPANDED_WIDTH, y: TITLEBAR_HEIGHT, width: 1000, height: 700 };
  }
  const [width, height] = mainWindow.getContentSize();
  const sidebarW = Math.round(
    sidebarWidthOverride != null ? sidebarWidthOverride : getTargetSidebarWidth()
  );
  return {
    x: sidebarW,
    y: TITLEBAR_HEIGHT,
    width: Math.max(0, width - sidebarW),
    height: Math.max(0, height - TITLEBAR_HEIGHT),
  };
}

let musicViewOnTop = false;
let musicPollInFlight = false;

function layoutMusicView() {
  if (!musicView || !mainWindow || mainWindow.isDestroyed()) return;
  if (musicView.webContents.isDestroyed()) {
    musicView = null;
    musicViewOnTop = false;
    return;
  }
  const [winW] = mainWindow.getContentSize();
  const w = Math.min(344, Math.max(280, winW - 40));
  const h = musicCompactHeight || 156;
  if (isMusicDrawerOpen && !isModalOpen) {
    if (!musicViewOnTop) {
      try {
        mainWindow.contentView.removeChildView(musicView);
        mainWindow.contentView.addChildView(musicView);
        musicViewOnTop = true;
      } catch {
        // Ignore if already top-most
      }
    }
    // Compact top-right micro-drawer directly below the Titlebar Music button
    musicView.setBounds({
      x: Math.max(12, winW - w - 16),
      y: TITLEBAR_HEIGHT + 6,
      width: w,
      height: h,
    });
    musicView.setVisible(true);
  } else {
    musicViewOnTop = false;
    musicView.setBounds({ x: -2000, y: -2000, width: w, height: h });
    musicView.setVisible(false);
  }
}

async function applyMusicVolume(volumePercent) {
  if (!musicView || musicView.webContents.isDestroyed()) return;
  const vol = Math.min(100, Math.max(0, Number(volumePercent) || 0));
  musicView.webContents.setAudioMuted(vol <= 0);
  try {
    await musicView.webContents.executeJavaScript(buildMusicVolumeScript(vol), true);
  } catch {
    // Page might still be loading
  }
}

function stopMusicPolling() {
  if (musicPollTimer) {
    clearInterval(musicPollTimer);
    musicPollTimer = null;
  }
  musicPollInFlight = false;
}

function startMusicPolling() {
  stopMusicPolling();
  musicPollTimer = setInterval(async () => {
    if (musicPollInFlight) return;
    if (!musicView || musicView.webContents.isDestroyed()) {
      stopMusicPolling();
      return;
    }
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized() || !mainWindow.isVisible()) {
      return;
    }
    musicPollInFlight = true;
    try {
      const st = await musicView.webContents.executeJavaScript(buildMusicStateReadScript(), true);
      if (st) {
        sendToShell('music:state', st);
      }
    } catch {
      // Ignore transient navigation errors
    } finally {
      musicPollInFlight = false;
    }
  }, 1000);
}

function destroyMusicView() {
  stopMusicPolling();
  if (!musicView) return;
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.contentView.removeChildView(musicView);
    }
    if (!musicView.webContents.isDestroyed()) {
      musicView.webContents.close();
    }
  } catch {
    // Ignore cleanup errors
  }
  musicView = null;
  musicLoadedUrl = '';
  isMusicDrawerOpen = false;
}

function ensureMusicView(targetUrl, volumePercent, compactHeight = 156) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  musicCompactHeight = compactHeight || 156;
  if (!musicView || musicView.webContents.isDestroyed()) {
    musicView = new WebContentsView({
      webPreferences: {
        partition: SESSION_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    musicView.setBackgroundColor('#121212');
    mainWindow.contentView.addChildView(musicView);
    const applyDarkAndVol = () => {
      if (!musicView || musicView.webContents.isDestroyed()) return;
      musicView.webContents.insertCSS(MUSIC_VIEW_DARK_CSS).catch(() => {});
      applyMusicVolume(currentSettings.music ? currentSettings.music.volume : 18);
    };
    musicView.webContents.on('did-finish-load', applyDarkAndVol);
    musicView.webContents.on('dom-ready', applyDarkAndVol);
    musicView.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url);
      return { action: 'deny' };
    });
  }
  if (musicLoadedUrl !== targetUrl) {
    musicLoadedUrl = targetUrl;
    musicView.webContents.loadURL(targetUrl);
  }
  applyMusicVolume(volumePercent);
  startMusicPolling();
  layoutMusicView();
}

function ensureSecondaryPortalView(portalId) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const portal = getPortalById(portalId);
  if (secondaryEntry && !secondaryEntry.view.webContents.isDestroyed()) {
    if (secondaryEntry.portalId !== portal.id) {
      secondaryEntry.portalId = portal.id;
      secondaryEntry.view.webContents.loadURL(portal.url);
    }
    return secondaryEntry;
  }

  const view = new WebContentsView({
    webPreferences: {
      partition: SESSION_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  secondaryEntry = {
    view,
    portalId: portal.id,
    cssKeys: [],
    lastSsoSubmitAt: 0,
    lastLmsRedirectAt: 0,
    lastMyBkLoginAt: 0,
  };
  mainWindow.contentView.addChildView(view);
  view.setVisible(false);

  const wc = view.webContents;
  wc.setZoomFactor(currentSettings ? currentSettings.zoomFactor : 1.0);
  wc.on('before-input-event', handleKeyboardShortcut);
  attachHighlightContextMenu(wc);
  wc.setWindowOpenHandler(({ url }) => {
    if (isHcmutUrl(url)) {
      wc.loadURL(url);
      return { action: 'deny' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('dom-ready', async () => {
    if (secondaryEntry) await applyThemeToEntry(secondaryEntry);
  });
  wc.on('did-finish-load', async () => {
    if (secondaryEntry) {
      await applyThemeToEntry(secondaryEntry);
      await maybeHandleSso(secondaryEntry.portalId, secondaryEntry);
    }
  });

  wc.loadURL(portal.url);
  return secondaryEntry;
}

function getKnownLmsCoursesForContext() {
  try {
    const st = academicStore && typeof academicStore.getState === 'function' ? academicStore.getState() : null;
    return st && Array.isArray(st.lmsCourses) ? st.lmsCourses : [];
  } catch {
    return [];
  }
}

function dispatchSelectionAction(action, selectionText, pageTitle = '', pageUrl = '') {
  const cleanText = String(selectionText || '').trim();
  if (!cleanText) return false;
  const courseId = detectCourseIdFromContext({
    pageTitle,
    pageUrl,
    knownCourses: getKnownLmsCoursesForContext(),
  });
  sendToShell('copilot:selection-action', {
    action: action || 'ask',
    text: cleanText,
    courseId,
    pageTitle: String(pageTitle || '').trim(),
    pageUrl: String(pageUrl || '').trim(),
  });
  return true;
}

function attachHighlightContextMenu(wc) {
  if (!wc || wc.isDestroyed()) return;
  wc.on('context-menu', (_event, params) => {
    const sel = String((params && params.selectionText) || '').trim();
    const pageUrl = String((params && params.pageURL) || (wc.isDestroyed() ? '' : wc.getURL()) || '');
    const pageTitle = String(wc.isDestroyed() ? '' : wc.getTitle() || '');

    if (!sel) {
      if (params && params.isEditable) {
        const editMenu = Menu.buildFromTemplate([
          { label: 'Cắt', role: 'cut' },
          { label: 'Sao chép', role: 'copy' },
          { label: 'Dán', role: 'paste' },
          { type: 'separator' },
          { label: 'Chọn tất cả', role: 'selectAll' },
        ]);
        editMenu.popup({ window: mainWindow || undefined });
      }
      return;
    }

    const template = [
      {
        label: '✨ Hỏi AI về đoạn này',
        click: () => dispatchSelectionAction('ask', sel, pageTitle, pageUrl),
      },
      {
        label: '📖 Giải thích chi tiết',
        click: () => dispatchSelectionAction('explain', sel, pageTitle, pageUrl),
      },
      {
        label: '📝 Tóm tắt ý chính',
        click: () => dispatchSelectionAction('summarize', sel, pageTitle, pageUrl),
      },
      { type: 'separator' },
      {
        label: '📌 Lưu vào Ghi chú',
        click: () => dispatchSelectionAction('save-note', sel, pageTitle, pageUrl),
      },
      { type: 'separator' },
      { label: 'Sao chép', role: 'copy' },
    ];
    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: mainWindow || undefined });
  });
}

async function captureSelectionAndSend(action = 'ask') {
  const readSelectionScript = `(() => {
    try {
      const s = window.getSelection ? String(window.getSelection().toString() || '').trim() : '';
      return { text: s, title: document.title || '', url: location.href || '' };
    } catch {
      return { text: '', title: '', url: '' };
    }
  })();`;

  const candidates = [];
  if (activeMode === 'portal') {
    const primary = portalViews.get(activePortalId);
    if (primary && primary.view && !primary.view.webContents.isDestroyed()) {
      candidates.push(primary.view.webContents);
    }
    if (splitState.active && splitState.type === 'portal' && secondaryEntry && !secondaryEntry.view.webContents.isDestroyed()) {
      candidates.push(secondaryEntry.view.webContents);
    }
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    candidates.push(mainWindow.webContents);
  }

  for (const wc of candidates) {
    try {
      const res = await wc.executeJavaScript(readSelectionScript, true);
      if (res && res.text) {
        const title = res.title || wc.getTitle() || '';
        const url = res.url || wc.getURL() || '';
        dispatchSelectionAction(action, res.text, title, url);
        return { ok: true, hasSelection: true };
      }
    } catch {
      // Ignore transient executeJavaScript failures
    }
  }

  sendToShell('copilot:selection-action', {
    action: action || 'ask',
    text: '',
    courseId: 'GENERAL',
    pageTitle: '',
    pageUrl: '',
  });
  return { ok: true, hasSelection: false };
}

function layoutActiveView(sidebarWidthOverride = null) {
  const entry = portalViews.get(activePortalId);
  const content = getContentBounds(sidebarWidthOverride);
  const showPrimary = activeMode === 'portal' && !isModalOpen && !isTransitioning;

  if (entry) {
    if (!showPrimary) {
      entry.view.setVisible(false);
    } else if (copilotState.open) {
      const leftW = Math.max(300, Math.round(content.width * copilotState.ratio) - 3);
      entry.view.setBounds({
        x: content.x,
        y: content.y,
        width: leftW,
        height: content.height,
      });
      entry.view.setVisible(true);
    } else if (splitState.active) {
      const leftW = Math.max(260, Math.round(content.width * splitState.ratio) - 3);
      entry.view.setBounds({
        x: content.x,
        y: content.y,
        width: leftW,
        height: content.height,
      });
      entry.view.setVisible(true);
    } else {
      entry.view.setBounds(content);
      entry.view.setVisible(true);
    }
  }

  if (secondaryEntry && !secondaryEntry.view.webContents.isDestroyed()) {
    if (showPrimary && splitState.active && !copilotState.open && splitState.type === 'portal') {
      const leftW = Math.max(260, Math.round(content.width * splitState.ratio));
      const rightX = content.x + leftW + 3;
      const rightW = Math.max(220, content.width - leftW - 3);
      secondaryEntry.view.setBounds({
        x: rightX,
        y: content.y + SPLIT_HEADER_HEIGHT,
        width: rightW,
        height: Math.max(0, content.height - SPLIT_HEADER_HEIGHT),
      });
      secondaryEntry.view.setVisible(true);
    } else {
      secondaryEntry.view.setVisible(false);
    }
  }

  layoutMusicView();
}

/**
 * Smoothly animates WebContentsView bounds with quintic ease-out (matching CSS 320ms drawer).
 */
function animateSidebarBounds() {
  const target = getTargetSidebarWidth();
  if (sidebarAnimTimer) {
    clearInterval(sidebarAnimTimer);
    sidebarAnimTimer = null;
  }

  const start = animatedSidebarWidth;
  if (Math.abs(target - start) < 1 || activeMode !== 'portal' || isModalOpen || isTransitioning) {
    animatedSidebarWidth = target;
    layoutActiveView(target);
    return;
  }

  const startTime = performance.now();
  sidebarAnimTimer = setInterval(() => {
    const elapsed = performance.now() - startTime;
    const t = Math.min(1, elapsed / SIDEBAR_ANIM_MS);
    // Quintic ease-out closely matching cubic-bezier(0.16, 1, 0.3, 1)
    const eased = 1 - Math.pow(1 - t, 4);
    animatedSidebarWidth = start + (target - start) * eased;
    layoutActiveView(animatedSidebarWidth);

    if (t >= 1) {
      clearInterval(sidebarAnimTimer);
      sidebarAnimTimer = null;
      animatedSidebarWidth = target;
      layoutActiveView(target);
    }
  }, 16);
}

function emitPortalState(portalId) {
  if (activeMode !== 'portal' || portalId !== activePortalId) return;
  const entry = portalViews.get(portalId);
  if (!entry) return;
  const wc = entry.view.webContents;
  if (wc.isDestroyed()) return;

  sendToShell('portal:state', {
    activePortalId: portalId,
    title: wc.getTitle() || getPortalById(portalId).name,
    url: wc.getURL() || getPortalById(portalId).url,
    canGoBack: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(),
    canGoForward: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward(),
    isLoading: wc.isLoading(),
  });
}

async function applyThemeToEntry(entry) {
  const wc = entry.view.webContents;
  if (wc.isDestroyed()) return;

  if (Array.isArray(entry.cssKeys) && entry.cssKeys.length > 0) {
    const keysToRemove = entry.cssKeys.splice(0, entry.cssKeys.length);
    for (const key of keysToRemove) {
      try {
        await wc.removeInsertedCSS(key);
      } catch {
        // Ignore if page navigated away
      }
    }
  }

  const css = getThemeCss(currentSettings.theme, wc.getURL());
  if (css) {
    try {
      const insertedKey = await wc.insertCSS(css);
      if (insertedKey) entry.cssKeys.push(insertedKey);
    } catch {
      // Page might still be initializing
    }
  }

  try {
    await wc.executeJavaScript(
      buildDarkModeGuardScript(currentSettings.theme === 'dark'),
      true
    );
  } catch {
    // Ignore if page is not ready for JS injection yet
  }

  try {
    await wc.executeJavaScript(
      buildWebInteractionsScript(currentSettings.theme !== 'original'),
      true
    );
  } catch {
    // Ignore if page is not ready for JS injection yet
  }
}

async function applyThemeToAllViews() {
  for (const entry of portalViews.values()) {
    await applyThemeToEntry(entry);
  }
  if (secondaryEntry && !secondaryEntry.view.webContents.isDestroyed()) {
    await applyThemeToEntry(secondaryEntry);
  }
}

function applyZoomToAllViews() {
  for (const entry of portalViews.values()) {
    if (!entry.view.webContents.isDestroyed()) {
      entry.view.webContents.setZoomFactor(currentSettings.zoomFactor);
    }
  }
  if (secondaryEntry && !secondaryEntry.view.webContents.isDestroyed()) {
    secondaryEntry.view.webContents.setZoomFactor(currentSettings.zoomFactor);
  }
}

async function maybeHandleSso(portalId, entry, isRetry = false) {
  if (!currentSettings.autoLogin) return;
  const creds = credentialVault.loadCredentials();
  if (!creds) return;

  const wc = entry.view.webContents;
  if (wc.isDestroyed()) return;
  const url = wc.getURL();
  const now = Date.now();

  if (isLmsLoginUrl(url)) {
    if (now - entry.lastLmsRedirectAt < 5000) return;
    entry.lastLmsRedirectAt = now;
    try {
      await wc.executeJavaScript(buildLmsSsoRedirectScript(), true);
    } catch {
      // Ignore
    }
    return;
  }

  if (isSsoUrl(url)) {
    if (!isRetry && now - entry.lastSsoSubmitAt < SSO_COOLDOWN_MS) return;
    try {
      const result = await wc.executeJavaScript(
        buildSsoAutofillScript(creds.username, creds.password),
        true
      );
      if (result && result.status === 'submitted') {
        entry.lastSsoSubmitAt = now;
        sendToShell('app:toast', {
          message: `Đang tự động đăng nhập SSO (${creds.username})...`,
          type: 'info',
        });
      } else if (result && result.status === 'no_form' && !isRetry) {
        setTimeout(() => maybeHandleSso(portalId, entry, true), 450);
      } else if (result && result.status === 'error_present') {
        entry.lastSsoSubmitAt = now;
        sendToShell('app:toast', {
          message: 'Đăng nhập SSO không thành công. Hãy kiểm tra lại mật khẩu trong Cài đặt.',
          type: 'warning',
        });
      } else if (result && result.status === 'manual_required') {
        entry.lastSsoSubmitAt = now;
        sendToShell('app:toast', {
          message: 'Trang SSO yêu cầu xác minh thủ công (CAPTCHA/2FA). Vui lòng nhập trực tiếp.',
          type: 'warning',
        });
      }
    } catch {
      // Ignore transient navigation errors
    }
    return;
  }

  if (url.includes('mybk.hcmut.edu.vn/my/')) {
    if (now - entry.lastMyBkLoginAt < 6000) return;
    try {
      const res = await wc.executeJavaScript(buildMyBkLoginClickScript(), true);
      if (res && res.status === 'clicked_login') {
        entry.lastMyBkLoginAt = now;
      }
    } catch {
      // Ignore
    }
  }

  entry.lastSsoSubmitAt = 0;
}

function toggleSidebarHidden() {
  currentSettings = settingsStore.save({ sidebarHidden: !currentSettings.sidebarHidden });
  animateSidebarBounds();
  sendToShell('settings:sidebar-changed', {
    sidebarHidden: currentSettings.sidebarHidden,
    sidebarCollapsed: currentSettings.sidebarCollapsed,
  });
}

function buildPlannerFullState() {
  if (!academicStore) return null;
  const state = academicStore.getState();
  return {
    state,
    progress: academicStore.computeProgressSummary(),
    learningAnalysis: analyzeLearningStyle(state),
    personalizedPlan: buildPersonalizedRoadmap(state),
    curriculum: {
      meta: CURRICULUM_META,
      semesters: CURRICULUM_SEMESTERS,
      tracks: CAREER_TRACKS,
      electiveRules: ELECTIVE_RULES,
      courses: CURRICULUM_COURSES,
    },
    telegram: telegramVault ? telegramVault.getStatus() : { configured: false },
    aiKey: aiKeyVault ? aiKeyVault.getStatus() : { hasApiKey: false },
  };
}

function broadcastPlannerUpdated() {
  const payload = buildPlannerFullState();
  if (payload) sendToShell('planner:updated', payload);
}

async function syncPortalView(portalId, entry, isPassive = false) {
  if (!academicStore || !entry || !entry.view || entry.view.webContents.isDestroyed()) {
    return { ok: false, skipped: true };
  }
  const wc = entry.view.webContents;
  const url = wc.getURL() || '';
  if (!url || isSsoUrl(url) || isLmsLoginUrl(url)) {
    return { ok: false, skipped: true, reason: 'Chưa đăng nhập cổng.' };
  }

  let script = null;
  let normalizer = null;
  let source = null;
  const activeSelectors = selectorConfigManager ? selectorConfigManager.getConfig().selectors : null;
  if (portalId === 'stinfo') {
    script = buildStInfoExtractScript();
    normalizer = normalizeStInfoPayload;
    source = 'stinfo';
  } else if (portalId === 'lms') {
    script = buildLmsExtractScript(activeSelectors);
    normalizer = normalizeLmsPayload;
    source = 'lms';
  } else if (portalId === 'dkmh') {
    script = buildDkmhExtractScript(activeSelectors);
    normalizer = normalizeDkmhPayload;
    source = 'dkmh';
  } else {
    return { ok: false, skipped: true };
  }

  if (!isPassive) {
    sendToShell('planner:sync-status', { portalId, state: 'syncing' });
  }
  try {
    const raw = await wc.executeJavaScript(script, true);
    if (!raw || typeof raw !== 'object') {
      if (!isPassive) sendToShell('planner:sync-status', { portalId, state: 'done', count: 0 });
      return { ok: true, count: 0 };
    }
    const normalized = normalizer(raw);
    academicStore.mergeSyncedData(source, normalized);
    broadcastPlannerUpdated();
    if (!isPassive) {
      sendToShell('planner:sync-status', { portalId, state: 'done', syncedAt: new Date().toISOString() });
    }
    return { ok: true, source, normalized };
  } catch (err) {
    if (!isPassive) {
      sendToShell('planner:sync-status', { portalId, state: 'error', error: err.message });
    }
    return { ok: false, error: err.message };
  }
}

function setAppMode(mode) {
  activeMode = mode === 'exam' ? 'exam' : (mode === 'planner' ? 'planner' : 'portal');
  if (portalRevealTimer) {
    clearTimeout(portalRevealTimer);
    portalRevealTimer = null;
    isTransitioning = false;
  }

  if (activeMode !== 'portal') {
    for (const entry of portalViews.values()) {
      entry.view.setVisible(false);
    }
    if (secondaryEntry && !secondaryEntry.view.webContents.isDestroyed()) {
      secondaryEntry.view.setVisible(false);
    }
  } else {
    animatedSidebarWidth = getTargetSidebarWidth();
    layoutActiveView(animatedSidebarWidth);
    emitPortalState(activePortalId);
  }

  sendToShell('app:mode-changed', { mode: activeMode });
  return { mode: activeMode };
}

function handleKeyboardShortcut(event, input) {
  if (input.type !== 'keyDown') return;
  if (isKeyRecording) return;

  const kb = (currentSettings && currentSettings.keybindings) || DEFAULT_KEYBINDINGS;
  const accel = inputToAccelerator(input);

  // Command Palette works anytime unless key recording is active
  if (accel && kb.commandPalette && accel === kb.commandPalette) {
    event.preventDefault();
    sendToShell('ui:toggle-command-palette');
    return;
  }

  // Allow Calculator (Alt+C) & Flashcards (Alt+S) to toggle closed even while their overlay sets isModalOpen = true
  if (accel && ((kb.toggleCalculator && accel === kb.toggleCalculator) || (kb.openFlashcards && accel === kb.openFlashcards))) {
    event.preventDefault();
    const actionId = accel === kb.openFlashcards ? 'openFlashcards' : 'toggleCalculator';
    sendToShell('shortcut:triggered', { actionId });
    return;
  }

  // Do not hijack shortcuts while Settings modal or Command Palette is open
  if (isModalOpen) return;

  if (accel) {
    if (accel === (kb.portalLms || 'Ctrl+1')) { event.preventDefault(); switchPortal('lms'); return; }
    if (accel === (kb.portalStinfo || 'Ctrl+2')) { event.preventDefault(); switchPortal('stinfo'); return; }
    if (accel === (kb.portalDkmh || 'Ctrl+3')) { event.preventDefault(); switchPortal('dkmh'); return; }
    if (accel === (kb.portalMybk || 'Ctrl+4')) { event.preventDefault(); switchPortal('mybk'); return; }
    if (accel === (kb.portalBkpay || 'Ctrl+5')) { event.preventDefault(); switchPortal('bkpay'); return; }
    if (accel === (kb.modeExam || 'Ctrl+6')) { event.preventDefault(); setAppMode('exam'); return; }
    if (accel === (kb.modePlanner || 'Ctrl+7')) { event.preventDefault(); setAppMode('planner'); return; }
    if (accel === (kb.toggleSplit || 'Ctrl+\\')) {
      event.preventDefault();
      sendToShell('ui:toggle-split');
      return;
    }
    if (accel === (kb.toggleSidebar || 'Ctrl+B')) {
      event.preventDefault();
      toggleSidebarHidden();
      return;
    }
    if (accel === (kb.reloadPortal || 'Ctrl+R') && activeMode === 'portal') {
      event.preventDefault();
      const entry = portalViews.get(activePortalId);
      if (entry && !entry.view.webContents.isDestroyed()) entry.view.webContents.reload();
      return;
    }
    if (accel === (kb.cycleTheme || 'Ctrl+Shift+T')) {
      event.preventDefault();
      const order = ['dark', 'light', 'original'];
      const next = order[(order.indexOf(currentSettings.theme) + 1) % order.length];
      currentSettings = settingsStore.save({ theme: next });
      applyThemeToAllViews().catch(() => {});
      sendToShell('settings:theme-changed', { theme: next });
      return;
    }
    for (const actionId of ['toggleCopilot', 'askSelection', 'togglePomodoro', 'toggleCalculator', 'openFlashcards']) {
      if (kb[actionId] && accel === kb[actionId]) {
        event.preventDefault();
        if (actionId === 'askSelection') {
          captureSelectionAndSend('ask').catch(() => {});
        } else {
          sendToShell('shortcut:triggered', { actionId });
        }
        return;
      }
    }
    for (const actionId of ['examNextQuestion', 'examPrevQuestion', 'examFlagQuestion']) {
      if (activeMode === 'exam' && kb[actionId] && accel === kb[actionId]) {
        event.preventDefault();
        sendToShell('shortcut:triggered', { actionId });
        return;
      }
    }
  }

  const ctrl = input.control || input.meta;
  if (ctrl && !input.alt && !input.shift) {
    if (input.key === '=' || input.key === '+') {
      event.preventDefault();
      updateZoom(0.1);
      return;
    }
    if (input.key === '-') {
      event.preventDefault();
      updateZoom(-0.1);
      return;
    }
    if (input.key === '0') {
      event.preventDefault();
      updateZoom(0);
      return;
    }
  }

  if (input.alt && !ctrl && activeMode === 'portal') {
    const entry = portalViews.get(activePortalId);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    const wc = entry.view.webContents;
    const nav = wc.navigationHistory;
    if (input.key === 'ArrowLeft') {
      event.preventDefault();
      if (nav ? nav.canGoBack() : wc.canGoBack()) {
        if (nav) nav.goBack(); else wc.goBack();
      }
    } else if (input.key === 'ArrowRight') {
      event.preventDefault();
      if (nav ? nav.canGoForward() : wc.canGoForward()) {
        if (nav) nav.goForward(); else wc.goForward();
      }
    }
  }
}

function getOrCreatePortalView(portalId) {
  const existing = portalViews.get(portalId);
  if (existing && existing.view && !existing.view.webContents.isDestroyed()) {
    return existing;
  }
  if (existing) {
    portalViews.delete(portalId);
  }

  const portal = getPortalById(portalId);
  const view = new WebContentsView({
    webPreferences: {
      partition: SESSION_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  const entry = {
    view,
    cssKeys: [],
    lastSsoSubmitAt: 0,
    lastLmsRedirectAt: 0,
    lastMyBkLoginAt: 0,
  };
  portalViews.set(portalId, entry);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.contentView.addChildView(view);
  }
  view.setVisible(false);

  const wc = view.webContents;
  wc.setZoomFactor(currentSettings.zoomFactor);

  wc.on('before-input-event', handleKeyboardShortcut);
  attachHighlightContextMenu(wc);

  wc.setWindowOpenHandler(({ url }) => {
    if (isHcmutUrl(url)) {
      const targetPortal = matchPortalIdForUrl(url);
      if (targetPortal && targetPortal !== portalId) {
        switchPortal(targetPortal, url);
      } else {
        wc.loadURL(url).catch(() => {});
      }
      return { action: 'deny' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  wc.on('did-start-loading', () => emitPortalState(portalId));
  wc.on('did-stop-loading', () => emitPortalState(portalId));
  wc.on('page-title-updated', () => emitPortalState(portalId));
  wc.on('did-navigate', () => emitPortalState(portalId));
  wc.on('did-navigate-in-page', () => emitPortalState(portalId));

  let passiveSyncTimer = null;

  wc.on('dom-ready', async () => {
    try {
      await applyThemeToEntry(entry);
      emitPortalState(portalId);
    } catch {
      // Ignore transient load errors
    }
  });

  wc.on('did-finish-load', async () => {
    try {
      await applyThemeToEntry(entry);
      await maybeHandleSso(portalId, entry);
      emitPortalState(portalId);
      if (portalId === 'stinfo' || portalId === 'lms' || portalId === 'dkmh') {
        if (passiveSyncTimer) clearTimeout(passiveSyncTimer);
        passiveSyncTimer = setTimeout(() => {
          passiveSyncTimer = null;
          syncPortalView(portalId, entry, true).catch(() => {});
        }, 1600);
      }
    } catch {
      // Ignore transient load errors
    }
  });

  wc.loadURL(portal.url).catch(() => {});
  return entry;
}

function switchPortal(portalId, overrideUrl = null) {
  const portal = getPortalById(portalId);
  const wasNewView = !portalViews.has(portal.id);
  activeMode = 'portal';
  activePortalId = portal.id;
  currentSettings = settingsStore.save({ lastTab: portal.id });

  if (portalRevealTimer) {
    clearTimeout(portalRevealTimer);
    portalRevealTimer = null;
  }

  isTransitioning = true;
  for (const entry of portalViews.values()) {
    if (entry.view && !entry.view.webContents.isDestroyed()) {
      entry.view.setVisible(false);
    }
  }
  if (secondaryEntry && secondaryEntry.view && !secondaryEntry.view.webContents.isDestroyed()) {
    secondaryEntry.view.setVisible(false);
  }

  sendToShell('app:mode-changed', { mode: 'portal' });
  sendToShell('portal:transition', {
    id: portal.id,
    name: portal.name,
    description: portal.description,
  });

  const entry = getOrCreatePortalView(portal.id);
  if (overrideUrl) {
    entry.view.webContents.loadURL(overrideUrl).catch(() => {});
  }

  const delayMs = wasNewView ? 380 : 220;
  portalRevealTimer = setTimeout(() => {
    portalRevealTimer = null;
    isTransitioning = false;
    animatedSidebarWidth = getTargetSidebarWidth();
    layoutActiveView(animatedSidebarWidth);
    emitPortalState(portal.id);
  }, delayMs);

  emitPortalState(portal.id);
}

function updateZoom(delta) {
  const nextZoom = delta === 0
    ? 1.0
    : Math.round((currentSettings.zoomFactor + delta) * 10) / 10;
  currentSettings = settingsStore.save({ zoomFactor: nextZoom });
  applyZoomToAllViews();
  sendToShell('settings:zoom-changed', { zoomFactor: currentSettings.zoomFactor });
  return currentSettings;
}

function broadcastDownloads() {
  sendToShell('downloads:updated', downloadsHistory.slice(0, 30));
}

function configureSessionDownloads() {
  const ses = session.fromPartition(SESSION_PARTITION);
  ses.on('will-download', (_event, item) => {
    const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const filename = item.getFilename();
    const record = {
      id,
      filename,
      savePath: '',
      receivedBytes: 0,
      totalBytes: item.getTotalBytes() || 0,
      state: 'progressing',
      startedAt: new Date().toISOString(),
    };
    downloadsHistory.unshift(record);
    if (downloadsHistory.length > 30) {
      downloadsHistory = downloadsHistory.slice(0, 30);
    }
    broadcastDownloads();

    sendToShell('app:toast', {
      message: `Đang tải xuống: ${filename}`,
      type: 'info',
    });

    item.on('updated', (_e, state) => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes() || record.totalBytes;
      record.savePath = item.getSavePath() || record.savePath;
      record.state = state;
      broadcastDownloads();
    });

    item.once('done', (_e, state) => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes() || record.totalBytes;
      record.savePath = item.getSavePath() || record.savePath;
      record.state = state;
      broadcastDownloads();
      if (state === 'completed') {
        sendToShell('app:toast', {
          message: `Đã tải xong: ${filename}`,
          type: 'success',
        });
      }
    });
  });
}

function createSystemTray() {
  if (tray) return;
  try {
    const iconPath = path.join(__dirname, '../../build/icon.png');
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
    tray = new Tray(icon);
    tray.setToolTip('MyBK Desktop');

    const showMain = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    };

    const menu = Menu.buildFromTemplate([
      { label: 'Mở MyBK Desktop', click: showMain },
      {
        label: 'Phòng Thi Thử AI',
        click: () => {
          showMain();
          activeMode = 'exam';
          layoutActiveView();
          sendToShell('app:mode-changed', { mode: 'exam' });
        },
      },
      {
        label: 'Bật / Tắt nhạc nền',
        click: () => sendToShell('tray:toggle-music', {}),
      },
      { type: 'separator' },
      {
        label: 'Thoát hẳn',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('click', showMain);
    tray.on('double-click', showMain);
  } catch {
    // Graceful fallback if tray unavailable
  }
}

function createMainWindow() {
  const bounds = currentSettings.windowBounds;
  animatedSidebarWidth = getTargetSidebarWidth();

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    minWidth: 920,
    minHeight: 640,
    frame: false,
    backgroundColor: currentSettings.theme === 'light' ? '#d5dce5' : '#131418',
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.webContents.on('before-input-event', handleKeyboardShortcut);
  attachHighlightContextMenu(mainWindow.webContents);

  let resizeSaveTimer = null;

  mainWindow.on('close', (event) => {
    if (!isQuitting && currentSettings && currentSettings.minimizeToTray && tray) {
      event.preventDefault();
      mainWindow.hide();
    } else {
      isQuitting = true;
      if (resizeSaveTimer) {
        clearTimeout(resizeSaveTimer);
        resizeSaveTimer = null;
      }
    }
  });

  mainWindow.on('resize', () => {
    animatedSidebarWidth = getTargetSidebarWidth();
    layoutActiveView(animatedSidebarWidth);
    if (!mainWindow.isMaximized()) {
      if (resizeSaveTimer) clearTimeout(resizeSaveTimer);
      resizeSaveTimer = setTimeout(() => {
        resizeSaveTimer = null;
        if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return;
        const [width, height] = mainWindow.getSize();
        currentSettings = settingsStore.save({ windowBounds: { width, height } });
      }, 300);
    }
  });

  mainWindow.on('maximize', () => {
    animatedSidebarWidth = getTargetSidebarWidth();
    layoutActiveView(animatedSidebarWidth);
    sendToShell('window:state', { isMaximized: true });
  });
  mainWindow.on('unmaximize', () => {
    animatedSidebarWidth = getTargetSidebarWidth();
    layoutActiveView(animatedSidebarWidth);
    sendToShell('window:state', { isMaximized: false });
  });

  mainWindow.webContents.once('did-finish-load', () => {
    switchPortal(currentSettings.lastTab || 'lms');
  });
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-initial-state', () => ({
    portals: PORTALS,
    activePortalId,
    activeMode,
    settings: currentSettings,
    keybindingDefinitions: KEYBINDING_DEFINITIONS,
    credentials: credentialVault.getStatus(),
    aiKey: aiKeyVault.getStatus(),
  }));

  ipcMain.handle('app:set-mode', (_event, mode) => setAppMode(mode));

  ipcMain.handle('portal:switch', (_event, portalId) => {
    switchPortal(portalId);
    return { activePortalId };
  });

  ipcMain.handle('nav:action', (_event, action) => {
    if (activeMode !== 'portal') return;
    const entry = portalViews.get(activePortalId);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    const wc = entry.view.webContents;
    const nav = wc.navigationHistory;
    if (action === 'back' && (nav ? nav.canGoBack() : wc.canGoBack())) {
      if (nav) nav.goBack(); else wc.goBack();
    } else if (action === 'forward' && (nav ? nav.canGoForward() : wc.canGoForward())) {
      if (nav) nav.goForward(); else wc.goForward();
    } else if (action === 'reload') wc.reload();
    else if (action === 'home') wc.loadURL(getPortalById(activePortalId).url).catch(() => {});
  });

  ipcMain.handle('nav:open-external', () => {
    if (activeMode !== 'portal') return;
    const entry = portalViews.get(activePortalId);
    const url = entry && !entry.view.webContents.isDestroyed()
      ? entry.view.webContents.getURL()
      : getPortalById(activePortalId).url;
    if (url) shell.openExternal(url);
  });

  ipcMain.handle('settings:set-theme', async (_event, theme) => {
    currentSettings = settingsStore.save({ theme });
    await applyThemeToAllViews();
    return currentSettings;
  });

  ipcMain.handle('settings:set-dark-preset', async (_event, darkPreset) => {
    currentSettings = settingsStore.save({ darkPreset });
    await applyThemeToAllViews();
    return currentSettings;
  });

  ipcMain.handle('settings:pick-wallpaper', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Chọn ảnh nền (hỗ trợ đến 4K+)',
      properties: ['openFile'],
      filters: [
        { name: 'Hình ảnh', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'jfif', 'gif', 'bmp', 'tif', 'tiff'] },
      ],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return { canceled: true };
    }
    const srcPath = res.filePaths[0];
    const fs = require('fs');
    const ext = path.extname(srcPath).toLowerCase() || '.png';
    const destPath = path.join(app.getPath('userData'), `custom-wallpaper${ext}`);
    fs.copyFileSync(srcPath, destPath);
    const fileUrl = `file:///${destPath.replace(/\\/g, '/')}?t=${Date.now()}`;
    return { canceled: false, url: fileUrl, name: path.basename(srcPath) };
  });

  ipcMain.handle('settings:set-wallpaper', (_event, wallpaper) => {
    currentSettings = settingsStore.save({ wallpaper });
    return currentSettings;
  });

  ipcMain.handle('music:set-config', (_event, musicInput) => {
    const nextMusic = { ...(currentSettings.music || {}), ...(musicInput || {}) };
    const spotifyMode = nextMusic.spotifyMode === 'web' ? 'web' : 'embed';
    if (nextMusic.mode === 'custom' && nextMusic.customUrl) {
      const parsed = parseMusicUrl(nextMusic.customUrl, { spotifyMode });
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }
      currentSettings = settingsStore.save({
        music: {
          mode: 'custom',
          customUrl: nextMusic.customUrl,
          volume: nextMusic.volume,
          spotifyMode,
        },
      });
      ensureMusicView(parsed.url, currentSettings.music.volume, parsed.compactHeight);
      return { ok: true, settings: currentSettings, provider: parsed.label };
    }

    // Switch back to built-in ambient Lo-Fi mode
    destroyMusicView();
    currentSettings = settingsStore.save({
      music: {
        mode: 'ambient',
        customUrl: nextMusic.customUrl || '',
        volume: nextMusic.volume,
        spotifyMode,
      },
    });
    return { ok: true, settings: currentSettings, provider: 'Lo-Fi Piano' };
  });

  ipcMain.handle('music:set-volume', async (_event, volume) => {
    currentSettings = settingsStore.save({ music: { volume } });
    await applyMusicVolume(currentSettings.music.volume);
    return currentSettings;
  });

  ipcMain.handle('music:set-drawer', (_event, open) => {
    isMusicDrawerOpen = Boolean(open);
    if (isMusicDrawerOpen && currentSettings.music && currentSettings.music.mode === 'custom' && currentSettings.music.customUrl) {
      const parsed = parseMusicUrl(currentSettings.music.customUrl, {
        spotifyMode: currentSettings.music.spotifyMode,
      });
      if (parsed.ok) {
        ensureMusicView(parsed.url, currentSettings.music.volume, parsed.compactHeight);
      }
    }
    layoutMusicView();
    return { open: isMusicDrawerOpen };
  });

  ipcMain.handle('music:set-muted', (_event, muted) => {
    if (musicView && !musicView.webContents.isDestroyed()) {
      musicView.webContents.setAudioMuted(Boolean(muted));
    }
    return { muted: Boolean(muted) };
  });

  ipcMain.handle('music:control', async (_event, { action, value }) => {
    if (!musicView || musicView.webContents.isDestroyed()) {
      return { ok: false };
    }
    try {
      const ok = await musicView.webContents.executeJavaScript(
        buildMusicControlScript(action, value),
        true
      );
      return { ok: Boolean(ok) };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('settings:set-sidebar-collapsed', (_event, collapsed) => {
    currentSettings = settingsStore.save({ sidebarCollapsed: Boolean(collapsed) });
    animateSidebarBounds();
    return currentSettings;
  });

  ipcMain.handle('settings:set-sidebar-hidden', (_event, hidden) => {
    isSidebarPeeking = false;
    currentSettings = settingsStore.save({ sidebarHidden: Boolean(hidden) });
    animateSidebarBounds();
    return currentSettings;
  });

  ipcMain.handle('settings:set-sidebar-peek', (_event, peeking) => {
    if (!currentSettings.sidebarHidden) return { peeking: false };
    isSidebarPeeking = Boolean(peeking);
    animateSidebarBounds();
    return { peeking: isSidebarPeeking };
  });

  ipcMain.handle('settings:set-mybk-expanded', (_event, expanded) => {
    currentSettings = settingsStore.save({ mybkExpanded: Boolean(expanded) });
    return currentSettings;
  });

  ipcMain.handle('settings:set-auto-login', (_event, enabled) => {
    currentSettings = settingsStore.save({ autoLogin: Boolean(enabled) });
    return currentSettings;
  });

  ipcMain.handle('settings:adjust-zoom', (_event, delta) => updateZoom(delta));

  ipcMain.handle('credentials:save', async (_event, { username, password }) => {
    try {
      credentialVault.saveCredentials(username, password);
      for (const entry of portalViews.values()) {
        entry.lastSsoSubmitAt = 0;
        entry.lastLmsRedirectAt = 0;
        entry.lastMyBkLoginAt = 0;
      }
      const activeEntry = portalViews.get(activePortalId);
      if (activeEntry && activeMode === 'portal') {
        setTimeout(() => maybeHandleSso(activePortalId, activeEntry), 200);
      }
      return { ok: true, status: credentialVault.getStatus() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('credentials:clear', () => {
    credentialVault.clearCredentials();
    return { ok: true, status: credentialVault.getStatus() };
  });

  ipcMain.handle('session:clear', async () => {
    const ses = session.fromPartition(SESSION_PARTITION);
    await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'sessionstorage'] });
    const now = Date.now();
    for (const [id, entry] of portalViews.entries()) {
      if (!entry.view.webContents.isDestroyed()) {
        entry.lastSsoSubmitAt = now;
        entry.lastLmsRedirectAt = now;
        entry.lastMyBkLoginAt = now;
        entry.view.webContents.loadURL(getPortalById(id).url);
      }
    }
    return { ok: true };
  });

  // --- Exam Studio IPC Handlers ---
  ipcMain.handle('exam:get-state', () => ({
    ...examsStore.getState(),
    aiKey: aiKeyVault.getStatus(),
  }));

  ipcMain.handle('exam:save-api-key', (_event, apiKey) => {
    try {
      const status = aiKeyVault.saveApiKey(apiKey);
      return { ok: true, aiKey: status };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('exam:clear-api-key', () => ({
    ok: true,
    aiKey: aiKeyVault.clearApiKey(),
  }));

  ipcMain.handle('exam:open-aistudio', () => {
    shell.openExternal('https://aistudio.google.com/apikey');
  });

  ipcMain.handle('exam:add-subject', (_event, payload) => {
    try {
      const name = typeof payload === 'string' ? payload : payload && payload.name;
      const semester = typeof payload === 'object' && payload ? payload.semester : 'ELECTIVE';
      const { subject, db } = examsStore.addSubject(name, semester);
      return { ok: true, subject, db };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('exam:delete-subject', (_event, subjectId) => {
    try {
      const db = examsStore.deleteSubject(subjectId);
      return { ok: true, db };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('exam:pick-files', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Chọn file đề thi (PDF, Word, Ảnh chụp, Text...)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Tất cả định dạng đề thi',
          extensions: ['pdf', 'docx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'txt', 'md', 'html', 'csv', 'json', 'tex'],
        },
        { name: 'PDF & Word', extensions: ['pdf', 'docx'] },
        { name: 'Hình ảnh đề thi', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
        { name: 'Mọi tệp tin', extensions: ['*'] },
      ],
    });
    if (res.canceled) return { canceled: true, files: [] };
    return {
      canceled: false,
      files: res.filePaths.map((p) => ({ path: p, name: path.basename(p) })),
    };
  });

  ipcMain.handle('exam:import', async (_event, payload = {}) => {
    try {
      const { subjectId, title, filePaths, pastedText } = payload || {};
      const apiKey = aiKeyVault.loadApiKey();
      const currentDb = examsStore.getState();
      const extracted = await extractExamWithAi({
        apiKey,
        filePaths: Array.isArray(filePaths) ? filePaths : [],
        pastedText: pastedText || '',
        customTitle: title || '',
        subjects: currentDb.subjects,
      });

      const isAuto = !subjectId || subjectId === 'AUTO';
      const fallbackSubjectId = (currentDb.subjects && currentDb.subjects[0] && currentDb.subjects[0].id) || 'general';
      const resolvedSubjectId = isAuto
        ? (extracted.detectedSubjectId || fallbackSubjectId)
        : subjectId;

      const { exam, db } = examsStore.addExam({
        subjectId: resolvedSubjectId,
        ...extracted,
      });
      const assignedSubject = db.subjects.find((s) => s.id === exam.subjectId) || null;
      return {
        ok: true,
        exam,
        assignedSubject,
        autoDetected: isAuto && Boolean(extracted.detectedSubjectId),
        db,
      };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể phân tích đề thi.' };
    }
  });

  ipcMain.handle('exam:move', (_event, payload = {}) => {
    try {
      const { examId, subjectId } = payload || {};
      const db = examsStore.moveExam(examId, subjectId);
      return { ok: true, db };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('exam:delete', (_event, examId) => {
    try {
      const db = examsStore.deleteExam(examId);
      return { ok: true, db };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('exam:submit', async (_event, payload = {}) => {
    try {
      const { examId, userAnswers, elapsedSeconds } = payload || {};
      const db = examsStore.getState();
      const exam = db.exams.find((e) => e.id === examId);
      if (!exam) throw new Error('Không tìm thấy đề thi.');

      const apiKey = aiKeyVault.loadApiKey();
      const graded = await solveAndGradeExamWithAi({
        apiKey,
        exam,
        userAnswers: userAnswers || {},
      });

      const saved = examsStore.saveAttempt(examId, {
        ...graded,
        elapsedSeconds: Number(elapsedSeconds) || 0,
      });
      return { ok: true, attempt: saved.attempt, exam: saved.exam, db: saved.db };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể chấm & giải bài thi.' };
    }
  });

  ipcMain.handle('exam:get-mistakes', (_event, subjectId) => ({
    ok: true,
    mistakes: examsStore.getMistakes(subjectId || null),
  }));

  ipcMain.handle('exam:create-mistake-exam', (_event, subjectId) => {
    try {
      const result = examsStore.buildMistakeExam(subjectId);
      return { ok: true, exam: result.exam, db: result.db };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('exam:export-pdf', async (_event, payload = {}) => {
    let printWin = null;
    try {
      const { title, html } = payload || {};
      const safeName = String(title || 'Loi-giai-AI')
        .replace(/[<>:"/\\|?*]+/g, '')
        .trim()
        .slice(0, 60) || 'Loi-giai-AI';
      const saveRes = await dialog.showSaveDialog(mainWindow, {
        title: 'Xuất bài giải ra PDF',
        defaultPath: `${safeName}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) {
        return { canceled: true };
      }

      printWin = new BrowserWindow({
        show: false,
        width: 900,
        height: 1200,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      const docHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${safeName}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <style>
    body { font-family: "Segoe UI", system-ui, sans-serif; color: #111827; padding: 28px 34px; line-height: 1.6; font-size: 13.5px; }
    h1, h2, h3, h4 { color: #0f172a; margin-top: 14px; }
    .solution-card { border: 1px solid #d1d5db; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; page-break-inside: avoid; }
    .solution-header { display: flex; justify-content: space-between; font-weight: 700; margin-bottom: 8px; }
    .vscode-block { background: #1e1e1e; color: #d4d4d4; border-radius: 8px; padding: 10px 12px; font-family: Consolas, monospace; font-size: 12px; margin: 8px 0; overflow: hidden; }
    .vscode-header { display: none; }
    .vscode-body { display: flex; }
    .vscode-gutter { color: #858585; padding-right: 10px; border-right: 1px solid #333; margin-right: 10px; text-align: right; }
    .vscode-pre { margin: 0; white-space: pre-wrap; word-break: break-word; }
    .inline-code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-family: Consolas, monospace; font-size: 0.9em; }
    .sol-answer-row { background: #f8fafc; padding: 8px 10px; border-radius: 6px; margin: 8px 0; }
    .sol-explanation { border-top: 1px dashed #cbd5e1; padding-top: 8px; margin-top: 8px; }
  </style>
</head>
<body>
  <h1>${safeName}</h1>
  ${html || ''}
</body>
</html>`;

      await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(docHtml)}`);
      await new Promise((r) => setTimeout(r, 450));
      const pdfBuf = await printWin.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
      });
      fs.writeFileSync(saveRes.filePath, pdfBuf);
      shell.showItemInFolder(saveRes.filePath);
      return { ok: true, filePath: saveRes.filePath };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xuất PDF.' };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        try { printWin.close(); } catch {}
      }
    }
  });

  // Split View & Notes IPC
  ipcMain.handle('app:set-split', (_event, next) => {
    const ratio = Number(next && next.ratio);
    splitState = {
      active: Boolean(next && next.active),
      type: next && next.type === 'portal' ? 'portal' : 'notes',
      portalId: (next && next.portalId) || splitState.portalId || 'stinfo',
      ratio: Number.isFinite(ratio) ? Math.min(0.7, Math.max(0.3, ratio)) : splitState.ratio,
    };
    if (splitState.active && copilotState.open) {
      copilotState.open = false;
      sendToShell('copilot:state-changed', copilotState);
    }
    currentSettings = settingsStore.save({ splitRatio: splitState.ratio });
    if (splitState.active && splitState.type === 'portal') {
      ensureSecondaryPortalView(splitState.portalId);
    }
    layoutActiveView();
    return splitState;
  });

  // Stage 3: Always-On AI Copilot & Highlight-to-Ask IPC
  ipcMain.handle('copilot:set-state', (_event, next = {}) => {
    const ratio = Number(next && next.ratio);
    const nextOpen = next && typeof next.open === 'boolean' ? next.open : copilotState.open;
    const nextRatio = Number.isFinite(ratio) ? Math.round(Math.min(0.8, Math.max(0.5, ratio)) * 100) / 100 : copilotState.ratio;
    copilotState = { open: nextOpen, ratio: nextRatio };
    if (copilotState.open && splitState.active) {
      splitState.active = false;
    }
    if (Number.isFinite(ratio)) {
      currentSettings = settingsStore.save({ copilotRatio: copilotState.ratio });
    }
    layoutActiveView();
    return copilotState;
  });

  ipcMain.handle('copilot:get-history', (_event, courseId = 'GENERAL') => {
    if (!copilotStore) return { ok: false, error: 'Copilot store chưa sẵn sàng.' };
    return {
      ok: true,
      threads: copilotStore.getAll(),
      activeThread: copilotStore.getThread(courseId),
    };
  });

  ipcMain.handle('copilot:send-message', async (_event, payload = {}) => {
    if (!copilotStore) return { ok: false, error: 'Copilot store chưa sẵn sàng.' };
    const apiKey = aiKeyVault ? aiKeyVault.loadApiKey() : null;
    if (!apiKey) {
      return {
        ok: false,
        needsApiKey: true,
        error: 'Chưa cài đặt Gemini API Key. Hãy nhập API Key trong Cài đặt → Tài khoản & Bảo mật.',
      };
    }

    const courseId = normalizeCourseId(payload.courseId || 'GENERAL');
    const courseTitle = String(payload.courseTitle || '').trim();
    const action = payload.action || 'chat';
    const context = payload.context && typeof payload.context === 'object' ? payload.context : null;
    const rawUserText = String(payload.text || '').trim();
    const promptForAi = buildCopilotUserPrompt({ text: rawUserText, action, context });
    if (!promptForAi) {
      return { ok: false, error: 'Nội dung câu hỏi không được để trống.' };
    }

    const displayUserText = rawUserText || (action === 'explain'
      ? 'Giải thích chi tiết đoạn đã chọn'
      : action === 'summarize'
        ? 'Tóm tắt ý chính đoạn đã chọn'
        : 'Hỏi AI về đoạn đã chọn');

    const prevThread = copilotStore.getThread(courseId);
    const geminiContents = buildGeminiContents(prevThread.messages, promptForAi);

    const savedUser = copilotStore.appendMessage(
      courseId,
      {
        role: 'user',
        content: displayUserText,
        action: action === 'chat' ? null : action,
        context,
      },
      courseTitle
    );

    if (activeCopilotAbort) {
      try { activeCopilotAbort.abort(); } catch {}
    }
    const controller = new AbortController();
    activeCopilotAbort = controller;
    const requestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    try {
      const streamRes = await callGeminiStream({
        apiKey,
        contents: geminiContents,
        systemInstruction: COPILOT_SYSTEM_INSTRUCTION,
        signal: controller.signal,
        onChunk: (delta, fullText) => {
          sendToShell('copilot:stream-chunk', {
            requestId,
            courseId,
            delta,
            fullText,
            done: false,
          });
        },
      });

      const finalText = String((streamRes && streamRes.text) || '').trim();
      if (streamRes && streamRes.aborted) {
        if (finalText) {
          const savedPartial = copilotStore.appendMessage(
            courseId,
            { role: 'assistant', content: `${finalText}\n\n*(Đã dừng tạo phản hồi)*`, model: streamRes.model || '' },
            courseTitle
          );
          sendToShell('copilot:stream-chunk', { requestId, courseId, delta: '', fullText: savedPartial.message.content, done: true, aborted: true });
          return { ok: true, aborted: true, userMessage: savedUser.message, assistantMessage: savedPartial.message, thread: savedPartial.thread };
        }
        sendToShell('copilot:stream-chunk', { requestId, courseId, delta: '', fullText: '', done: true, aborted: true });
        return { ok: true, aborted: true, userMessage: savedUser.message, thread: savedUser.thread };
      }

      const savedAssistant = copilotStore.appendMessage(
        courseId,
        {
          role: 'assistant',
          content: finalText,
          model: (streamRes && streamRes.model) || '',
        },
        courseTitle
      );

      sendToShell('copilot:stream-chunk', {
        requestId,
        courseId,
        delta: '',
        fullText: finalText,
        done: true,
        model: (streamRes && streamRes.model) || '',
      });

      return {
        ok: true,
        requestId,
        model: (streamRes && streamRes.model) || '',
        userMessage: savedUser.message,
        assistantMessage: savedAssistant.message,
        thread: savedAssistant.thread,
      };
    } catch (err) {
      sendToShell('copilot:stream-chunk', {
        requestId,
        courseId,
        delta: '',
        fullText: '',
        done: true,
        error: err && err.message ? err.message : 'Lỗi gọi Gemini AI.',
      });
      return {
        ok: false,
        error: (err && err.message) || 'Không thể kết nối Gemini AI.',
        userMessage: savedUser.message,
        thread: copilotStore.getThread(courseId),
      };
    } finally {
      if (activeCopilotAbort === controller) {
        activeCopilotAbort = null;
      }
    }
  });

  ipcMain.handle('copilot:stop-stream', () => {
    if (activeCopilotAbort) {
      try { activeCopilotAbort.abort(); } catch {}
      activeCopilotAbort = null;
      return { ok: true, stopped: true };
    }
    return { ok: true, stopped: false };
  });

  ipcMain.handle('copilot:clear-history', (_event, courseId = 'GENERAL') => {
    if (!copilotStore) return { ok: false, error: 'Copilot store chưa sẵn sàng.' };
    const thread = copilotStore.clearThread(courseId);
    return { ok: true, thread };
  });

  ipcMain.handle('copilot:append-to-note', (_event, { subjectId = 'GENERAL', text = '', title = '' } = {}) => {
    const cleanText = String(text || '').trim();
    if (!cleanText) return { ok: false, error: 'Không có nội dung để lưu vào Ghi chú.' };
    const key = String(subjectId || 'GENERAL').trim() || 'GENERAL';
    const all = notesStore.getAll();
    const existing = all[key] && typeof all[key].content === 'string' ? all[key].content.trimEnd() : '';
    const stamp = new Date().toLocaleString('vi-VN', { hour12: false });
    const header = title ? `### ${String(title).trim()} (${stamp})` : `### Ghi chú từ Copilot (${stamp})`;
    const block = `${header}\n${cleanText}`;
    const merged = existing ? `${existing}\n\n---\n\n${block}` : block;
    const notes = notesStore.saveNote(key, merged);
    return { ok: true, subjectId: key, notes };
  });

  ipcMain.handle('copilot:ask-selection', async (_event, action = 'ask') => {
    return captureSelectionAndSend(action || 'ask');
  });

  // Stage 4 + v6.1.0: LMS Deep File Reader & Course Hub IPC
  const getAuthenticatedLmsFetch = () => {
    try {
      const ses = session.fromPartition(SESSION_PARTITION);
      if (ses && typeof ses.fetch === 'function') {
        return ses.fetch.bind(ses);
      }
    } catch {
      // Fallback
    }
    return null;
  };

  ipcMain.handle('coursehub:get-all', () => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    return { ok: true, courses: courseMaterialsStore.getAll() };
  });

  ipcMain.handle('coursehub:scan-current', async () => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    try {
      let targetEntry = portalViews.get('lms');
      const activeEntry = portalViews.get(activePortalId);
      if (activeEntry && activeEntry.view && !activeEntry.view.webContents.isDestroyed()) {
        const activeUrl = String(activeEntry.view.webContents.getURL() || '');
        if (/lms\.hcmut\.edu\.vn\/course\/view\.php/i.test(activeUrl)) {
          targetEntry = activeEntry;
        }
      }
      if (!targetEntry || !targetEntry.view || targetEntry.view.webContents.isDestroyed()) {
        return {
          ok: false,
          error: 'Chưa mở trang môn học BK-LMS. Hãy vào cổng BK-LMS và mở một môn học trước khi quét.',
        };
      }
      const wc = targetEntry.view.webContents;
      const curUrl = String(wc.getURL() || '');
      if (!/lms\.hcmut\.edu\.vn\/course\/view\.php/i.test(curUrl)) {
        return {
          ok: false,
          error: 'Trang BK-LMS hiện tại không phải trang chi tiết môn học (/course/view.php). Hãy mở một môn trên BK-LMS rồi thử lại.',
        };
      }

      sendToShell('coursehub:scan-progress', { current: 0, total: 1, title: 'Đang đọc danh sách tài liệu trên trang BK-LMS...', status: 'scanning' });

      const activeSelectors = selectorConfigManager ? selectorConfigManager.getConfig().selectors : null;
      const raw = await wc.executeJavaScript(buildLmsCourseScanScript(activeSelectors), true);
      if (!raw || raw.ok === false) {
        sendToShell('coursehub:scan-progress', null);
        return { ok: false, error: (raw && raw.error) || 'Không thể đọc cấu trúc tài liệu trên trang BK-LMS.' };
      }

      const normalized = normalizeCourseMaterialsPayload(raw);
      if (!normalized.chapters || normalized.chapters.length === 0) {
        sendToShell('coursehub:scan-progress', null);
        return {
          ok: false,
          error: 'Không tìm thấy mục/tài liệu nào trên trang môn học này. Hãy cuộn để trang tải đủ nội dung rồi thử lại.',
        };
      }

      // Immediately inspect each file & classify into 5 learning categories (AI if key configured, else smart offline)
      const apiKey = aiKeyVault ? aiKeyVault.loadApiKey() : '';
      let finalCourse = normalized;
      let inspectedCount = 0;
      let usedAi = false;
      try {
        const clsRes = await classifyCourseFilesWithAi({
          apiKey: apiKey || '',
          courseData: normalized,
          fetchWithSession: getAuthenticatedLmsFetch(),
          onProgress: (p) => sendToShell('coursehub:scan-progress', p),
        });
        if (clsRes && clsRes.course) {
          finalCourse = clsRes.course;
          inspectedCount = clsRes.inspectedCount || 0;
          usedAi = Boolean(clsRes.usedAi);
        }
      } catch {
        // Fallback cleanly to normalized local categorization
      }

      const saved = courseMaterialsStore.upsertCourse(finalCourse);
      sendToShell('coursehub:scan-progress', null);
      sendToShell('coursehub:updated', { courses: saved.courses, activeCourseCode: saved.course.courseCode });
      return {
        ok: true,
        course: saved.course,
        courses: saved.courses,
        inspectedCount,
        usedAi,
      };
    } catch (err) {
      sendToShell('coursehub:scan-progress', null);
      return { ok: false, error: (err && err.message) || 'Quét tài liệu môn học thất bại.' };
    }
  });

  let activeCourseHubBatchAbort = null;

  ipcMain.handle('coursehub:scan-all-current', async () => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    if (activeCourseHubBatchAbort) {
      return { ok: false, error: 'Đang có tiến trình đọc toàn bộ BK-LMS kỳ này chạy sẵn.' };
    }
    const fetchWithSession = getAuthenticatedLmsFetch();
    if (!fetchWithSession) {
      return { ok: false, error: 'Phiên trình duyệt BK-LMS chưa sẵn sàng.' };
    }

    const controller = new AbortController();
    activeCourseHubBatchAbort = controller;
    const apiKey = aiKeyVault ? aiKeyVault.loadApiKey() : '';
    const fallbackLmsCourses = academicStore ? (academicStore.getState().lmsCourses || []) : [];

    try {
      const res = await scanAllCurrentLmsCourses({
        fetchWithSession,
        apiKey: apiKey || '',
        fallbackLmsCourses,
        courseMaterialsStore,
        signal: controller.signal,
        onProgress: (p) => sendToShell('coursehub:scan-progress', p),
        onCourseSaved: (saved) => {
          sendToShell('coursehub:updated', {
            courses: saved.courses,
            activeCourseCode: saved.course.courseCode,
          });
        },
      });
      sendToShell('coursehub:scan-progress', null);
      return res;
    } catch (err) {
      sendToShell('coursehub:scan-progress', null);
      return { ok: false, error: (err && err.message) || 'Không thể đọc hàng loạt môn BK-LMS kỳ hiện tại.' };
    } finally {
      if (activeCourseHubBatchAbort === controller) {
        activeCourseHubBatchAbort = null;
      }
    }
  });

  ipcMain.handle('coursehub:cancel-scan-all', () => {
    if (activeCourseHubBatchAbort) {
      try {
        activeCourseHubBatchAbort.abort();
      } catch {}
      return { ok: true, cancelling: true };
    }
    return { ok: true, cancelling: false };
  });

  ipcMain.handle('coursehub:deep-classify', async (_event, courseCode) => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    const existing = courseMaterialsStore.getCourse(courseCode);
    if (!existing) {
      return { ok: false, error: 'Không tìm thấy dữ liệu môn học đã quét. Hãy bấm "🔍 Quét & Đọc từng tệp" trước.' };
    }
    const apiKey = aiKeyVault ? aiKeyVault.loadApiKey() : '';
    try {
      const clsRes = await classifyCourseFilesWithAi({
        apiKey: apiKey || '',
        courseData: existing,
        fetchWithSession: getAuthenticatedLmsFetch(),
        onProgress: (p) => sendToShell('coursehub:scan-progress', p),
      });
      const saved = courseMaterialsStore.upsertCourse(clsRes.course);
      sendToShell('coursehub:scan-progress', null);
      sendToShell('coursehub:updated', { courses: saved.courses, activeCourseCode: saved.course.courseCode });
      return {
        ok: true,
        usedAi: clsRes.usedAi,
        inspectedCount: clsRes.inspectedCount,
        totalItems: clsRes.totalItems,
        model: clsRes.model,
        course: saved.course,
        courses: saved.courses,
      };
    } catch (err) {
      sendToShell('coursehub:scan-progress', null);
      return { ok: false, error: (err && err.message) || 'Không thể đọc sâu & phân loại học liệu.' };
    }
  });

  ipcMain.handle('coursehub:update-item-category', (_event, payload) => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    try {
      const { courseCode, url, title, category } = payload || {};
      const saved = courseMaterialsStore.updateItemCategory(courseCode, { url, title, category });
      sendToShell('coursehub:updated', { courses: saved.courses, activeCourseCode: saved.course.courseCode });
      return { ok: true, course: saved.course, courses: saved.courses };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Không thể đổi thể loại tệp.' };
    }
  });

  ipcMain.handle('coursehub:ai-organize', async (_event, courseCode) => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    const apiKey = aiKeyVault ? aiKeyVault.loadApiKey() : null;
    if (!apiKey) {
      return {
        ok: false,
        needsApiKey: true,
        error: 'Chưa cài đặt Gemini API Key. Hãy nhập API Key trong Cài đặt → Tài khoản & Bảo mật.',
      };
    }
    const existing = courseMaterialsStore.getCourse(courseCode);
    if (!existing) {
      return { ok: false, error: 'Không tìm thấy dữ liệu môn học đã quét. Hãy bấm "🔍 Quét & Đọc từng tệp" trước.' };
    }
    try {
      const aiRes = await organizeCourseWithAi({ apiKey, courseData: existing });
      const saved = courseMaterialsStore.upsertCourse(aiRes.course);
      sendToShell('coursehub:updated', { courses: saved.courses, activeCourseCode: saved.course.courseCode });
      return { ok: true, model: aiRes.model, course: saved.course, courses: saved.courses };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'AI không thể sắp xếp chương cho môn này.' };
    }
  });

  ipcMain.handle('coursehub:delete-course', (_event, courseCode) => {
    if (!courseMaterialsStore) return { ok: false, error: 'Kho học liệu chưa sẵn sàng.' };
    const courses = courseMaterialsStore.deleteCourse(courseCode);
    sendToShell('coursehub:updated', { courses });
    return { ok: true, courses };
  });

  ipcMain.handle('coursehub:open-url', (_event, rawUrl) => {
    const url = String(rawUrl || '').trim();
    if (!url) return { ok: false, error: 'Liên kết trống.' };
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, error: 'Chỉ hỗ trợ liên kết http/https.' };
      }
      if (isHcmutUrl(url)) {
        const targetPortal = matchPortalIdForUrl(url) || 'lms';
        switchPortal(targetPortal, url);
        return { ok: true, mode: 'in-app', portalId: targetPortal };
      }
      shell.openExternal(url);
      return { ok: true, mode: 'external' };
    } catch {
      return { ok: false, error: 'Liên kết không hợp lệ.' };
    }
  });

  ipcMain.handle('notes:get-all', () => notesStore.getAll());
  ipcMain.handle('notes:save', (_event, { subjectId, content }) => ({
    ok: true,
    notes: notesStore.saveNote(subjectId, content),
  }));
  ipcMain.handle('notes:delete', (_event, subjectId) => ({
    ok: true,
    notes: notesStore.deleteNote(subjectId),
  }));

  // Downloads Manager IPC
  ipcMain.handle('downloads:list', () => downloadsHistory.slice(0, 30));
  ipcMain.handle('downloads:open', async (_event, savePath) => {
    if (!savePath || !fs.existsSync(savePath)) return { ok: false, error: 'File không còn tồn tại.' };
    await shell.openPath(savePath);
    return { ok: true };
  });
  ipcMain.handle('downloads:show-folder', (_event, savePath) => {
    if (!savePath || !fs.existsSync(savePath)) return { ok: false, error: 'File không còn tồn tại.' };
    shell.showItemInFolder(savePath);
    return { ok: true };
  });
  ipcMain.handle('downloads:clear', () => {
    downloadsHistory = downloadsHistory.filter((d) => d.state === 'progressing');
    broadcastDownloads();
    return downloadsHistory;
  });

  // Tray & Quit IPC
  ipcMain.handle('settings:set-minimize-to-tray', (_event, enabled) => {
    currentSettings = settingsStore.save({ minimizeToTray: Boolean(enabled) });
    return currentSettings;
  });

  ipcMain.handle('settings:set-pomodoro', (_event, pomodoro) => {
    currentSettings = settingsStore.save({ pomodoro: pomodoro || {} });
    return currentSettings;
  });

  ipcMain.handle('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  // Auto-Updater IPC
  ipcMain.handle('updater:check', async () => {
    const res = await checkForUpdates({ currentVersion: app.getVersion() });
    if (res.ok && res.hasUpdate) {
      latestUpdateInfo = res;
      sendToShell('updater:status', { state: 'available', info: res });
    }
    return res;
  });

  ipcMain.handle('updater:download-install', async () => {
    try {
      if (!latestUpdateInfo || !latestUpdateInfo.downloadUrl) {
        const check = await checkForUpdates({ currentVersion: app.getVersion() });
        if (!check.ok || !check.hasUpdate || !check.downloadUrl) {
          return { ok: false, error: check.error || 'Bạn đang dùng phiên bản mới nhất.' };
        }
        latestUpdateInfo = check;
      }
      sendToShell('updater:status', { state: 'downloading', percent: 0, info: latestUpdateInfo });
      const installerPath = await downloadUpdateInstaller({
        downloadUrl: latestUpdateInfo.downloadUrl,
        assetName: latestUpdateInfo.assetName || `MyBK.Desktop.Setup.${latestUpdateInfo.latestVersion}.exe`,
        onProgress: ({ percent }) => {
          sendToShell('updater:status', { state: 'downloading', percent, info: latestUpdateInfo });
        },
      });
      sendToShell('updater:status', { state: 'ready', installerPath, info: latestUpdateInfo });
      await shell.openPath(installerPath);
      setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 1200);
      return { ok: true, installerPath };
    } catch (err) {
      sendToShell('updater:status', { state: 'error', error: err.message });
      return { ok: false, error: err.message || 'Tải bản cập nhật thất bại.' };
    }
  });

  // --- Study Planner, MyBK Sync, ĐKMH Scheduler & Mobile Reminders IPC (v4.0) ---
  ipcMain.handle('planner:get-state', () => buildPlannerFullState());

  ipcMain.handle('planner:update-course', (_event, { code, patch }) => {
    try {
      academicStore.updateCourseStatus(code, patch || {});
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('planner:update-credit-overrides', (_event, patch) => {
    try {
      academicStore.updateCreditOverrides(patch || {});
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('planner:sync-portal', async (_event, targetPortal) => {
    const targets = targetPortal && targetPortal !== 'all'
      ? [targetPortal]
      : ['stinfo', 'lms', 'dkmh'];
    const results = {};
    for (const pid of targets) {
      const entry = portalViews.get(pid);
      if (entry && !entry.view.webContents.isDestroyed()) {
        results[pid] = await syncPortalView(pid, entry, false);
      } else {
        results[pid] = { ok: false, skipped: true, reason: `Hãy mở mục ${pid.toUpperCase()} ít nhất 1 lần để đồng bộ.` };
      }
    }
    if (reminderEngine) {
      reminderEngine.checkNow().catch(() => {});
    }
    return { ok: true, results, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:ai-extract-current-page', async () => {
    try {
      const apiKey = aiKeyVault.loadApiKey();
      if (!apiKey) throw new Error('Cần cài đặt Gemini API Key trước (trong Thi thử AI).');
      const entry = portalViews.get(activePortalId);
      if (!entry || entry.view.webContents.isDestroyed()) {
        throw new Error('Hãy mở một trang MyBK / BK-LMS / ĐKMH trước khi dùng AI đọc trang.');
      }
      const raw = await entry.view.webContents.executeJavaScript(buildPageTextExtractScript(), true);
      const extracted = await extractPortalPageWithAi({
        apiKey,
        portalId: activePortalId,
        pageUrl: raw && raw.pageUrl ? raw.pageUrl : entry.view.webContents.getURL(),
        pageText: raw ? `${raw.title || ''}\n${raw.tablesText || ''}\n${raw.bodyText || ''}` : '',
      });
      const source = activePortalId === 'lms' ? 'lms' : (activePortalId === 'dkmh' ? 'dkmh' : 'stinfo');
      const normalized = source === 'lms'
        ? normalizeLmsPayload(extracted)
        : source === 'dkmh'
          ? normalizeDkmhPayload(extracted)
          : normalizeStInfoPayload(extracted);
      academicStore.mergeSyncedData(source, normalized);
      broadcastPlannerUpdated();
      return { ok: true, extracted: normalized, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'AI không thể đọc trang hiện tại.' };
    }
  });

  ipcMain.handle('planner:import-manual', (_event, { kind, text }) => {
    try {
      if (kind === 'dkmh') {
        const parsed = parseManualDkmhText(text || '');
        academicStore.mergeSyncedData('dkmh', parsed);
        broadcastPlannerUpdated();
        return { ok: true, parsed, data: buildPlannerFullState() };
      }
      const parsed = parseManualTranscriptText(text || '');
      academicStore.mergeSyncedData('manual', parsed);
      broadcastPlannerUpdated();
      return { ok: true, parsed, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể nhập dữ liệu thủ công.' };
    }
  });

  ipcMain.handle('planner:summarize-course', async (_event, { code, filePaths }) => {
    try {
      const apiKey = aiKeyVault.loadApiKey();
      if (!apiKey) throw new Error('Cần cài đặt Gemini API Key trước.');
      const course = getCourseByCode(code) || { code, name: code, credits: 3 };
      const st = academicStore.getState();
      const lmsData = (st.lmsCourses || []).find(
        (c) => String(c.code || '').toUpperCase() === String(code || '').toUpperCase()
      ) || null;
      const summary = await summarizeCourseWithAi({
        apiKey,
        course,
        lmsData,
        files: Array.isArray(filePaths) ? filePaths : [],
      });
      academicStore.saveCourseSummary(course.code, summary);
      broadcastPlannerUpdated();
      return { ok: true, summary, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể tóm tắt môn học.' };
    }
  });

  ipcMain.handle('planner:generate-roadmap', async (_event, opts) => {
    try {
      const apiKey = aiKeyVault.loadApiKey();
      if (!apiKey) throw new Error('Cần cài đặt Gemini API Key trước.');
      const st = academicStore.getState();
      const progress = academicStore.computeProgressSummary();
      const learningAnalysis = analyzeLearningStyle(st);
      const track = (opts && opts.track) || (st.roadmap && st.roadmap.track) || 'balanced';
      const deterministicPlan = buildPersonalizedRoadmap(st, { track });
      const completedCodes = Object.values(st.courses || {})
        .filter((c) => c && c.status === 'completed')
        .map((c) => c.code);
      const enrolledCodes = Object.values(st.courses || {})
        .filter((c) => c && c.status === 'in_progress')
        .map((c) => c.code);
      const roadmap = await generateRoadmapWithAi({
        apiKey,
        progressSummary: progress,
        completedCodes,
        enrolledCodes,
        track,
        targetCreditsPerTerm:
          (opts && opts.targetCreditsPerTerm) ||
          (st.learningProfile && st.learningProfile.targetCreditsMainTerm) ||
          16,
        goal: (opts && opts.goal) || (st.learningProfile && st.learningProfile.customNotes) || '',
        learningAnalysis,
        learningProfile: st.learningProfile,
        customRoadmapRules: st.customRoadmapRules,
        deterministicPlan,
      });
      academicStore.saveRoadmap(roadmap);
      broadcastPlannerUpdated();
      return { ok: true, roadmap, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể lập lộ trình học.' };
    }
  });

  const syncOpenPortalViews = async () => {
    for (const pid of ['stinfo', 'lms', 'dkmh']) {
      const entry = portalViews.get(pid);
      if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
        await syncPortalView(pid, entry, true).catch(() => {});
      }
    }
  };

  ipcMain.handle('planner:sync-all', async (_event, opts) => {
    try {
      if (!syncOrchestrator) throw new Error('Bộ đồng bộ nền chưa sẵn sàng.');
      const mode = opts && opts.mode === 'deep' ? 'deep' : 'quick';
      const showWindow = Boolean(opts && opts.showWindow);
      await syncOpenPortalViews();
      const res = await syncOrchestrator.syncAll({ mode, showWindow });
      broadcastPlannerUpdated();
      if (reminderEngine) {
        reminderEngine.checkNow().catch(() => {});
      }
      return { ...res, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Đồng bộ toàn bộ thất bại.' };
    }
  });

  ipcMain.handle('planner:reset-and-sync', async (_event, opts) => {
    try {
      if (!syncOrchestrator) throw new Error('Bộ đồng bộ nền chưa sẵn sàng.');
      academicStore.resetSyncedAcademicData();
      broadcastPlannerUpdated();
      const mode = opts && opts.mode === 'deep' ? 'deep' : 'quick';
      const showWindow = Boolean(opts && opts.showWindow);
      await syncOpenPortalViews();
      const res = await syncOrchestrator.syncAll({ mode, showWindow });
      broadcastPlannerUpdated();
      if (reminderEngine) {
        reminderEngine.checkNow().catch(() => {});
      }
      return { ...res, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể làm sạch và đồng bộ lại.' };
    }
  });

  ipcMain.handle('planner:cancel-sync', () => {
    if (!syncOrchestrator) return { ok: false };
    return syncOrchestrator.cancel();
  });

  ipcMain.handle('planner:toggle-sync-window', (_event, forceShow) => {
    if (!syncOrchestrator) return { ok: false };
    return syncOrchestrator.toggleWindowVisibility(forceShow);
  });

  ipcMain.handle('planner:set-sync-paused', (_event, paused) => {
    if (!syncOrchestrator) return { ok: false };
    return syncOrchestrator.setPaused(paused);
  });

  ipcMain.handle('planner:capture-sync-page', async () => {
    if (!syncOrchestrator) return { ok: false, error: 'Bộ đồng bộ chưa sẵn sàng.' };
    const res = await syncOrchestrator.captureCurrentPage();
    if (res && res.ok) {
      broadcastPlannerUpdated();
      if (reminderEngine) reminderEngine.checkNow().catch(() => {});
    }
    return { ...res, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:clear-deadlines', (_event, mode) => {
    try {
      academicStore.clearDeadlines(mode || 'past');
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xóa deadline.' };
    }
  });

  ipcMain.handle('planner:update-learning-profile', (_event, patch) => {
    try {
      academicStore.updateLearningProfile(patch || {});
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể cập nhật hồ sơ học tập.' };
    }
  });

  ipcMain.handle('planner:update-roadmap-rules', (_event, patch) => {
    try {
      academicStore.updateCustomRoadmapRules(patch || {});
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể cập nhật quy tắc lộ trình.' };
    }
  });

  ipcMain.handle('planner:add-custom-course', (_event, course) => {
    try {
      academicStore.addCustomCourse(course || {});
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể thêm môn ngoài khung.' };
    }
  });

  ipcMain.handle('planner:remove-custom-course', (_event, code) => {
    try {
      academicStore.removeCustomCourse(code);
      broadcastPlannerUpdated();
      return { ok: true, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xóa môn ngoài khung.' };
    }
  });

  ipcMain.handle('planner:build-dkmh-schedules', (_event, req) => {
    try {
      const st = academicStore.getState();
      const completedCodes = Object.values(st.courses || {})
        .filter((c) => c && c.status === 'completed')
        .map((c) => c.code);
      const enrolledCodes = Object.values(st.courses || {})
        .filter((c) => c && c.status === 'in_progress')
        .map((c) => c.code);
      const result = buildTimetableOptions({
        sections: (req && req.sections) || st.dkmhSections || [],
        targetCourses: (req && req.targetCourses) || [],
        completedCodes,
        enrolledCodes,
        preferences: (req && req.preferences) || {},
        maxOptions: (req && req.maxOptions) || 3,
      });
      return { ok: true, result };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xếp lịch ĐKMH.' };
    }
  });

  ipcMain.handle('planner:analyze-dkmh', async (_event, req) => {
    try {
      const apiKey = aiKeyVault.loadApiKey();
      if (!apiKey) throw new Error('Cần cài đặt Gemini API Key trước.');
      const progress = academicStore.computeProgressSummary();
      const advice = await analyzeDkmhWithAi({
        apiKey,
        options: (req && req.options) || [],
        bottlenecks: (progress && progress.bottleneckCourses) || [],
        preferences: (req && req.preferences) || {},
      });
      return { ok: true, advice };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể phân tích ĐKMH bằng AI.' };
    }
  });

  ipcMain.handle('planner:save-dkmh-plan', (_event, plan) => {
    academicStore.saveDkmhPlan(plan);
    broadcastPlannerUpdated();
    return { ok: true, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:delete-dkmh-plan', (_event, id) => {
    academicStore.deleteDkmhPlan(id);
    broadcastPlannerUpdated();
    return { ok: true, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:highlight-dkmh', async (_event, items) => {
    try {
      const script = buildDkmhHighlightScript(Array.isArray(items) ? items : []);
      let applied = 0;
      const dkmhEntry = portalViews.get('dkmh');
      if (dkmhEntry && !dkmhEntry.view.webContents.isDestroyed()) {
        await dkmhEntry.view.webContents.executeJavaScript(script, true);
        applied += 1;
      }
      if (secondaryEntry && secondaryEntry.portalId === 'dkmh' && !secondaryEntry.view.webContents.isDestroyed()) {
        await secondaryEntry.view.webContents.executeJavaScript(script, true);
        applied += 1;
      }
      return { ok: true, applied };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('planner:export-ics', async (_event, opts) => {
    try {
      const st = academicStore.getState();
      const icsText = exportToIcs({
        calendarName: (opts && opts.calendarName) || 'MyBK Desktop TKVM',
        timetable: (opts && opts.timetable) || st.timetable || [],
        deadlines: st.deadlines || [],
        dkmhWindows: st.dkmhWindows || [],
        exams: st.exams || [],
      });
      const saveRes = await dialog.showSaveDialog(mainWindow, {
        title: 'Xuất lịch sang Google / Apple Calendar (.ics)',
        defaultPath: 'MyBK-LichHoc-Deadline.ics',
        filters: [{ name: 'iCalendar (.ics)', extensions: ['ics'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) {
        return { canceled: true };
      }
      fs.writeFileSync(saveRes.filePath, icsText, 'utf8');
      shell.showItemInFolder(saveRes.filePath);
      return { ok: true, filePath: saveRes.filePath };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xuất file .ics.' };
    }
  });

  ipcMain.handle('planner:upsert-reminder', (_event, item) => {
    academicStore.upsertReminder(item);
    broadcastPlannerUpdated();
    return { ok: true, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:delete-reminder', (_event, id) => {
    academicStore.deleteReminder(id);
    broadcastPlannerUpdated();
    return { ok: true, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:update-reminder-settings', (_event, patch) => {
    academicStore.updateReminderSettings(patch || {});
    broadcastPlannerUpdated();
    return { ok: true, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:save-telegram', (_event, cfg) => {
    try {
      const status = telegramVault.saveConfig(cfg || {});
      broadcastPlannerUpdated();
      return { ok: true, status, data: buildPlannerFullState() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('planner:clear-telegram', () => {
    const status = telegramVault.clearConfig();
    broadcastPlannerUpdated();
    return { ok: true, status, data: buildPlannerFullState() };
  });

  ipcMain.handle('planner:test-mobile-push', async (_event, channel) => {
    if (!reminderEngine) return { ok: false, error: 'Reminder engine chưa sẵn sàng.' };
    return reminderEngine.sendTestMobile(channel || 'both');
  });

  ipcMain.handle('backup:export', async (_event, opts = {}) => {
    try {
      const userDataDir = app.getPath('userData');
      const password = String((opts && opts.password) || '');
      const stamp = new Date().toISOString().slice(0, 10);
      const saveRes = await dialog.showSaveDialog(mainWindow, {
        title: 'Xuất bản sao lưu dữ liệu MyBK Desktop',
        defaultPath: `mybk-backup-${stamp}.mybkbackup`,
        filters: [{ name: 'MyBK Backup', extensions: ['mybkbackup', 'json'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) {
        return { ok: false, canceled: true };
      }
      const { envelope, fileNames } = createBackupArchive(userDataDir, {
        password,
        appVersion: app.getVersion(),
      });
      fs.writeFileSync(saveRes.filePath, JSON.stringify(envelope, null, 2), 'utf8');
      return {
        ok: true,
        filePath: saveRes.filePath,
        encrypted: envelope.encrypted,
        fileCount: fileNames.length,
        fileNames,
      };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xuất bản sao lưu.' };
    }
  });

  ipcMain.handle('backup:inspect', async () => {
    try {
      const openRes = await dialog.showOpenDialog(mainWindow, {
        title: 'Chọn file sao lưu MyBK Desktop để khôi phục',
        properties: ['openFile'],
        filters: [{ name: 'MyBK Backup', extensions: ['mybkbackup', 'json'] }],
      });
      if (openRes.canceled || !openRes.filePaths || !openRes.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      const filePath = openRes.filePaths[0];
      const raw = fs.readFileSync(filePath, 'utf8');
      const meta = inspectBackupEnvelope(raw);
      return { ok: true, filePath, ...meta };
    } catch (err) {
      return { ok: false, error: err.message || 'File backup không hợp lệ.' };
    }
  });

  ipcMain.handle('backup:import', async (_event, opts = {}) => {
    try {
      const filePath = String((opts && opts.filePath) || '');
      if (!filePath || !fs.existsSync(filePath)) {
        return { ok: false, error: 'Không tìm thấy file sao lưu đã chọn.' };
      }
      const password = String((opts && opts.password) || '');
      const raw = fs.readFileSync(filePath, 'utf8');
      const userDataDir = app.getPath('userData');
      const result = restoreBackupToDir(userDataDir, raw, { password });

      // Existing store instances read live from disk; reload in-memory settings & sync views immediately
      currentSettings = settingsStore.load();
      splitState.ratio = currentSettings.splitRatio || 0.52;
      copilotState.ratio = currentSettings.copilotRatio || 0.68;
      if (selectorConfigManager) {
        selectorConfigManager.setRemoteUrl(currentSettings.remoteSelectorUrl || '');
        sendToShell('sync:selector-status-changed', selectorConfigManager.getStatus());
      }
      await applyThemeToAllViews();
      applyZoomToAllViews();
      animateSidebarBounds();

      sendToShell('settings:theme-changed', { theme: currentSettings.theme });
      sendToShell('settings:zoom-changed', { zoomFactor: currentSettings.zoomFactor });
      sendToShell('settings:sidebar-changed', {
        sidebarHidden: currentSettings.sidebarHidden,
        sidebarCollapsed: currentSettings.sidebarCollapsed,
      });
      sendToShell('settings:keybindings-changed', { keybindings: currentSettings.keybindings });

      broadcastPlannerUpdated();
      if (flashcardsStore) {
        sendToShell('flashcards:updated', flashcardsStore.getAll());
      }
      if (pomodoroStore) {
        sendToShell('pomodoro:updated', pomodoroStore.getWeeklyStats());
      }
      sendToShell('app:toast', {
        message: `Đã khôi phục ${result.restoredFiles.length} tệp dữ liệu (đã lưu .bak dự phòng).`,
        type: 'success',
      });

      return {
        ok: true,
        meta: result.meta,
        restoredFiles: result.restoredFiles,
        backedUpFiles: result.backedUpFiles,
        settings: currentSettings,
      };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể khôi phục dữ liệu.' };
    }
  });

  // --- Stage 6: Spaced Repetition Flashcards (SM-2) & Pomodoro Weekly Stats IPC ---
  ipcMain.handle('flashcards:get-all', () => {
    if (!flashcardsStore) return { ok: false, cards: [], summary: { totalCards: 0, dueCount: 0, courses: [] } };
    return { ok: true, ...flashcardsStore.getAll() };
  });

  ipcMain.handle('flashcards:upsert', (_event, payload) => {
    try {
      if (!flashcardsStore) throw new Error('Flashcards store chưa sẵn sàng.');
      const res = flashcardsStore.upsertCard(payload || {});
      sendToShell('flashcards:updated', { cards: res.cards, summary: res.summary });
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể lưu thẻ Flashcard.' };
    }
  });

  ipcMain.handle('flashcards:upsert-batch', (_event, items) => {
    try {
      if (!flashcardsStore) throw new Error('Flashcards store chưa sẵn sàng.');
      const res = flashcardsStore.upsertBatch(Array.isArray(items) ? items : []);
      sendToShell('flashcards:updated', { cards: res.cards, summary: res.summary });
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể lưu danh sách Flashcard.' };
    }
  });

  ipcMain.handle('flashcards:review', (_event, { id, quality } = {}) => {
    try {
      if (!flashcardsStore) throw new Error('Flashcards store chưa sẵn sàng.');
      const res = flashcardsStore.reviewCard(id, quality);
      sendToShell('flashcards:updated', { cards: res.cards, summary: res.summary });
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể cập nhật tiến độ SM-2.' };
    }
  });

  ipcMain.handle('flashcards:delete', (_event, id) => {
    try {
      if (!flashcardsStore) throw new Error('Flashcards store chưa sẵn sàng.');
      const res = flashcardsStore.deleteCard(id);
      sendToShell('flashcards:updated', { cards: res.cards, summary: res.summary });
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể xóa thẻ Flashcard.' };
    }
  });

  ipcMain.handle('pomodoro:get-stats', () => {
    if (!pomodoroStore) return { ok: false, error: 'Pomodoro store chưa sẵn sàng.' };
    return { ok: true, stats: pomodoroStore.getWeeklyStats() };
  });

  ipcMain.handle('pomodoro:record-session', (_event, payload) => {
    try {
      if (!pomodoroStore) throw new Error('Pomodoro store chưa sẵn sàng.');
      const res = pomodoroStore.recordSession(payload || {});
      sendToShell('pomodoro:updated', res.stats);
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể ghi nhận phiên Pomodoro.' };
    }
  });

  ipcMain.handle('sync:get-selector-status', () => {
    if (!selectorConfigManager) return { ok: false, error: 'Chưa khởi tạo selector config.' };
    return { ok: true, status: selectorConfigManager.getStatus() };
  });

  ipcMain.handle('sync:refresh-selectors', async () => {
    if (!selectorConfigManager) return { ok: false, error: 'Chưa khởi tạo selector config.' };
    const res = await selectorConfigManager.refresh();
    if (res && res.status) {
      sendToShell('sync:selector-status-changed', res.status);
    }
    return res;
  });

  ipcMain.handle('sync:set-selector-url', (_event, rawUrl) => {
    if (!selectorConfigManager) return { ok: false, error: 'Chưa khởi tạo selector config.' };
    const setRes = selectorConfigManager.setRemoteUrl(rawUrl);
    if (!setRes.ok) return setRes;
    currentSettings = settingsStore.save({
      remoteSelectorUrl: setRes.isDefaultUrl ? '' : setRes.remoteUrl,
    });
    const status = selectorConfigManager.getStatus();
    sendToShell('sync:selector-status-changed', status);
    return { ok: true, status, settings: currentSettings };
  });

  ipcMain.handle('settings:set-keybinding', (_event, { actionId, accelerator } = {}) => {
    const check = validateAndApplyKeybinding(
      (currentSettings && currentSettings.keybindings) || DEFAULT_KEYBINDINGS,
      actionId,
      accelerator
    );
    if (!check.ok) return check;
    currentSettings = settingsStore.save({ keybindings: check.keybindings });
    sendToShell('settings:keybindings-changed', { keybindings: currentSettings.keybindings });
    return { ok: true, accelerator: check.accelerator, keybindings: currentSettings.keybindings };
  });

  ipcMain.handle('settings:reset-keybindings', () => {
    currentSettings = settingsStore.save({ keybindings: { ...DEFAULT_KEYBINDINGS } });
    sendToShell('settings:keybindings-changed', { keybindings: currentSettings.keybindings });
    return { ok: true, keybindings: currentSettings.keybindings };
  });

  ipcMain.handle('settings:set-key-recording', (_event, active) => {
    isKeyRecording = Boolean(active);
    return { ok: true, recording: isKeyRecording };
  });

  ipcMain.handle('ui:set-modal-open', (_event, open) => {
    isModalOpen = Boolean(open);
    if (!isModalOpen) isKeyRecording = false;
    layoutActiveView();
  });

  ipcMain.handle('window:control', (_event, action) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') {
      mainWindow.close();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (reminderEngine) reminderEngine.stop();
    if (syncOrchestrator && syncOrchestrator.isRunning()) {
      try { syncOrchestrator.cancel(); } catch {}
    }
    if (musicPollTimer) {
      clearInterval(musicPollTimer);
      musicPollTimer = null;
    }
    if (sidebarAnimTimer) {
      clearInterval(sidebarAnimTimer);
      sidebarAnimTimer = null;
    }
    if (portalRevealTimer) {
      clearTimeout(portalRevealTimer);
      portalRevealTimer = null;
    }
  });

  app.whenReady().then(() => {
    const userDataDir = app.getPath('userData');
    settingsStore = createSettingsStore(userDataDir);
    currentSettings = settingsStore.load();
    activePortalId = currentSettings.lastTab || 'lms';
    splitState.ratio = currentSettings.splitRatio || 0.52;
    copilotState.ratio = currentSettings.copilotRatio || 0.68;
    credentialVault = createCredentialVault(userDataDir, safeStorage);
    examsStore = createExamsStore(userDataDir);
    notesStore = createNotesStore(userDataDir);
    copilotStore = createCopilotStore(userDataDir);
    courseMaterialsStore = createCourseMaterialsStore(userDataDir);
    flashcardsStore = createFlashcardsStore(userDataDir);
    pomodoroStore = createPomodoroStore(userDataDir);
    aiKeyVault = createAiKeyVault(userDataDir, safeStorage);
    academicStore = createAcademicStore(path.join(userDataDir, 'academic-db.json'));
    telegramVault = createTelegramVault(path.join(userDataDir, 'telegram-vault.json'), safeStorage);

    reminderEngine = createReminderEngine({
      store: academicStore,
      flashcardsStore,
      telegramVault,
      onDesktopNotify: (alert) => {
        try {
          if (Notification && Notification.isSupported()) {
            const n = new Notification({ title: alert.title, body: alert.body });
            n.on('click', () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.show();
                mainWindow.focus();
                if (alert && alert.category === 'flashcards_due') {
                  sendToShell('shortcut:triggered', { actionId: 'openFlashcards' });
                } else {
                  setAppMode('planner');
                }
              }
            });
            n.show();
          }
        } catch {
          // Ignore notification errors
        }
      },
      onInAppNotify: (alert) => {
        sendToShell('planner:alert', alert);
        sendToShell('app:toast', { message: `${alert.title}: ${alert.body}`, type: alert.urgent ? 'warning' : 'info' });
      },
    });
    reminderEngine.start(60000);

    selectorConfigManager = createSelectorConfigManager({
      userDataDir,
      remoteUrl: currentSettings.remoteSelectorUrl || undefined,
    });
    // Non-blocking background refresh on startup (falls back to bundled/cache if offline)
    selectorConfigManager.refresh().catch(() => {});

    syncOrchestrator = createSyncOrchestrator({
      selectorConfigManager,
      createHiddenWindow: () =>
        new BrowserWindow({
          width: 1200,
          height: 820,
          show: false,
          title: 'MyBK Đồng bộ tự động',
          webPreferences: {
            partition: SESSION_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        }),
      loadSsoCredentials: () => (credentialVault ? credentialVault.loadCredentials() : null),
      buildAutoLoginScript: buildSsoAutofillScript,
      buildLmsRedirectScript: buildLmsSsoRedirectScript,
      buildMyBkLoginScript: buildMyBkLoginClickScript,
      academicStore,
      portalSync,
      plannerAi,
      aiKeyVault,
      onProgress: (progress) => {
        sendToShell('planner:sync-progress', progress);
      },
    });

    configureSessionDownloads();
    registerIpcHandlers();
    createSystemTray();
    createMainWindow();

    // Background update check 5s after launch
    setTimeout(async () => {
      try {
        const res = await checkForUpdates({ currentVersion: app.getVersion() });
        if (res && res.ok && res.hasUpdate) {
          latestUpdateInfo = res;
          sendToShell('updater:status', { state: 'available', info: res });
        }
      } catch {
        // Non-fatal offline/network error
      }
    }, 5000);

    // Optional background quick auto-sync on startup (>6h since last sync)
    setTimeout(async () => {
      try {
        if (!academicStore || !syncOrchestrator || syncOrchestrator.isRunning()) return;
        const st = academicStore.getState();
        if (!st.learningProfile || !st.learningProfile.autoSyncOnStartup) return;
        const creds = credentialVault ? credentialVault.loadCredentials() : null;
        if (!creds || !creds.username) return;
        const lastMs = st.lastSyncAllAt ? new Date(st.lastSyncAllAt).getTime() : 0;
        const sixHoursMs = 6 * 60 * 60 * 1000;
        if (lastMs && Date.now() - lastMs < sixHoursMs) return;
        await syncOrchestrator.syncAll({ mode: 'quick' });
        broadcastPlannerUpdated();
        if (reminderEngine) reminderEngine.checkNow().catch(() => {});
      } catch {
        // Non-fatal background startup sync
      }
    }, 7000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      } else if (mainWindow) {
        mainWindow.show();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
