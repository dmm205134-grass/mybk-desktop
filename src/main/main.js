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
} = require('electron');

const { createSettingsStore } = require('./settings');
const { createCredentialVault } = require('./credentials');
const {
  PORTALS,
  getPortalById,
  isHcmutUrl,
  isSsoUrl,
  isLmsLoginUrl,
  matchPortalIdForUrl,
} = require('./portals');
const { getThemeCss } = require('./themes');
const {
  buildSsoAutofillScript,
  buildLmsSsoRedirectScript,
  buildMyBkLoginClickScript,
} = require('./sso-autofill');
const { buildWebInteractionsScript } = require('./interactions');

const SESSION_PARTITION = 'persist:mybk-session';
const TITLEBAR_HEIGHT = 46; // 44px titlebar + 2px loading bar
const SIDEBAR_EXPANDED_WIDTH = 204;
const SIDEBAR_COLLAPSED_WIDTH = 64;
const SSO_COOLDOWN_MS = 15000;

let mainWindow = null;
let settingsStore = null;
let credentialVault = null;
let currentSettings = null;
let activePortalId = 'lms';
let isModalOpen = false;
let isTransitioning = false;
let portalRevealTimer = null;

/** @type {Map<string, { view: WebContentsView, cssKey: string | null, lastSsoAttemptAt: number }>} */
const portalViews = new Map();

function sendToShell(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function getContentBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { x: SIDEBAR_EXPANDED_WIDTH, y: TITLEBAR_HEIGHT, width: 1000, height: 700 };
  }
  const [width, height] = mainWindow.getContentSize();
  const sidebarW = currentSettings.sidebarHidden
    ? 0
    : currentSettings.sidebarCollapsed
      ? SIDEBAR_COLLAPSED_WIDTH
      : SIDEBAR_EXPANDED_WIDTH;
  return {
    x: sidebarW,
    y: TITLEBAR_HEIGHT,
    width: Math.max(0, width - sidebarW),
    height: Math.max(0, height - TITLEBAR_HEIGHT),
  };
}

function layoutActiveView() {
  const entry = portalViews.get(activePortalId);
  if (!entry) return;
  if (isModalOpen || isTransitioning) {
    entry.view.setVisible(false);
    return;
  }
  entry.view.setBounds(getContentBounds());
  entry.view.setVisible(true);
}

function emitPortalState(portalId) {
  if (portalId !== activePortalId) return;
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

  if (entry.cssKey) {
    try {
      await wc.removeInsertedCSS(entry.cssKey);
    } catch {
      // Ignore if page navigated away
    }
    entry.cssKey = null;
  }

  const css = getThemeCss(currentSettings.theme, wc.getURL());
  if (css) {
    try {
      entry.cssKey = await wc.insertCSS(css);
    } catch {
      // Page might still be initializing
    }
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
}

function applyZoomToAllViews() {
  for (const entry of portalViews.values()) {
    if (!entry.view.webContents.isDestroyed()) {
      entry.view.webContents.setZoomFactor(currentSettings.zoomFactor);
    }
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

  // 1. BKeL / Moodle login page -> click "Tài khoản HCMUT" (separate cooldown from CAS SSO!)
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

  // 2. HCMUT CAS SSO login page -> auto-fill & submit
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

  // 3. MyBK portal home -> if a visible "Đăng nhập" link exists, click it once to kick off SSO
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

  // User is on a logged-in non-SSO page -> clear SSO submit cooldown for future expirations
  entry.lastSsoSubmitAt = 0;
}

function toggleSidebarHidden() {
  currentSettings = settingsStore.save({ sidebarHidden: !currentSettings.sidebarHidden });
  layoutActiveView();
  sendToShell('settings:sidebar-changed', {
    sidebarHidden: currentSettings.sidebarHidden,
    sidebarCollapsed: currentSettings.sidebarCollapsed,
  });
}

function handleKeyboardShortcut(event, input) {
  if (input.type !== 'keyDown') return;

  const ctrl = input.control || input.meta;
  if (ctrl && !input.alt && !input.shift) {
    if (input.key === '1') { event.preventDefault(); switchPortal('lms'); return; }
    if (input.key === '2') { event.preventDefault(); switchPortal('stinfo'); return; }
    if (input.key === '3') { event.preventDefault(); switchPortal('dkmh'); return; }
    if (input.key === '4') { event.preventDefault(); switchPortal('mybk'); return; }
    if (input.key === '5') { event.preventDefault(); switchPortal('bkpay'); return; }
    if (input.key.toLowerCase() === 'b') {
      event.preventDefault();
      toggleSidebarHidden();
      return;
    }
    if (input.key.toLowerCase() === 'r') {
      event.preventDefault();
      const entry = portalViews.get(activePortalId);
      if (entry && !entry.view.webContents.isDestroyed()) entry.view.webContents.reload();
      return;
    }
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

  if (ctrl && input.shift && input.key.toLowerCase() === 't') {
    event.preventDefault();
    const order = ['dark', 'light', 'original'];
    const next = order[(order.indexOf(currentSettings.theme) + 1) % order.length];
    currentSettings = settingsStore.save({ theme: next });
    applyThemeToAllViews();
    sendToShell('settings:theme-changed', { theme: next });
    return;
  }

  if (input.alt && !ctrl) {
    const entry = portalViews.get(activePortalId);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    if (input.key === 'ArrowLeft') {
      event.preventDefault();
      if (entry.view.webContents.canGoBack()) entry.view.webContents.goBack();
    } else if (input.key === 'ArrowRight') {
      event.preventDefault();
      if (entry.view.webContents.canGoForward()) entry.view.webContents.goForward();
    }
  }
}

function getOrCreatePortalView(portalId) {
  if (portalViews.has(portalId)) {
    return portalViews.get(portalId);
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
    cssKey: null,
    lastSsoSubmitAt: 0,
    lastLmsRedirectAt: 0,
    lastMyBkLoginAt: 0,
  };
  portalViews.set(portalId, entry);

  mainWindow.contentView.addChildView(view);
  view.setVisible(false);

  const wc = view.webContents;
  wc.setZoomFactor(currentSettings.zoomFactor);

  wc.on('before-input-event', handleKeyboardShortcut);

  wc.setWindowOpenHandler(({ url }) => {
    if (isHcmutUrl(url)) {
      const targetPortal = matchPortalIdForUrl(url);
      if (targetPortal && targetPortal !== portalId) {
        switchPortal(targetPortal, url);
      } else {
        wc.loadURL(url);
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

  wc.on('dom-ready', async () => {
    await applyThemeToEntry(entry);
    emitPortalState(portalId);
  });

  wc.on('did-finish-load', async () => {
    await applyThemeToEntry(entry);
    await maybeHandleSso(portalId, entry);
    emitPortalState(portalId);
  });

  wc.loadURL(portal.url);
  return entry;
}

function switchPortal(portalId, overrideUrl = null) {
  const portal = getPortalById(portalId);
  const wasNewView = !portalViews.has(portal.id);
  activePortalId = portal.id;
  currentSettings = settingsStore.save({ lastTab: portal.id });

  if (portalRevealTimer) {
    clearTimeout(portalRevealTimer);
    portalRevealTimer = null;
  }

  // Temporarily hide WebContentsViews so the Liquid Glass motion stage plays cleanly
  isTransitioning = true;
  for (const entry of portalViews.values()) {
    entry.view.setVisible(false);
  }

  sendToShell('portal:transition', {
    id: portal.id,
    name: portal.name,
    description: portal.description,
  });

  const entry = getOrCreatePortalView(portal.id);
  if (overrideUrl) {
    entry.view.webContents.loadURL(overrideUrl);
  }

  const delayMs = wasNewView ? 420 : 260;
  portalRevealTimer = setTimeout(() => {
    portalRevealTimer = null;
    isTransitioning = false;
    layoutActiveView();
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
  return currentSettings;
}

function configureSessionDownloads() {
  const ses = session.fromPartition(SESSION_PARTITION);
  ses.on('will-download', (_event, item) => {
    const filename = item.getFilename();
    sendToShell('app:toast', {
      message: `Đang tải xuống: ${filename}`,
      type: 'info',
    });
    item.once('done', (_e, state) => {
      if (state === 'completed') {
        sendToShell('app:toast', {
          message: `Đã tải xong: ${filename}`,
          type: 'success',
        });
      }
    });
  });
}

function createMainWindow() {
  const bounds = currentSettings.windowBounds;
  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    minWidth: 900,
    minHeight: 620,
    frame: false,
    backgroundColor: currentSettings.theme === 'light' ? '#f1f5f9' : '#0b1120',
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

  mainWindow.on('resize', () => {
    layoutActiveView();
    if (!mainWindow.isMaximized()) {
      const [width, height] = mainWindow.getSize();
      currentSettings = settingsStore.save({ windowBounds: { width, height } });
    }
  });

  mainWindow.on('maximize', () => {
    layoutActiveView();
    sendToShell('window:state', { isMaximized: true });
  });
  mainWindow.on('unmaximize', () => {
    layoutActiveView();
    sendToShell('window:state', { isMaximized: false });
  });

  mainWindow.webContents.once('did-finish-load', () => {
    switchPortal(currentSettings.lastTab || 'mybk');
  });
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-initial-state', () => ({
    portals: PORTALS,
    activePortalId,
    settings: currentSettings,
    credentials: credentialVault.getStatus(),
  }));

  ipcMain.handle('portal:switch', (_event, portalId) => {
    switchPortal(portalId);
    return { activePortalId };
  });

  ipcMain.handle('nav:action', (_event, action) => {
    const entry = portalViews.get(activePortalId);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    const wc = entry.view.webContents;
    if (action === 'back' && wc.canGoBack()) wc.goBack();
    else if (action === 'forward' && wc.canGoForward()) wc.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'home') wc.loadURL(getPortalById(activePortalId).url);
  });

  ipcMain.handle('nav:open-external', () => {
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

  ipcMain.handle('settings:set-sidebar-collapsed', (_event, collapsed) => {
    currentSettings = settingsStore.save({ sidebarCollapsed: Boolean(collapsed) });
    layoutActiveView();
    return currentSettings;
  });

  ipcMain.handle('settings:set-sidebar-hidden', (_event, hidden) => {
    currentSettings = settingsStore.save({ sidebarHidden: Boolean(hidden) });
    layoutActiveView();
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
      if (activeEntry) {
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

  ipcMain.handle('ui:set-modal-open', (_event, open) => {
    isModalOpen = Boolean(open);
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

// Single instance lock so clicking the desktop icon focuses the open app
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const userDataDir = app.getPath('userData');
    settingsStore = createSettingsStore(userDataDir);
    credentialVault = createCredentialVault(userDataDir, safeStorage);
    currentSettings = settingsStore.load();
    activePortalId = currentSettings.lastTab || 'mybk';

    configureSessionDownloads();
    registerIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
