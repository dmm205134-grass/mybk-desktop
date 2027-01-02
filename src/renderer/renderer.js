const PORTAL_ICONS = {
  lms: '📚',
  stinfo: '📅',
  dkmh: '📝',
  mybk: '🏛️',
  bkpay: '💳',
};

const THEME_META = {
  dark: { icon: '🌙', label: 'Tối' },
  light: { icon: '☀️', label: 'Sáng' },
  original: { icon: '🌐', label: 'Gốc' },
};

const THEME_ORDER = ['dark', 'light', 'original'];
const NEON_COLORS = ['#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#22d3ee', '#fbbf24'];

let state = {
  portals: [],
  activePortalId: 'lms',
  activeMode: 'portal', // 'portal' | 'exam'
  settings: {
    theme: 'dark',
    darkPreset: 'vscode-agy',
    wallpaper: {
      enabled: false,
      source: '',
      posX: 50,
      posY: 50,
      zoom: 100,
      dim: 45,
      blur: 0,
      rotation: 0,
    },
    music: {
      mode: 'ambient',
      customUrl: '',
      volume: 18,
    },
    autoLogin: true,
    sidebarCollapsed: false,
    sidebarHidden: false,
    mybkExpanded: false,
    zoomFactor: 1.0,
  },
  credentials: {
    hasCredentials: false,
    username: '',
    encryptionAvailable: true,
  },
  aiKey: {
    hasApiKey: false,
  },
  keybindingDefinitions: [],
  activeSettingsCat: 'appearance',
  modalOpen: false,
  cmdPaletteOpen: false,
  popoverOpen: false,
  musicPlaying: false,
  musicDrawerOpen: false,
};

let examStudio = null;
let studyPlanner = null;
let studyToolsRef = null;
let copilotRef = null;
let ambientEngine = null;
let pendingAutoLandscape = false;
let recordingActionId = null;
let pendingBackupImport = null;

const el = {
  wallpaperLayer: document.getElementById('wallpaper-layer'),
  wallpaperImg: document.getElementById('wallpaper-img'),
  wallpaperScrim: document.getElementById('wallpaper-scrim'),
  auroraBg: document.getElementById('aurora-bg'),
  sidebar: document.getElementById('sidebar'),
  sidebarEdgeTrigger: document.getElementById('sidebar-edge-trigger'),
  btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
  mybkGroup: document.getElementById('mybk-group'),
  btnMyBkGroup: document.getElementById('btn-mybk-group'),
  mybkActiveSub: document.getElementById('mybk-active-sub'),
  btnExamMode: document.getElementById('btn-exam-mode'),
  btnPlannerMode: document.getElementById('btn-planner-mode'),
  portalNav: document.getElementById('portal-nav'),
  portalIndicator: document.getElementById('portal-indicator'),
  portalTransition: document.getElementById('portal-transition'),
  transitionIcon: document.getElementById('transition-icon'),
  transitionTitle: document.getElementById('transition-title'),
  transitionDesc: document.getElementById('transition-desc'),
  navControls: document.getElementById('nav-controls'),
  btnBack: document.getElementById('btn-back'),
  btnForward: document.getElementById('btn-forward'),
  btnReload: document.getElementById('btn-reload'),
  btnHome: document.getElementById('btn-home'),
  addressPill: document.getElementById('address-pill'),
  btnCmdPalette: document.getElementById('btn-cmd-palette'),
  cmdPaletteBackdrop: document.getElementById('cmd-palette-backdrop'),
  cmdPaletteInput: document.getElementById('cmd-palette-input'),
  cmdPaletteList: document.getElementById('cmd-palette-list'),
  btnMusicPrev: document.getElementById('btn-music-prev'),
  btnMusicToggle: document.getElementById('btn-music-toggle'),
  musicBtnLabel: document.getElementById('music-btn-label'),
  btnMusicNext: document.getElementById('btn-music-next'),
  miniMusicSeek: document.getElementById('mini-music-seek'),
  miniMusicTime: document.getElementById('mini-music-time'),
  btnMusicDrawer: document.getElementById('btn-music-drawer'),
  btnTheme: document.getElementById('btn-theme'),
  themeIcon: document.getElementById('theme-icon'),
  themeLabel: document.getElementById('theme-label'),
  btnExternal: document.getElementById('btn-external'),
  btnSettings: document.getElementById('btn-settings'),
  btnCollapse: document.getElementById('btn-collapse'),
  btnAuthStatus: document.getElementById('btn-auth-status'),
  authDot: document.getElementById('auth-dot'),
  authStatusText: document.getElementById('auth-status-text'),
  pageTitle: document.getElementById('page-title'),
  pageUrl: document.getElementById('page-url'),
  loadingBar: document.getElementById('loading-bar'),
  modal: document.getElementById('settings-modal'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  themeGrid: document.getElementById('theme-grid'),
  darkPresetGrid: document.getElementById('dark-preset-grid'),
  toggleWallpaper: document.getElementById('toggle-wallpaper'),
  btnPickWallpaper: document.getElementById('btn-pick-wallpaper'),
  inputWallpaperUrl: document.getElementById('input-wallpaper-url'),
  btnApplyWpUrl: document.getElementById('btn-apply-wp-url'),
  wpCropWrap: document.getElementById('wp-crop-wrap'),
  wpCropStage: document.getElementById('wp-crop-stage'),
  wpCropPreviewImg: document.getElementById('wp-crop-preview-img'),
  wpCropScrim: document.getElementById('wp-crop-scrim'),
  wpResBadge: document.getElementById('wp-res-badge'),
  wpZoom: document.getElementById('wp-zoom'),
  wpZoomVal: document.getElementById('wp-zoom-val'),
  wpDim: document.getElementById('wp-dim'),
  wpDimVal: document.getElementById('wp-dim-val'),
  wpBlur: document.getElementById('wp-blur'),
  wpBlurVal: document.getElementById('wp-blur-val'),
  btnWpRotLeft: document.getElementById('btn-wp-rot-left'),
  btnWpRotRight: document.getElementById('btn-wp-rot-right'),
  btnWpAutofit: document.getElementById('btn-wp-autofit'),
  btnWpClear: document.getElementById('btn-wp-clear'),
  musicSourceBadge: document.getElementById('music-source-badge'),
  btnMusicPlayModal: document.getElementById('btn-music-play-modal'),
  btnMusicOpenDrawer: document.getElementById('btn-music-open-drawer'),
  btnMusicDefault: document.getElementById('btn-music-default'),
  musicVolume: document.getElementById('music-volume'),
  musicVolumeVal: document.getElementById('music-volume-val'),
  inputMusicUrl: document.getElementById('input-music-url'),
  btnApplyMusicUrl: document.getElementById('btn-apply-music-url'),
  toggleAutoLogin: document.getElementById('toggle-autologin'),
  credentialsForm: document.getElementById('credentials-form'),
  inputUsername: document.getElementById('input-username'),
  inputPassword: document.getElementById('input-password'),
  btnTogglePass: document.getElementById('btn-toggle-pass'),
  btnClearCreds: document.getElementById('btn-clear-creds'),
  btnClearSession: document.getElementById('btn-clear-session'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnZoomIn: document.getElementById('btn-zoom-in'),
  btnZoomReset: document.getElementById('btn-zoom-reset'),
  zoomLabel: document.getElementById('zoom-label'),
  winMin: document.getElementById('win-min'),
  winMax: document.getElementById('win-max'),
  winClose: document.getElementById('win-close'),
  toastContainer: document.getElementById('toast-container'),
};

function syncModalOverlayState() {
  const anyOverlay = Boolean(state.modalOpen || state.cmdPaletteOpen || state.popoverOpen);
  return window.mybk.setModalOpen(anyOverlay);
}

function showToast(message, type = 'info') {
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = message;
  el.toastContainer.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transition = 'opacity 0.2s ease';
    setTimeout(() => node.remove(), 220);
  }, 3400);
}

function spawnNeonSparks(clientX, clientY, count = 8) {
  for (let i = 0; i < count; i++) {
    const spark = document.createElement('span');
    spark.className = 'neon-spark';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const dist = 22 + Math.random() * 28;
    const color = NEON_COLORS[i % NEON_COLORS.length];
    spark.style.left = `${clientX}px`;
    spark.style.top = `${clientY}px`;
    spark.style.background = color;
    spark.style.boxShadow = `0 0 10px ${color}`;
    spark.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
    spark.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`);
    document.body.appendChild(spark);
    setTimeout(() => spark.remove(), 540);
  }
}

function spawnGlassRipple(button, event) {
  const rect = button.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const cx = event ? event.clientX : rect.left + rect.width / 2;
  const cy = event ? event.clientY : rect.top + rect.height / 2;
  const x = cx - rect.left - size / 2;
  const y = cy - rect.top - size / 2;

  const ripple = document.createElement('span');
  ripple.className = 'glass-ripple';
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  button.appendChild(ripple);
  setTimeout(() => ripple.remove(), 580);

  spawnNeonSparks(cx, cy, 8);
}

function syncPortalIndicator() {
  const activeBtn = el.portalNav.querySelector(`.portal-item[data-portal-id="${state.activePortalId}"]`);
  if (
    !activeBtn ||
    state.settings.sidebarHidden ||
    !state.settings.mybkExpanded ||
    state.activeMode !== 'portal'
  ) {
    el.portalIndicator.classList.remove('visible');
    return;
  }
  el.portalIndicator.style.transform = `translateY(${activeBtn.offsetTop}px)`;
  el.portalIndicator.style.height = `${activeBtn.offsetHeight}px`;
  el.portalIndicator.classList.add('visible');
}

function playPortalTransition(portal) {
  if (!portal || !el.portalTransition) return;
  el.transitionIcon.textContent = PORTAL_ICONS[portal.id] || '🔗';
  el.transitionTitle.textContent = portal.name;
  el.transitionDesc.textContent = portal.description || 'Đang mở không gian làm việc...';

  el.portalTransition.classList.remove('animate');
  void el.portalTransition.offsetWidth;
  el.portalTransition.classList.add('animate');
}

function applyMyBkExpandedUI(expanded) {
  state.settings.mybkExpanded = Boolean(expanded);
  el.mybkGroup.classList.toggle('expanded', state.settings.mybkExpanded);
  setTimeout(syncPortalIndicator, 120);
}

function applyModeUI(mode) {
  state.activeMode = mode === 'exam' ? 'exam' : (mode === 'planner' ? 'planner' : 'portal');
  const isExam = state.activeMode === 'exam';
  const isPlanner = state.activeMode === 'planner';
  const isPortal = state.activeMode === 'portal';

  el.btnExamMode.classList.toggle('active', isExam);
  if (el.btnPlannerMode) el.btnPlannerMode.classList.toggle('active', isPlanner);
  el.btnMyBkGroup.classList.toggle('active', isPortal);
  el.navControls.style.opacity = isPortal ? '1' : '0.35';
  el.navControls.style.pointerEvents = isPortal ? 'auto' : 'none';
  el.btnExternal.style.display = isPortal ? 'inline-flex' : 'none';
  el.portalTransition.classList.toggle('hidden', !isPortal);

  if (isExam) {
    el.pageTitle.textContent = 'Phòng Thi Thử AI';
    el.pageUrl.textContent = '';
    el.loadingBar.classList.remove('active');
  } else if (isPlanner) {
    el.pageTitle.textContent = 'Lộ trình & ĐKMH';
    el.pageUrl.textContent = '';
    el.loadingBar.classList.remove('active');
  }

  if (examStudio) {
    examStudio.setVisible(isExam);
  }
  if (studyPlanner) {
    studyPlanner.setVisible(isPlanner);
  }
  requestAnimationFrame(syncPortalIndicator);
}

function updateActivePortalUI(portalId, shouldPulse = false) {
  state.activePortalId = portalId;
  const activePortal = state.portals.find((p) => p.id === portalId);
  if (activePortal && el.mybkActiveSub) {
    el.mybkActiveSub.textContent = activePortal.name;
  }

  for (const btn of el.portalNav.querySelectorAll('.portal-item')) {
    const isActive = btn.dataset.portalId === portalId;
    btn.classList.toggle('active', isActive);
    if (isActive && shouldPulse) {
      btn.classList.remove('pulse');
      void btn.offsetWidth;
      btn.classList.add('pulse');
    }
  }
  requestAnimationFrame(syncPortalIndicator);
}

function renderPortalsOnce() {
  el.portalNav.innerHTML = '';
  state.portals.forEach((portal, index) => {
    const btn = document.createElement('button');
    btn.className = `portal-item${portal.id === state.activePortalId ? ' active' : ''}`;
    btn.dataset.portalId = portal.id;
    btn.style.setProperty('--idx', String(index));
    btn.title = `${portal.name} (${portal.shortcut})`;
    btn.innerHTML = `
      <span class="portal-icon">${PORTAL_ICONS[portal.id] || '🔗'}</span>
      <span class="portal-meta">
        <span class="portal-name">${portal.name}</span>
      </span>
    `;
    btn.addEventListener('click', (event) => {
      spawnGlassRipple(btn, event);
      if (state.modalOpen) closeSettingsModal();
      applyModeUI('portal');
      updateActivePortalUI(portal.id, true);
      playPortalTransition(portal);
      window.mybk.switchPortal(portal.id);
    });
    el.portalNav.appendChild(btn);
  });
  requestAnimationFrame(syncPortalIndicator);
}

function applyThemeUI(theme) {
  state.settings.theme = theme;
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
  const meta = THEME_META[theme] || THEME_META.dark;
  el.themeIcon.textContent = meta.icon;
  el.themeLabel.textContent = meta.label;

  for (const btn of el.themeGrid.querySelectorAll('.theme-option')) {
    btn.classList.toggle('active', btn.dataset.themeValue === theme);
  }
}

function applyDarkPresetUI(preset) {
  state.settings.darkPreset = preset || 'vscode-agy';
  document.documentElement.setAttribute('data-dark-preset', state.settings.darkPreset);
  if (el.darkPresetGrid) {
    for (const btn of el.darkPresetGrid.querySelectorAll('.preset-option')) {
      btn.classList.toggle('active', btn.dataset.presetValue === state.settings.darkPreset);
    }
  }
}

function updateWallpaperResBadge(imgEl, rotation) {
  if (!el.wpResBadge || !imgEl || !imgEl.naturalWidth) return;
  const isSideways = rotation === 90 || rotation === 270;
  const w = isSideways ? imgEl.naturalHeight : imgEl.naturalWidth;
  const h = isSideways ? imgEl.naturalWidth : imgEl.naturalHeight;
  const maxDim = Math.max(w, h);
  const tier = maxDim >= 3800 ? ' · 4K' : maxDim >= 2500 ? ' · 2K' : maxDim >= 1900 ? ' · FHD' : '';
  const rotLabel = rotation ? ` · ${rotation}°` : '';
  el.wpResBadge.textContent = `${w}×${h}${tier}${rotLabel}`;
  el.wpResBadge.classList.remove('hidden');
}

function applyWallpaperUI(wp) {
  const safeWp = {
    enabled: false,
    source: '',
    posX: 50,
    posY: 50,
    zoom: 100,
    dim: 45,
    blur: 0,
    rotation: 0,
    ...(wp || {}),
  };
  safeWp.rotation = (((Math.round(Number(safeWp.rotation || 0) / 90) * 90) % 360) + 360) % 360;
  state.settings.wallpaper = safeWp;

  const isActive = Boolean(safeWp.enabled && safeWp.source);
  const isSideways = safeWp.rotation === 90 || safeWp.rotation === 270;
  if (el.wallpaperLayer) {
    el.wallpaperLayer.classList.toggle('hidden', !isActive);
  }
  if (el.auroraBg) {
    el.auroraBg.classList.toggle('hidden', isActive);
  }

  const objPos = `${safeWp.posX}% ${safeWp.posY}%`;
  const transformStr = `translate(-50%, -50%) rotate(${safeWp.rotation}deg) scale(${(safeWp.zoom / 100).toFixed(2)})`;
  const blurFilter = safeWp.blur > 0 ? `blur(${safeWp.blur}px)` : 'none';
  const scrimBg = `rgba(8, 10, 15, ${(safeWp.dim / 100).toFixed(2)})`;

  if (isActive && el.wallpaperImg) {
    if (el.wallpaperImg.src !== safeWp.source) {
      el.wallpaperImg.src = safeWp.source;
    }
    el.wallpaperImg.classList.toggle('rotated-90', isSideways);
    el.wallpaperImg.style.objectPosition = objPos;
    el.wallpaperImg.style.transform = transformStr;
    el.wallpaperImg.style.filter = blurFilter;
    if (el.wallpaperScrim) el.wallpaperScrim.style.background = scrimBg;
  }

  // Sync Settings modal controls
  if (el.toggleWallpaper) el.toggleWallpaper.checked = isActive;
  if (el.inputWallpaperUrl && /^https?:\/\//i.test(safeWp.source)) {
    el.inputWallpaperUrl.value = safeWp.source;
  }
  if (el.wpCropWrap) {
    el.wpCropWrap.classList.toggle('hidden', !safeWp.source);
  }
  if (safeWp.source && el.wpCropPreviewImg) {
    if (el.wpCropPreviewImg.src !== safeWp.source) {
      el.wpCropPreviewImg.src = safeWp.source;
    }
    el.wpCropPreviewImg.classList.toggle('rotated-90', isSideways);
    el.wpCropPreviewImg.style.objectPosition = objPos;
    el.wpCropPreviewImg.style.transform = transformStr;
    el.wpCropPreviewImg.style.filter = blurFilter;
    if (el.wpCropScrim) el.wpCropScrim.style.background = scrimBg;
    if (el.wpCropPreviewImg.complete && el.wpCropPreviewImg.naturalWidth) {
      updateWallpaperResBadge(el.wpCropPreviewImg, safeWp.rotation);
    }
  } else if (el.wpResBadge) {
    el.wpResBadge.classList.add('hidden');
  }

  if (el.wpZoom) el.wpZoom.value = String(safeWp.zoom);
  if (el.wpZoomVal) el.wpZoomVal.textContent = `${safeWp.zoom}%`;
  if (el.wpDim) el.wpDim.value = String(safeWp.dim);
  if (el.wpDimVal) el.wpDimVal.textContent = `${safeWp.dim}%`;
  if (el.wpBlur) el.wpBlur.value = String(safeWp.blur);
  if (el.wpBlurVal) el.wpBlurVal.textContent = `${safeWp.blur}px`;
}

function getMusicSourceLabel(music) {
  if (!music || music.mode !== 'custom' || !music.customUrl) return 'Lo-Fi Piano';
  const u = music.customUrl.toLowerCase();
  if (u.includes('spotify.com')) return 'Spotify';
  if (u.includes('music.youtube.com')) return 'YouTube Music';
  return 'YouTube';
}

function applyMusicUI(music) {
  const safe = {
    mode: 'ambient',
    customUrl: '',
    volume: 18,
    ...(music || {}),
  };
  state.settings.music = safe;

  const isCustom = safe.mode === 'custom' && Boolean(safe.customUrl);
  const label = getMusicSourceLabel(safe);

  if (el.musicSourceBadge) el.musicSourceBadge.textContent = label;
  if (el.musicVolume) el.musicVolume.value = String(safe.volume);
  if (el.musicVolumeVal) el.musicVolumeVal.textContent = `${safe.volume}%`;
  if (el.inputMusicUrl && document.activeElement !== el.inputMusicUrl) {
    el.inputMusicUrl.value = safe.customUrl || '';
  }
  if (el.btnMusicDrawer) {
    el.btnMusicDrawer.classList.toggle('hidden', !isCustom);
    el.btnMusicDrawer.classList.toggle('active', state.musicDrawerOpen);
  }
  if (el.btnMusicOpenDrawer) {
    el.btnMusicOpenDrawer.classList.toggle('hidden', !isCustom);
    el.btnMusicOpenDrawer.textContent = state.musicDrawerOpen ? 'Ẩn trình phát' : 'Mở trình phát';
  }
  if (el.btnMusicToggle) {
    el.btnMusicToggle.classList.toggle('playing', state.musicPlaying);
  }
  if (el.musicBtnLabel) {
    el.musicBtnLabel.textContent = state.musicPlaying ? label : 'Nhạc';
  }
  if (el.btnMusicPlayModal) {
    el.btnMusicPlayModal.textContent = state.musicPlaying ? '⏸ Tạm dừng' : '▶ Phát nhạc';
  }
  const liveMusicPill = document.getElementById('toolbox-live-music');
  if (liveMusicPill) {
    liveMusicPill.classList.toggle('hidden', !state.musicPlaying);
  }
}

async function toggleMusicPlayback() {
  const music = state.settings.music || { mode: 'ambient', customUrl: '', volume: 18 };
  const isCustom = music.mode === 'custom' && Boolean(music.customUrl);

  if (state.musicPlaying) {
    state.musicPlaying = false;
    if (ambientEngine) ambientEngine.stop();
    if (isCustom) {
      await window.mybk.controlMusic('play-pause');
      await window.mybk.setMusicMuted(true);
    }
    applyMusicUI(music);
    return;
  }

  state.musicPlaying = true;
  if (isCustom) {
    if (ambientEngine) ambientEngine.stop();
    await window.mybk.setMusicConfig(music);
    await window.mybk.setMusicMuted(false);
    await window.mybk.setMusicVolume(music.volume);
    await window.mybk.controlMusic('play-pause');
  } else {
    if (ambientEngine) {
      ambientEngine.setVolume(music.volume);
      ambientEngine.start();
    }
  }
  applyMusicUI(music);
}

const PORTAL_KEYBINDING_MAP = {
  lms: 'portalLms',
  stinfo: 'portalStinfo',
  dkmh: 'portalDkmh',
  mybk: 'portalMybk',
  bkpay: 'portalBkpay',
};

function getKeybinding(actionId, fallback = '') {
  const kb = state.settings && state.settings.keybindings;
  if (kb && typeof kb[actionId] === 'string' && kb[actionId].trim()) {
    return kb[actionId].trim();
  }
  return fallback;
}

function applyAiKeyUI(aiKey) {
  state.aiKey = aiKey || { hasApiKey: false };
  const badge = document.getElementById('settings-ai-key-status');
  const inp = document.getElementById('input-settings-ai-key');
  if (badge) {
    badge.textContent = state.aiKey.hasApiKey ? 'Đã lưu (DPAPI)' : 'Chưa lưu';
  }
  if (inp) {
    inp.placeholder = state.aiKey.hasApiKey
      ? '•••••••• (đã lưu mã hóa — nhập mới để thay thế)'
      : 'AIza...';
  }
}

function applySidebarUI(collapsed, hidden = state.settings.sidebarHidden) {
  state.settings.sidebarCollapsed = Boolean(collapsed);
  state.settings.sidebarHidden = Boolean(hidden);
  el.sidebar.classList.toggle('collapsed', state.settings.sidebarCollapsed);
  el.sidebar.classList.toggle('hidden', state.settings.sidebarHidden);
  if (el.sidebarEdgeTrigger) {
    el.sidebarEdgeTrigger.classList.toggle('active', state.settings.sidebarHidden);
  }
  const sbKey = getKeybinding('toggleSidebar', 'Ctrl+B');
  el.btnToggleSidebar.classList.toggle('active', !state.settings.sidebarHidden);
  el.btnToggleSidebar.title = state.settings.sidebarHidden
    ? `Hiện thanh bên (${sbKey})`
    : `Ẩn thanh bên (${sbKey})`;
  setTimeout(syncPortalIndicator, 180);
}

function syncDynamicShortcutHints() {
  const kb = (state.settings && state.settings.keybindings) || {};
  if (el.portalNav) {
    for (const [portalId, actionId] of Object.entries(PORTAL_KEYBINDING_MAP)) {
      const btn = el.portalNav.querySelector(`.portal-item[data-portal-id="${portalId}"]`);
      const sc = btn && btn.querySelector('.portal-shortcut');
      if (sc && kb[actionId]) sc.textContent = kb[actionId];
    }
  }
  if (el.btnExamMode) el.btnExamMode.title = `Thi thử AI (${getKeybinding('modeExam', 'Ctrl+6')})`;
  if (el.btnPlannerMode) el.btnPlannerMode.title = `Lộ trình & ĐKMH (${getKeybinding('modePlanner', 'Ctrl+7')})`;
  if (el.btnToggleSidebar) {
    const sbKey = getKeybinding('toggleSidebar', 'Ctrl+B');
    el.btnToggleSidebar.title = state.settings.sidebarHidden ? `Hiện thanh bên (${sbKey})` : `Ẩn thanh bên (${sbKey})`;
  }
  const btnSplit = document.getElementById('btn-split-toggle');
  if (btnSplit) btnSplit.title = `Chia đôi màn hình (${getKeybinding('toggleSplit', 'Ctrl+\\')})`;
  const btnFc = document.getElementById('btn-flashcards-open');
  if (btnFc) btnFc.title = `Flashcards SM-2 & Thống kê Pomodoro (${getKeybinding('openFlashcards', 'Alt+S')})`;
  if (el.btnTheme) el.btnTheme.title = `Đổi giao diện (${getKeybinding('cycleTheme', 'Ctrl+Shift+T')})`;
  if (el.btnReload) el.btnReload.title = `Tải lại (${getKeybinding('reloadPortal', 'Ctrl+R')})`;
  if (el.btnCmdPalette) {
    const k = getKeybinding('commandPalette', 'Ctrl+K');
    el.btnCmdPalette.textContent = k.replace('Ctrl+', '⌘');
    el.btnCmdPalette.title = `Mở Bảng lệnh nhanh (${k})`;
  }
  if (examStudio && typeof examStudio.setKeybindings === 'function') {
    examStudio.setKeybindings(kb);
  }
}

function setKeybindingError(message) {
  const banner = document.getElementById('keybinding-error-banner');
  if (!banner) return;
  if (!message) {
    banner.textContent = '';
    banner.classList.add('hidden');
  } else {
    banner.textContent = message;
    banner.classList.remove('hidden');
  }
}

async function stopKeyRecording(clearError = true) {
  const wasRecording = Boolean(recordingActionId);
  recordingActionId = null;
  if (clearError) setKeybindingError('');
  if (wasRecording && typeof window.mybk.setKeyRecording === 'function') {
    try {
      await window.mybk.setKeyRecording(false);
    } catch {
      // ignore
    }
  }
  renderKeybindingsEditor();
}

async function startKeyRecording(actionId) {
  if (recordingActionId === actionId) {
    await stopKeyRecording(true);
    return;
  }
  setKeybindingError('');
  recordingActionId = actionId;
  if (typeof window.mybk.setKeyRecording === 'function') {
    try {
      await window.mybk.setKeyRecording(true);
    } catch {
      // ignore
    }
  }
  renderKeybindingsEditor();
}

function renderKeybindingsEditor() {
  const container = document.getElementById('keybindings-list');
  if (!container) return;
  const defs = Array.isArray(state.keybindingDefinitions) ? state.keybindingDefinitions : [];
  const kb = (state.settings && state.settings.keybindings) || {};
  const searchEl = document.getElementById('settings-search-input');
  const q = normalizeSearchText(searchEl ? searchEl.value : '').trim();

  const grouped = new Map();
  for (const def of defs) {
    const cur = kb[def.id] || def.defaultKey;
    if (q) {
      const hay = normalizeSearchText(`${def.group} ${def.label} ${cur} ${def.defaultKey} phim tat shortcut keybinding`);
      if (!hay.includes(q)) continue;
    }
    if (!grouped.has(def.group)) grouped.set(def.group, []);
    grouped.get(def.group).push({ ...def, current: cur });
  }

  container.innerHTML = '';
  for (const [groupName, rows] of grouped.entries()) {
    const gTitle = document.createElement('div');
    gTitle.className = 'kb-group-title';
    gTitle.textContent = groupName;
    container.appendChild(gTitle);

    for (const row of rows) {
      const isRec = recordingActionId === row.id;
      const isMod = row.current !== row.defaultKey;
      const rowEl = document.createElement('div');
      rowEl.className = 'kb-row';

      const info = document.createElement('div');
      info.className = 'kb-row-info';
      const lbl = document.createElement('span');
      lbl.className = 'kb-row-label';
      lbl.textContent = row.label;
      info.appendChild(lbl);
      if (isMod) {
        const defNote = document.createElement('span');
        defNote.className = 'kb-row-default';
        defNote.textContent = `Mặc định: ${row.defaultKey}`;
        info.appendChild(defNote);
      }

      const actions = document.createElement('div');
      actions.className = 'kb-row-actions';
      const recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = `kb-record-btn${isRec ? ' recording' : ''}${isMod ? ' modified' : ''}`;
      recBtn.dataset.actionId = row.id;
      recBtn.textContent = isRec ? 'Nhấn phím… (Esc hủy)' : (row.current || 'Chưa gán');
      recBtn.addEventListener('click', () => startKeyRecording(row.id));
      actions.appendChild(recBtn);

      if (isMod && !isRec) {
        const resetOne = document.createElement('button');
        resetOne.type = 'button';
        resetOne.className = 'ghost-btn small-btn';
        resetOne.title = `Khôi phục mặc định (${row.defaultKey})`;
        resetOne.textContent = '↺';
        resetOne.addEventListener('click', async () => {
          const res = await window.mybk.setKeybinding(row.id, row.defaultKey);
          if (res && res.ok) {
            state.settings.keybindings = res.keybindings;
            setKeybindingError('');
            syncDynamicShortcutHints();
            renderKeybindingsEditor();
            showToast(`Đã khôi phục phím tắt: ${res.accelerator}`, 'info');
          } else {
            setKeybindingError((res && res.error) || 'Không thể khôi phục phím tắt.');
          }
        });
        actions.appendChild(resetOne);
      }

      rowEl.appendChild(info);
      rowEl.appendChild(actions);
      container.appendChild(rowEl);
    }
  }
}

function applySettingsFilter() {
  const searchEl = document.getElementById('settings-search-input');
  const q = normalizeSearchText(searchEl ? searchEl.value : '').trim();
  const sections = document.querySelectorAll('#settings-content-col [data-settings-section]');
  const emptyEl = document.getElementById('settings-search-empty');
  let visibleCount = 0;

  if (q) {
    renderKeybindingsEditor();
  }

  for (const sec of sections) {
    const cat = sec.dataset.settingsSection;
    if (!q) {
      const show = cat === state.activeSettingsCat;
      sec.classList.toggle('hidden', !show);
      if (show) visibleCount += 1;
    } else {
      const hay = normalizeSearchText(`${sec.dataset.keywords || ''} ${sec.textContent || ''}`);
      if (cat === 'keybindings') {
        const kbCount = document.querySelectorAll('#keybindings-list .kb-row').length;
        const showKb = kbCount > 0 || normalizeSearchText('phim tat shortcut keybinding').includes(q);
        sec.classList.toggle('hidden', !showKb);
        if (showKb) visibleCount += 1;
      } else {
        const match = hay.includes(q);
        sec.classList.toggle('hidden', !match);
        if (match) visibleCount += 1;
      }
    }
  }

  if (emptyEl) {
    emptyEl.classList.toggle('hidden', visibleCount > 0);
  }
}

function switchSettingsCategory(catId, { clearSearch = true } = {}) {
  const valid = ['appearance', 'account', 'keybindings', 'sync', 'study', 'data'];
  state.activeSettingsCat = valid.includes(catId) ? catId : 'appearance';
  if (clearSearch) {
    const searchEl = document.getElementById('settings-search-input');
    if (searchEl) searchEl.value = '';
  }
  document.querySelectorAll('#settings-cat-nav .settings-cat-btn').forEach((btn) => {
    const isAct = btn.dataset.settingsCat === state.activeSettingsCat;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });
  if (state.activeSettingsCat === 'keybindings') {
    renderKeybindingsEditor();
  } else if (recordingActionId) {
    stopKeyRecording(true);
  }
  applySettingsFilter();
  const contentCol = document.getElementById('settings-content-col');
  if (contentCol) contentCol.scrollTop = 0;
}

async function handleKeyRecorderKeyDown(e) {
  if (!recordingActionId) return;
  e.preventDefault();
  e.stopPropagation();

  if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
    await stopKeyRecording(true);
    return;
  }

  const pureMods = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'Dead', 'Unidentified']);
  if (pureMods.has(e.key)) return;

  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  const keyTok = e.key === ' ' ? 'Space' : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  parts.push(keyTok);
  const candidate = parts.join('+');
  const targetAction = recordingActionId;

  const res = await window.mybk.setKeybinding(targetAction, candidate);
  if (!res || !res.ok) {
    const errMsg = (res && res.error) || 'Tổ hợp phím không hợp lệ.';
    setKeybindingError(errMsg);
    showToast(errMsg, 'warning');
    await stopKeyRecording(false);
    return;
  }

  state.settings.keybindings = res.keybindings;
  setKeybindingError('');
  await stopKeyRecording(true);
  syncDynamicShortcutHints();
  if (state.cmdPaletteOpen) renderCommandPaletteList();
  showToast(`Đã gán phím tắt ${res.accelerator}`, 'success');
}

function applyZoomUI(zoomFactor) {
  state.settings.zoomFactor = zoomFactor;
  el.zoomLabel.textContent = `${Math.round(zoomFactor * 100)}%`;
}

function applyCredentialUI(creds) {
  state.credentials = creds;
  const ready = Boolean(creds.hasCredentials && state.settings.autoLogin);
  el.authDot.classList.toggle('ready', ready);
  if (creds.hasCredentials) {
    el.authStatusText.textContent = state.settings.autoLogin
      ? `SSO: ${creds.username}`
      : 'SSO đã lưu (tắt)';
    el.inputUsername.value = creds.username || '';
    el.inputPassword.placeholder = '•••••••• (đã lưu mã hóa — nhập mới để đổi)';
  } else {
    el.authStatusText.textContent = 'Chưa lưu SSO';
    el.inputPassword.placeholder = 'Nhập mật khẩu SSO của bạn';
  }
}

async function openSettingsModal(initialCat = null) {
  if (state.cmdPaletteOpen) await closeCommandPalette();
  if (studyToolsRef) studyToolsRef.closePopovers();
  state.modalOpen = true;
  if (initialCat) {
    switchSettingsCategory(initialCat, { clearSearch: true });
  } else {
    switchSettingsCategory(state.activeSettingsCat || 'appearance', { clearSearch: false });
  }
  const pomoFocusEl = document.getElementById('settings-pomo-focus');
  const pomoBreakEl = document.getElementById('settings-pomo-break');
  if (pomoFocusEl && state.settings.pomodoro) pomoFocusEl.value = state.settings.pomodoro.focusMin || 25;
  if (pomoBreakEl && state.settings.pomodoro) pomoBreakEl.value = state.settings.pomodoro.breakMin || 5;
  el.modal.classList.remove('hidden');
  await syncModalOverlayState();
}

async function closeSettingsModal() {
  if (recordingActionId) await stopKeyRecording(true);
  state.modalOpen = false;
  pendingBackupImport = null;
  el.modal.classList.add('hidden');
  el.inputPassword.value = '';
  const aiInp = document.getElementById('input-settings-ai-key');
  if (aiInp) aiInp.value = '';
  const bakPwd = document.getElementById('input-backup-password');
  if (bakPwd) bakPwd.value = '';
  await syncModalOverlayState();
}

function bindEvents() {
  el.btnBack.addEventListener('click', () => window.mybk.navigateAction('back'));
  el.btnForward.addEventListener('click', () => window.mybk.navigateAction('forward'));
  el.btnReload.addEventListener('click', () => window.mybk.navigateAction('reload'));
  el.btnHome.addEventListener('click', () => window.mybk.navigateAction('home'));
  el.btnExternal.addEventListener('click', () => {
    if (studyTools && typeof studyTools.closePopovers === 'function') studyTools.closePopovers();
    window.mybk.openExternal();
  });
  const liveMusicPill = document.getElementById('toolbox-live-music');
  if (liveMusicPill) {
    liveMusicPill.addEventListener('click', (e) => {
      e.stopPropagation();
      const btnTb = document.getElementById('btn-toolbox-toggle');
      if (btnTb) btnTb.click();
    });
  }

  // Collapsible MyBK parent group button
  el.btnMyBkGroup.addEventListener('click', async (event) => {
    spawnGlassRipple(el.btnMyBkGroup, event);
    if (state.settings.sidebarCollapsed) {
      applySidebarUI(false, false);
      await window.mybk.setSidebarCollapsed(false);
      applyMyBkExpandedUI(true);
      await window.mybk.setMyBkExpanded(true);
    } else {
      const nextExpanded = !state.settings.mybkExpanded;
      applyMyBkExpandedUI(nextExpanded);
      await window.mybk.setMyBkExpanded(nextExpanded);
    }
    if (state.activeMode !== 'portal') {
      applyModeUI('portal');
      await window.mybk.setAppMode('portal');
    }
  });

  // Thi thử AI button
  el.btnExamMode.addEventListener('click', async (event) => {
    spawnGlassRipple(el.btnExamMode, event);
    if (state.modalOpen) await closeSettingsModal();
    applyModeUI('exam');
    await window.mybk.setAppMode('exam');
  });

  el.btnTheme.addEventListener('click', async () => {
    const idx = THEME_ORDER.indexOf(state.settings.theme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    const updated = await window.mybk.setTheme(next);
    applyThemeUI(updated.theme);
    showToast(`Đã chuyển giao diện: ${THEME_META[updated.theme].label}`, 'info');
  });

  el.btnSettings.addEventListener('click', () => {
    if (state.modalOpen) closeSettingsModal();
    else openSettingsModal();
  });

  el.btnAuthStatus.addEventListener('click', () => openSettingsModal('account'));
  el.btnCloseModal.addEventListener('click', closeSettingsModal);
  el.modal.addEventListener('click', (e) => {
    if (e.target === el.modal) closeSettingsModal();
  });

  let peekLeaveTimer = null;
  const openPeek = () => {
    if (!state.settings.sidebarHidden) return;
    if (peekLeaveTimer) {
      clearTimeout(peekLeaveTimer);
      peekLeaveTimer = null;
    }
    if (!el.sidebar.classList.contains('peeking')) {
      el.sidebar.classList.add('peeking');
      window.mybk.setSidebarPeek(true);
      setTimeout(syncPortalIndicator, 220);
    }
  };
  const scheduleClosePeek = () => {
    if (!state.settings.sidebarHidden) return;
    if (peekLeaveTimer) clearTimeout(peekLeaveTimer);
    peekLeaveTimer = setTimeout(() => {
      peekLeaveTimer = null;
      if (el.sidebar.classList.contains('peeking')) {
        el.sidebar.classList.remove('peeking');
        window.mybk.setSidebarPeek(false);
      }
    }, 280);
  };

  if (el.sidebarEdgeTrigger) {
    el.sidebarEdgeTrigger.addEventListener('mouseenter', openPeek);
    el.sidebarEdgeTrigger.addEventListener('mouseleave', scheduleClosePeek);
  }
  el.sidebar.addEventListener('mouseenter', () => {
    if (peekLeaveTimer) {
      clearTimeout(peekLeaveTimer);
      peekLeaveTimer = null;
    }
  });
  el.sidebar.addEventListener('mouseleave', scheduleClosePeek);

  el.btnToggleSidebar.addEventListener('click', async () => {
    if (peekLeaveTimer) clearTimeout(peekLeaveTimer);
    el.sidebar.classList.remove('peeking');
    const nextHidden = !state.settings.sidebarHidden;
    applySidebarUI(state.settings.sidebarCollapsed, nextHidden);
    await window.mybk.setSidebarHidden(nextHidden);
  });

  el.btnCollapse.addEventListener('click', async () => {
    const next = !state.settings.sidebarCollapsed;
    applySidebarUI(next, state.settings.sidebarHidden);
    await window.mybk.setSidebarCollapsed(next);
  });

  for (const btn of el.themeGrid.querySelectorAll('.theme-option')) {
    btn.addEventListener('click', async () => {
      const updated = await window.mybk.setTheme(btn.dataset.themeValue);
      applyThemeUI(updated.theme);
    });
  }

  // 3 Default Dark Presets
  if (el.darkPresetGrid) {
    for (const btn of el.darkPresetGrid.querySelectorAll('.preset-option')) {
      btn.addEventListener('click', async () => {
        const updated = await window.mybk.setDarkPreset(btn.dataset.presetValue);
        applyDarkPresetUI(updated.darkPreset);
        if (state.settings.wallpaper && state.settings.wallpaper.enabled) {
          const wpOff = await window.mybk.setWallpaper({ enabled: false });
          applyWallpaperUI(wpOff.wallpaper);
        }
        showToast('Đã đổi nền tối mặc định!', 'info');
      });
    }
  }

  // Custom Wallpaper & Interactive Crop Studio
  const saveWallpaperPatch = async (patch) => {
    const next = { ...state.settings.wallpaper, ...patch };
    applyWallpaperUI(next);
    const updated = await window.mybk.setWallpaper(next);
    applyWallpaperUI(updated.wallpaper);
  };

  if (el.toggleWallpaper) {
    el.toggleWallpaper.addEventListener('change', async () => {
      if (el.toggleWallpaper.checked && !state.settings.wallpaper.source) {
        el.toggleWallpaper.checked = false;
        showToast('Hãy chọn ảnh từ máy hoặc dán link ảnh trước nhé!', 'warning');
        return;
      }
      await saveWallpaperPatch({ enabled: el.toggleWallpaper.checked });
    });
  }

  if (el.wpCropPreviewImg) {
    el.wpCropPreviewImg.addEventListener('load', () => {
      const natW = el.wpCropPreviewImg.naturalWidth;
      const natH = el.wpCropPreviewImg.naturalHeight;
      if (!natW || !natH) return;
      if (pendingAutoLandscape) {
        pendingAutoLandscape = false;
        if (natH > natW && state.settings.wallpaper.rotation === 0) {
          saveWallpaperPatch({ rotation: 270, posX: 50, posY: 50 });
          showToast('Đã tự động xoay ngang (Landscape) cho ảnh dọc!', 'info');
          return;
        }
      }
      updateWallpaperResBadge(el.wpCropPreviewImg, state.settings.wallpaper.rotation);
    });
  }

  if (el.btnPickWallpaper) {
    el.btnPickWallpaper.addEventListener('click', async () => {
      const res = await window.mybk.pickWallpaperFile();
      if (!res.canceled && res.url) {
        if (el.inputWallpaperUrl) el.inputWallpaperUrl.value = '';
        pendingAutoLandscape = true;
        await saveWallpaperPatch({ enabled: true, source: res.url, posX: 50, posY: 50, zoom: 100, rotation: 0 });
        showToast(`Đã đặt ảnh nền: ${res.name}`, 'success');
      }
    });
  }

  if (el.btnApplyWpUrl) {
    el.btnApplyWpUrl.addEventListener('click', async () => {
      const url = (el.inputWallpaperUrl.value || '').trim();
      if (!/^https?:\/\/.+/i.test(url)) {
        showToast('Đường dẫn ảnh cần bắt đầu bằng https:// hoặc http://', 'warning');
        return;
      }
      pendingAutoLandscape = true;
      await saveWallpaperPatch({ enabled: true, source: url, posX: 50, posY: 50, zoom: 100, rotation: 0 });
      showToast('Đã áp dụng hình nền!', 'success');
    });
  }

  if (el.btnWpRotLeft) {
    el.btnWpRotLeft.addEventListener('click', () => {
      const nextRot = ((state.settings.wallpaper.rotation || 0) + 270) % 360;
      saveWallpaperPatch({ rotation: nextRot, posX: 50, posY: 50 });
    });
  }

  if (el.btnWpRotRight) {
    el.btnWpRotRight.addEventListener('click', () => {
      const nextRot = ((state.settings.wallpaper.rotation || 0) + 90) % 360;
      saveWallpaperPatch({ rotation: nextRot, posX: 50, posY: 50 });
    });
  }

  if (el.wpZoom) {
    el.wpZoom.addEventListener('input', () => {
      applyWallpaperUI({ ...state.settings.wallpaper, zoom: Number(el.wpZoom.value) });
    });
    el.wpZoom.addEventListener('change', () => saveWallpaperPatch({ zoom: Number(el.wpZoom.value) }));
  }

  if (el.wpDim) {
    el.wpDim.addEventListener('input', () => {
      applyWallpaperUI({ ...state.settings.wallpaper, dim: Number(el.wpDim.value) });
    });
    el.wpDim.addEventListener('change', () => saveWallpaperPatch({ dim: Number(el.wpDim.value) }));
  }

  if (el.wpBlur) {
    el.wpBlur.addEventListener('input', () => {
      applyWallpaperUI({ ...state.settings.wallpaper, blur: Number(el.wpBlur.value) });
    });
    el.wpBlur.addEventListener('change', () => saveWallpaperPatch({ blur: Number(el.wpBlur.value) }));
  }

  if (el.btnWpAutofit) {
    el.btnWpAutofit.addEventListener('click', () => {
      const img = el.wpCropPreviewImg;
      const isPortrait = img && img.naturalHeight > img.naturalWidth;
      saveWallpaperPatch({
        posX: 50,
        posY: 50,
        zoom: 100,
        rotation: isPortrait ? 270 : 0,
      });
    });
  }

  if (el.btnWpClear) {
    el.btnWpClear.addEventListener('click', async () => {
      if (el.inputWallpaperUrl) el.inputWallpaperUrl.value = '';
      pendingAutoLandscape = false;
      await saveWallpaperPatch({ enabled: false, source: '', posX: 50, posY: 50, zoom: 100, rotation: 0 });
    });
  }

  // Interactive Drag-to-Crop inside preview box (rotation-aware)
  if (el.wpCropStage) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originPosX = 50;
    let originPosY = 50;

    el.wpCropStage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !state.settings.wallpaper.source) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      originPosX = state.settings.wallpaper.posX;
      originPosY = state.settings.wallpaper.posY;
      el.wpCropStage.setPointerCapture(e.pointerId);
      el.wpCropStage.classList.add('dragging');
    });

    el.wpCropStage.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rect = el.wpCropStage.getBoundingClientRect();
      const sx = ((e.clientX - startX) / Math.max(1, rect.width)) * 100;
      const sy = ((e.clientY - startY) / Math.max(1, rect.height)) * 100;
      const rot = state.settings.wallpaper.rotation || 0;
      let dx = sx;
      let dy = sy;
      if (rot === 90) { dx = sy; dy = -sx; }
      else if (rot === 180) { dx = -sx; dy = -sy; }
      else if (rot === 270) { dx = -sy; dy = sx; }
      const posX = Math.round(Math.min(100, Math.max(0, originPosX - dx)));
      const posY = Math.round(Math.min(100, Math.max(0, originPosY - dy)));
      applyWallpaperUI({ ...state.settings.wallpaper, posX, posY });
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      el.wpCropStage.classList.remove('dragging');
      saveWallpaperPatch({
        posX: state.settings.wallpaper.posX,
        posY: state.settings.wallpaper.posY,
      });
    };
    el.wpCropStage.addEventListener('pointerup', endDrag);
    el.wpCropStage.addEventListener('pointercancel', endDrag);
  }

  const formatMusicTime = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  };

  let isSeekingMini = false;
  let lastAmbientTitle = '';
  const syncMiniSeekUI = (currentTime, duration, title) => {
    const dur = Math.max(1, Math.floor(Number(duration) || 180));
    const cur = Math.min(dur, Math.max(0, Math.floor(Number(currentTime) || 0)));
    if (el.miniMusicSeek && !isSeekingMini) {
      el.miniMusicSeek.max = String(dur);
      el.miniMusicSeek.value = String(cur);
    }
    if (el.miniMusicTime) {
      el.miniMusicTime.textContent = formatMusicTime(cur);
    }
    if (title && state.musicPlaying && el.musicBtnLabel) {
      const shortTitle = title.length > 14 ? `${title.slice(0, 13)}…` : title;
      el.musicBtnLabel.textContent = shortTitle;
    }
  };

  setInterval(() => {
    if (!state.musicPlaying) return;
    const isCustom = state.settings.music && state.settings.music.mode === 'custom' && state.settings.music.customUrl;
    if (!isCustom && ambientEngine) {
      const st = ambientEngine.getState();
      syncMiniSeekUI(st.currentTime, st.duration, st.playing ? st.title : '');
      if (st.title && st.title !== lastAmbientTitle) {
        lastAmbientTitle = st.title;
        if (el.musicSourceBadge) el.musicSourceBadge.textContent = st.title;
      }
    }
  }, 500);

  // Background Music Controls (Ambient Lo-Fi + Spotify / YouTube Music)
  if (el.btnMusicToggle) {
    el.btnMusicToggle.addEventListener('click', () => toggleMusicPlayback());
  }
  if (el.btnMusicPlayModal) {
    el.btnMusicPlayModal.addEventListener('click', () => toggleMusicPlayback());
  }
  if (el.btnMusicPrev) {
    el.btnMusicPrev.addEventListener('click', async () => {
      const isCustom = state.settings.music && state.settings.music.mode === 'custom' && state.settings.music.customUrl;
      if (isCustom) {
        await window.mybk.controlMusic('prev');
      } else if (ambientEngine) {
        ambientEngine.prevTrack();
        const st = ambientEngine.getState();
        lastAmbientTitle = st.title;
        syncMiniSeekUI(st.currentTime, st.duration, st.playing ? st.title : '');
        if (el.musicSourceBadge) el.musicSourceBadge.textContent = st.title;
      }
    });
  }
  if (el.btnMusicNext) {
    el.btnMusicNext.addEventListener('click', async () => {
      const isCustom = state.settings.music && state.settings.music.mode === 'custom' && state.settings.music.customUrl;
      if (isCustom) {
        await window.mybk.controlMusic('next');
      } else if (ambientEngine) {
        ambientEngine.nextTrack();
        const st = ambientEngine.getState();
        lastAmbientTitle = st.title;
        syncMiniSeekUI(st.currentTime, st.duration, st.playing ? st.title : '');
        if (el.musicSourceBadge) el.musicSourceBadge.textContent = st.title;
      }
    });
  }
  if (el.miniMusicSeek) {
    el.miniMusicSeek.addEventListener('pointerdown', () => { isSeekingMini = true; });
    el.miniMusicSeek.addEventListener('input', () => {
      if (el.miniMusicTime) el.miniMusicTime.textContent = formatMusicTime(el.miniMusicSeek.value);
    });
    el.miniMusicSeek.addEventListener('change', async () => {
      isSeekingMini = false;
      const sec = Number(el.miniMusicSeek.value);
      const isCustom = state.settings.music && state.settings.music.mode === 'custom' && state.settings.music.customUrl;
      if (isCustom) {
        await window.mybk.controlMusic('seek', sec);
      } else if (ambientEngine) {
        ambientEngine.seek(sec);
      }
    });
    const clearSeeking = () => { isSeekingMini = false; };
    window.addEventListener('pointerup', clearSeeking);
    window.addEventListener('pointercancel', clearSeeking);
  }

  window.mybk.onMusicState((st) => {
    const isCustom = state.settings.music && state.settings.music.mode === 'custom' && state.settings.music.customUrl;
    if (!isCustom || !st) return;
    if (st.hasMedia) {
      state.musicPlaying = Boolean(st.playing);
      if (el.btnMusicToggle) el.btnMusicToggle.classList.toggle('playing', state.musicPlaying);
      syncMiniSeekUI(st.currentTime, st.duration, st.title);
    }
  });

  const toggleMusicDrawer = async (forceState = null) => {
    const nextOpen = forceState !== null ? Boolean(forceState) : !state.musicDrawerOpen;
    state.musicDrawerOpen = nextOpen;
    if (nextOpen && state.modalOpen) {
      await closeSettingsModal();
    }
    await window.mybk.setMusicDrawer(nextOpen);
    applyMusicUI(state.settings.music);
  };

  if (el.btnMusicDrawer) {
    el.btnMusicDrawer.addEventListener('click', () => toggleMusicDrawer());
  }
  if (el.btnMusicOpenDrawer) {
    el.btnMusicOpenDrawer.addEventListener('click', () => toggleMusicDrawer());
  }

  if (el.musicVolume) {
    el.musicVolume.addEventListener('input', () => {
      const vol = Number(el.musicVolume.value);
      state.settings.music = { ...state.settings.music, volume: vol };
      if (el.musicVolumeVal) el.musicVolumeVal.textContent = `${vol}%`;
      if (ambientEngine) ambientEngine.setVolume(vol);
    });
    el.musicVolume.addEventListener('change', async () => {
      const vol = Number(el.musicVolume.value);
      const updated = await window.mybk.setMusicVolume(vol);
      applyMusicUI(updated.music);
    });
  }

  if (el.btnApplyMusicUrl) {
    el.btnApplyMusicUrl.addEventListener('click', async () => {
      const url = (el.inputMusicUrl.value || '').trim();
      if (!url) {
        showToast('Hãy dán link Spotify hoặc YouTube Music.', 'warning');
        return;
      }
      if (ambientEngine) ambientEngine.stop();
      const res = await window.mybk.setMusicConfig({
        mode: 'custom',
        customUrl: url,
        volume: state.settings.music ? state.settings.music.volume : 18,
      });
      if (!res.ok) {
        showToast(res.error || 'Link nhạc không hợp lệ.', 'error');
        return;
      }
      state.musicPlaying = true;
      applyMusicUI(res.settings.music);
      showToast(`Đã tải ${res.provider} (âm lượng ${res.settings.music.volume}%)`, 'success');
      await toggleMusicDrawer(true);
    });
  }

  if (el.btnMusicDefault) {
    el.btnMusicDefault.addEventListener('click', async () => {
      state.musicDrawerOpen = false;
      const res = await window.mybk.setMusicConfig({
        mode: 'ambient',
        customUrl: '',
        volume: state.settings.music ? state.settings.music.volume : 18,
      });
      if (res.ok) {
        applyMusicUI(res.settings.music);
        if (state.musicPlaying && ambientEngine) {
          ambientEngine.setVolume(res.settings.music.volume);
          ambientEngine.start();
        }
        showToast('Đã chuyển về nhạc nền Lo-Fi mặc định.', 'info');
      }
    });
  }

  el.toggleAutoLogin.addEventListener('change', async () => {
    const updated = await window.mybk.setAutoLogin(el.toggleAutoLogin.checked);
    state.settings.autoLogin = updated.autoLogin;
    applyCredentialUI(state.credentials);
    showToast(
      updated.autoLogin
        ? 'Đã bật tự động đăng nhập SSO.'
        : 'Đã tắt tự động đăng nhập SSO.',
      'info'
    );
  });

  el.btnTogglePass.addEventListener('click', () => {
    const isHidden = el.inputPassword.type === 'password';
    el.inputPassword.type = isHidden ? 'text' : 'password';
    el.btnTogglePass.textContent = isHidden ? 'Ẩn' : 'Hiện';
  });

  el.credentialsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = el.inputUsername.value.trim();
    const password = el.inputPassword.value;
    const res = await window.mybk.saveCredentials(username, password);
    if (res.ok) {
      el.inputPassword.value = '';
      applyCredentialUI(res.status);
      showToast('Đã mã hóa và lưu tài khoản SSO an toàn trên máy!', 'success');
    } else {
      showToast(res.error || 'Không thể lưu tài khoản.', 'error');
    }
  });

  el.btnClearCreds.addEventListener('click', async () => {
    const res = await window.mybk.clearCredentials();
    if (res.ok) {
      el.inputUsername.value = '';
      el.inputPassword.value = '';
      applyCredentialUI(res.status);
      showToast('Đã xóa tài khoản đã lưu khỏi máy.', 'info');
    }
  });

  el.btnClearSession.addEventListener('click', async () => {
    await window.mybk.clearSession();
    showToast('Đã xóa cookies & đăng xuất khỏi phiên hiện tại.', 'info');
  });

  el.btnZoomOut.addEventListener('click', async () => {
    const updated = await window.mybk.adjustZoom(-0.1);
    applyZoomUI(updated.zoomFactor);
  });
  el.btnZoomIn.addEventListener('click', async () => {
    const updated = await window.mybk.adjustZoom(0.1);
    applyZoomUI(updated.zoomFactor);
  });
  el.btnZoomReset.addEventListener('click', async () => {
    const updated = await window.mybk.adjustZoom(0);
    applyZoomUI(updated.zoomFactor);
  });

  el.winMin.addEventListener('click', () => window.mybk.windowControl('minimize'));
  el.winMax.addEventListener('click', () => window.mybk.windowControl('maximize'));
  el.winClose.addEventListener('click', () => window.mybk.windowControl('close'));

  window.addEventListener('resize', () => requestAnimationFrame(syncPortalIndicator));

  // rAF-throttled Liquid Glass specular cursor tracking (avoids layout thrashing at 120Hz+)
  let specularRaf = 0;
  let lastSpecularEvent = null;
  document.addEventListener('pointermove', (e) => {
    lastSpecularEvent = e;
    if (specularRaf) return;
    specularRaf = requestAnimationFrame(() => {
      specularRaf = 0;
      const ev = lastSpecularEvent;
      if (!ev || !ev.target || !ev.target.closest) return;
      const item = ev.target.closest('.portal-item, .group-toggle-btn, .exam-nav-btn, .theme-option, .pill-btn, .exam-card, .mcq-option');
      if (!item) return;
      const rect = item.getBoundingClientRect();
      item.style.setProperty('--mx', `${ev.clientX - rect.left}px`);
      item.style.setProperty('--my', `${ev.clientY - rect.top}px`);
    });
  }, { passive: true });

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const btn = e.target && e.target.closest
      ? e.target.closest('.icon-btn, .pill-btn, .theme-option, .primary-btn, .subject-tab, .mcq-option, .auth-status-btn, .collapse-btn')
      : null;
    if (btn && !btn.disabled) {
      spawnNeonSparks(e.clientX, e.clientY, 6);
    }
  }, { passive: true });

  // Address pill & Ctrl+K trigger for Command Palette
  if (el.btnCmdPalette) {
    el.btnCmdPalette.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCommandPalette();
    });
  }
  if (el.addressPill) {
    el.addressPill.addEventListener('click', () => {
      toggleCommandPalette();
    });
  }

  window.addEventListener('keydown', handleKeyRecorderKeyDown, true);

  window.addEventListener('keydown', (e) => {
    if (recordingActionId) return;
    if (e.key === 'Escape') {
      if (state.cmdPaletteOpen) {
        e.preventDefault();
        closeCommandPalette();
      } else if (state.modalOpen) {
        e.preventDefault();
        closeSettingsModal();
      } else if (studyToolsRef && studyToolsRef.closePopovers()) {
        e.preventDefault();
      } else if (examStudio && examStudio.closePanels()) {
        e.preventDefault();
      } else if (studyToolsRef) {
        studyToolsRef.toggleCalcPanel(false);
      }
    }
  });
}

// --- COMMAND PALETTE (Ctrl+K) ---
let cmdSelectedIndex = 0;
let cmdFilteredItems = [];

function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function buildCommandCatalog() {
  const openPortal = async (portalId) => {
    const portal = state.portals.find((p) => p.id === portalId);
    applyModeUI('portal');
    updateActivePortalUI(portalId, true);
    if (portal) playPortalTransition(portal);
    await window.mybk.switchPortal(portalId);
  };
  const openPlannerTab = async (tabId, panelKey = null) => {
    applyModeUI('planner');
    await window.mybk.setAppMode('planner');
    if (studyPlanner && typeof studyPlanner.openTab === 'function') {
      studyPlanner.openTab(tabId, panelKey);
    }
  };

  const items = [];
  for (const p of state.portals || []) {
    const kbId = PORTAL_KEYBINDING_MAP[p.id];
    items.push({
      id: `portal:${p.id}`,
      group: 'Cổng MyBK',
      icon: PORTAL_ICONS[p.id] || '🔗',
      title: p.name,
      subtitle: p.description || p.url,
      shortcut: kbId ? getKeybinding(kbId, p.shortcut || '') : (p.shortcut || ''),
      keywords: `${p.id} ${p.name} ${p.description || ''} mybk portal`,
      run: () => openPortal(p.id),
    });
  }

  items.push(
    {
      id: 'mode:exam',
      group: 'Không gian học tập',
      icon: '✨',
      title: 'Phòng Thi Thử AI',
      subtitle: 'Tải đề thi, làm bài bấm giờ & AI giải chi tiết',
      shortcut: getKeybinding('modeExam', 'Ctrl+6'),
      keywords: 'thi thu ai exam studio de thi',
      run: async () => {
        applyModeUI('exam');
        await window.mybk.setAppMode('exam');
      },
    },
    {
      id: 'planner:overview',
      group: 'Lộ trình & ĐKMH',
      icon: '🎓',
      title: 'Lộ trình & ĐKMH — Tổng quan',
      subtitle: 'Tiến độ tín chỉ, TKB tuần, Lịch thi & Deadline',
      shortcut: getKeybinding('modePlanner', 'Ctrl+7'),
      keywords: 'lo trinh tong quan overview lich thi deadline',
      run: () => openPlannerTab('overview'),
    },
    {
      id: 'planner:exams',
      group: 'Lộ trình & ĐKMH',
      icon: '📝',
      title: 'Lịch thi sắp tới (Google Calendar)',
      subtitle: 'Xem lịch thi gần ngày hôm nay theo dạng lịch tuần, phòng & giờ thi',
      shortcut: '',
      keywords: 'lich thi exam phong thi giua ky cuoi ky calendar',
      run: () => openPlannerTab('overview', 'exams'),
    },
    {
      id: 'planner:tkb',
      group: 'Lộ trình & ĐKMH',
      icon: '📅',
      title: 'Thời khóa biểu theo tuần (Google Calendar)',
      subtitle: 'Xem lịch học từng tuần & lọc môn đang học',
      shortcut: '',
      keywords: 'thoi khoa bieu tkb lich hoc tuan calendar',
      run: () => openPlannerTab('overview', 'schedule'),
    },
    {
      id: 'planner:coursehub',
      group: 'Lộ trình & ĐKMH',
      icon: '📚',
      title: 'Course Hub — Tài liệu BK-LMS theo chương',
      subtitle: 'Xem Accordion theo chương, tìm nhanh tài liệu, mở trên BK-LMS & hỏi AI',
      shortcut: '',
      keywords: 'course hub tai lieu lms chuong chapter accordion pdf',
      run: () => openPlannerTab('coursehub'),
    },
    {
      id: 'coursehub:scan',
      group: 'Lộ trình & ĐKMH',
      icon: '🔍',
      title: 'Quét & Xếp theo chương từ trang BK-LMS đang mở',
      subtitle: 'Đọc cấu trúc chương & tài liệu của môn đang mở trên BK-LMS',
      shortcut: '',
      keywords: 'quet chuong scan lms course organizer tai lieu',
      run: async () => {
        await openPlannerTab('coursehub');
        if (studyPlanner && typeof studyPlanner.scanCurrentLmsCourse === 'function') {
          await studyPlanner.scanCurrentLmsCourse();
        }
      },
    },
    {
      id: 'coursehub:scan-all-current',
      icon: '⚡',
      title: 'Course Hub: Đọc hết BK-LMS kỳ hiện tại',
      subtitle: 'Tự tìm mọi môn kỳ này trên BK-LMS, đọc sâu từng tệp & phân loại bằng AI',
      shortcut: '',
      keywords: 'doc het lms ky hien tai batch course hub ai phan loai',
      run: async () => {
        await openPlannerTab('coursehub');
        if (studyPlanner && typeof studyPlanner.scanAllCurrentLmsCourses === 'function') {
          await studyPlanner.scanAllCurrentLmsCourses();
        }
      },
    },
    {
      id: 'planner:roadmap',
      group: 'Lộ trình & ĐKMH',
      icon: '🗺️',
      title: 'Mindmap Lộ trình 132 TC (Liên kết TQ / SHT / KN)',
      subtitle: 'Sơ đồ Pan & Zoom theo 6 nhánh chuyên môn, soi chuỗi tiên quyết & kiểm tra tín chỉ',
      shortcut: '',
      keywords: 'ban do lo trinh roadmap map mindmap 132 tc tien quyet khuyen nghi song hanh',
      run: () => openPlannerTab('roadmap', 'map'),
    },
    {
      id: 'planner:roadmap-board',
      group: 'Lộ trình & ĐKMH',
      icon: '📋',
      title: 'Bảng Lộ trình kéo-thả & So sánh CTĐT mẫu',
      subtitle: 'Đối chiếu song song CTĐT mẫu cố định & kéo thả môn vào học kỳ chính / hè',
      shortcut: '',
      keywords: 'bang lo trinh roadmap board keo tha hoc ky he ctdt mau so sanh',
      run: () => openPlannerTab('roadmap', 'board'),
    },
    {
      id: 'planner:dkmh',
      group: 'Lộ trình & ĐKMH',
      icon: '🗓️',
      title: 'Xếp lịch ĐKMH thông minh',
      subtitle: 'Sinh phương án TKB không trùng & highlight trực tiếp trên trang ĐKMH',
      shortcut: '',
      keywords: 'dkmh dang ky mon hoc xep lich schedule',
      run: () => openPlannerTab('dkmh'),
    },
    {
      id: 'planner:reminders',
      group: 'Lộ trình & ĐKMH',
      icon: '🔔',
      title: 'Nhắc nhở & Đẩy thông báo điện thoại',
      subtitle: 'Cấu hình ntfy / Telegram, giờ yên lặng & nhắc lịch thi',
      shortcut: '',
      keywords: 'nhac nho reminder telegram ntfy thong bao',
      run: () => openPlannerTab('reminders'),
    },
    {
      id: 'sync:quick',
      group: 'Hành động nhanh',
      icon: '⚡',
      title: 'Đồng bộ nhanh MyBK (StInfo + LMS + ĐKMH)',
      subtitle: 'Cập nhật tiến độ môn, TKB tuần, lịch thi & deadline (~15 giây)',
      shortcut: '',
      keywords: 'dong bo nhanh sync quick mybk',
      run: async () => {
        await openPlannerTab('overview');
        if (studyPlanner && typeof studyPlanner.triggerSync === 'function') {
          studyPlanner.triggerSync('quick');
        }
      },
    },
    {
      id: 'sync:deep',
      group: 'Hành động nhanh',
      icon: '🧠',
      title: 'Đồng bộ sâu + AI phân tích từng môn LMS',
      subtitle: 'Quét sâu dữ liệu LMS và cập nhật tóm tắt học tập',
      shortcut: '',
      keywords: 'dong bo sau deep sync ai lms',
      run: async () => {
        await openPlannerTab('overview');
        if (studyPlanner && typeof studyPlanner.triggerSync === 'function') {
          studyPlanner.triggerSync('deep');
        }
      },
    },
    {
      id: 'tool:copilot',
      group: 'Công cụ học tập',
      icon: '✨',
      title: 'Bật / Tắt AI Copilot Side Drawer',
      subtitle: 'Khung chat AI song song trang web, hỗ trợ Markdown + KaTeX & lưu theo môn',
      shortcut: getKeybinding('toggleCopilot', 'Alt+A'),
      keywords: 'ai copilot chat tro ly gemini side drawer',
      run: () => copilotRef && copilotRef.toggle(),
    },
    {
      id: 'tool:ask-selection',
      group: 'Công cụ học tập',
      icon: '🔎',
      title: 'Hỏi AI về đoạn đang bôi đen (Highlight-to-Ask)',
      subtitle: 'Gửi đoạn văn bản đang chọn kèm ngữ cảnh trang sang AI Copilot',
      shortcut: getKeybinding('askSelection', 'Alt+Q'),
      keywords: 'highlight ask selection boi den hoi ai giai thich',
      run: () => copilotRef && copilotRef.askSelection('ask'),
    },
    {
      id: 'tool:split',
      group: 'Công cụ học tập',
      icon: '🧩',
      title: 'Bật / Tắt Chia đôi màn hình (Ghi chú / Cổng 2)',
      subtitle: 'Ghi chú Markdown + KaTeX + highlight.js + Mermaid song song bài giảng',
      shortcut: getKeybinding('toggleSplit', 'Ctrl+\\'),
      keywords: 'chia doi split view ghi chu notes mermaid verilog highlight',
      run: () => studyToolsRef && studyToolsRef.toggleSplit(),
    },
    {
      id: 'tool:flashcards',
      group: 'Công cụ học tập',
      icon: '🃏',
      title: 'Mở Hộp Flashcards Lặp lại Ngắt quãng (SM-2)',
      subtitle: 'Ôn tập thẻ từ câu sai Thi thử AI & Split Notes theo thuật toán SM-2',
      shortcut: getKeybinding('openFlashcards', 'Alt+S'),
      keywords: 'flashcards sm2 spaced repetition the ghi nho on tap',
      run: () => studyToolsRef && studyToolsRef.openFlashcardsModal('cards'),
    },
    {
      id: 'tool:pomo',
      group: 'Công cụ học tập',
      icon: '🍅',
      title: 'Bắt đầu / Tạm dừng Pomodoro',
      subtitle: 'Đồng hồ tập trung chuẩn thời gian thực theo từng môn học',
      shortcut: getKeybinding('togglePomodoro', 'Alt+T'),
      keywords: 'pomodoro hen gio tap trung focus',
      run: () => studyToolsRef && studyToolsRef.togglePomo(),
    },
    {
      id: 'tool:pomo-stats',
      group: 'Công cụ học tập',
      icon: '📊',
      title: 'Xem Thống kê Pomodoro theo môn (7 ngày)',
      subtitle: 'Biểu đồ thời gian học 7 ngày gần nhất, chuỗi ngày & tỷ trọng từng môn',
      shortcut: '',
      keywords: 'thong ke pomodoro stats tuan 7 ngay mon hoc streak',
      run: () => studyToolsRef && studyToolsRef.openFlashcardsModal('pomo'),
    },
    {
      id: 'tool:calc',
      group: 'Công cụ học tập',
      icon: '🧮',
      title: 'Mở / Đóng Máy tính khoa học & Lập trình',
      subtitle: 'Tính biểu thức, chuyển đổi BIN/OCT/DEC/HEX, Bitwise & IEEE-754',
      shortcut: getKeybinding('toggleCalculator', 'Alt+C'),
      keywords: 'may tinh calculator bitwise ieee754 nhap programmer',
      run: () => studyToolsRef && studyToolsRef.toggleCalcPanel(),
    },
    {
      id: 'tool:music',
      group: 'Công cụ học tập',
      icon: '🎵',
      title: 'Bật / Tắt Nhạc nền học bài',
      subtitle: 'Lo-Fi Piano hoặc playlist Spotify / YouTube Music',
      shortcut: '',
      keywords: 'nhac nen music lofi spotify youtube',
      run: () => toggleMusicPlayback(),
    },
    {
      id: 'theme:cycle',
      group: 'Giao diện & Cài đặt',
      icon: '🎨',
      title: 'Đổi giao diện (Tối / Sáng dịu / Bản gốc)',
      subtitle: 'Chuyển nhanh chế độ màu cho toàn bộ app & cổng MyBK',
      shortcut: getKeybinding('cycleTheme', 'Ctrl+Shift+T'),
      keywords: 'giao dien theme toi sang dark light',
      run: async () => {
        const idx = THEME_ORDER.indexOf(state.settings.theme);
        const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
        const updated = await window.mybk.setTheme(next);
        applyThemeUI(updated.theme);
        showToast(`Đã chuyển giao diện: ${THEME_META[updated.theme].label}`, 'info');
      },
    },
    {
      id: 'settings:keybindings',
      group: 'Giao diện & Cài đặt',
      icon: '⌨️',
      title: 'Tùy chỉnh Phím tắt (Keybindings)',
      subtitle: 'Ghi phím mới, kiểm tra xung đột & khôi phục mặc định',
      shortcut: '',
      keywords: 'phim tat keybinding shortcut tuy chinh recorder',
      run: () => openSettingsModal('keybindings'),
    },
    {
      id: 'app:settings',
      group: 'Giao diện & Cài đặt',
      icon: '⚙️',
      title: 'Mở Cài đặt (Hình nền 4K, SSO, Nhạc nền)',
      subtitle: 'Tuỳ chỉnh nền tối, hình nền, tự động đăng nhập & cập nhật',
      shortcut: '',
      keywords: 'cai dat settings hinh nen sso wallpaper',
      run: () => openSettingsModal(),
    },
    {
      id: 'backup:export',
      group: 'Dữ liệu & Sao lưu',
      icon: '💾',
      title: 'Xuất bản sao lưu dữ liệu (Backup)',
      subtitle: 'Lưu cài đặt, lộ trình, đề thi & ghi chú ra file .mybkbackup',
      shortcut: '',
      keywords: 'sao luu backup export xuat du lieu',
      run: () => handleBackupExport(),
    },
    {
      id: 'backup:import',
      group: 'Dữ liệu & Sao lưu',
      icon: '📥',
      title: 'Khôi phục dữ liệu từ bản sao lưu (Restore)',
      subtitle: 'Nhập file .mybkbackup có kiểm tra checksum và tự tạo .bak',
      shortcut: '',
      keywords: 'khoi phuc restore import nhap du lieu backup',
      run: () => handleBackupImport(),
    },
    {
      id: 'sync:refresh-selectors',
      group: 'Dữ liệu & Sao lưu',
      icon: '🧩',
      title: 'Cập nhật cấu hình CSS Selector đồng bộ từ xa',
      subtitle: 'Tải selector mới nhất cho BK-LMS, StInfo & ĐKMH không cần cập nhật .exe',
      shortcut: '',
      keywords: 'selector config dong bo sync remote cap nhat',
      run: () => handleRefreshSelectors(),
    }
  );
  return items;
}

function renderCommandPaletteList() {
  if (!el.cmdPaletteList) return;
  const q = normalizeSearchText(el.cmdPaletteInput ? el.cmdPaletteInput.value : '').trim();
  const catalog = buildCommandCatalog();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  cmdFilteredItems = catalog.filter((item) => {
    if (tokens.length === 0) return true;
    const hay = normalizeSearchText(`${item.group} ${item.title} ${item.subtitle} ${item.keywords}`);
    return tokens.every((tk) => hay.includes(tk));
  });

  if (cmdSelectedIndex >= cmdFilteredItems.length) cmdSelectedIndex = 0;

  if (cmdFilteredItems.length === 0) {
    el.cmdPaletteList.innerHTML = '<div class="cmd-empty">Không tìm thấy lệnh phù hợp.</div>';
    return;
  }

  let html = '';
  let lastGroup = '';
  cmdFilteredItems.forEach((item, idx) => {
    if (item.group !== lastGroup) {
      lastGroup = item.group;
      html += `<div class="cmd-group-label">${item.group}</div>`;
    }
    html += `
      <button type="button" class="cmd-item${idx === cmdSelectedIndex ? ' active' : ''}" data-cmd-idx="${idx}" role="option" aria-selected="${idx === cmdSelectedIndex}">
        <span class="cmd-item-icon">${item.icon}</span>
        <span class="cmd-item-text">
          <strong>${item.title}</strong>
          <small>${item.subtitle}</small>
        </span>
        ${item.shortcut ? `<kbd class="cmd-item-kbd">${item.shortcut}</kbd>` : ''}
      </button>
    `;
  });
  el.cmdPaletteList.innerHTML = html;

  const activeEl = el.cmdPaletteList.querySelector('.cmd-item.active');
  if (activeEl) {
    activeEl.scrollIntoView({ block: 'nearest' });
  }
}

async function openCommandPalette() {
  if (!el.cmdPaletteBackdrop) return;
  if (state.modalOpen) await closeSettingsModal();
  if (studyToolsRef) studyToolsRef.closePopovers();
  state.cmdPaletteOpen = true;
  cmdSelectedIndex = 0;
  el.cmdPaletteBackdrop.classList.remove('hidden');
  if (el.cmdPaletteInput) {
    el.cmdPaletteInput.value = '';
  }
  renderCommandPaletteList();
  await syncModalOverlayState();
  requestAnimationFrame(() => {
    if (el.cmdPaletteInput) el.cmdPaletteInput.focus();
  });
}

async function closeCommandPalette() {
  if (!state.cmdPaletteOpen) return;
  state.cmdPaletteOpen = false;
  if (el.cmdPaletteBackdrop) el.cmdPaletteBackdrop.classList.add('hidden');
  await syncModalOverlayState();
}

function toggleCommandPalette() {
  if (state.cmdPaletteOpen) closeCommandPalette();
  else openCommandPalette();
}

async function runCommandAt(idx) {
  const item = cmdFilteredItems[idx];
  if (!item) return;
  await closeCommandPalette();
  try {
    await item.run();
  } catch (err) {
    showToast((err && err.message) || 'Không thể thực thi lệnh.', 'error');
  }
}

function bindCommandPaletteEvents() {
  if (!el.cmdPaletteBackdrop) return;
  el.cmdPaletteBackdrop.addEventListener('click', (e) => {
    if (e.target === el.cmdPaletteBackdrop) closeCommandPalette();
  });
  if (el.cmdPaletteInput) {
    el.cmdPaletteInput.addEventListener('input', () => {
      cmdSelectedIndex = 0;
      renderCommandPaletteList();
    });
    el.cmdPaletteInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cmdFilteredItems.length > 0) {
          cmdSelectedIndex = (cmdSelectedIndex + 1) % cmdFilteredItems.length;
          renderCommandPaletteList();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (cmdFilteredItems.length > 0) {
          cmdSelectedIndex = (cmdSelectedIndex - 1 + cmdFilteredItems.length) % cmdFilteredItems.length;
          renderCommandPaletteList();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runCommandAt(cmdSelectedIndex);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeCommandPalette();
      }
    });
  }
  if (el.cmdPaletteList) {
    el.cmdPaletteList.addEventListener('click', (e) => {
      const btn = e.target.closest('.cmd-item[data-cmd-idx]');
      if (!btn) return;
      runCommandAt(Number(btn.dataset.cmdIdx));
    });
  }
}

async function init() {
  studyToolsRef = typeof window.createStudyTools === 'function'
    ? window.createStudyTools({
        showToast,
        getPortals: () => state.portals,
        onOverlayChange: (open) => {
          state.popoverOpen = Boolean(open);
          syncModalOverlayState();
        },
      })
    : null;
  const studyTools = studyToolsRef;

  examStudio = window.createExamStudio({
    showToast,
    onToggleCalc: (force) => {
      if (studyTools) studyTools.toggleCalcPanel(force);
    },
  });
  if (typeof window.createStudyPlanner === 'function') {
    studyPlanner = window.createStudyPlanner({
      showToast,
      onAskCopilot: (payload) => {
        if (copilotRef && typeof copilotRef.askCoursePrompt === 'function') {
          copilotRef.askCoursePrompt(payload);
        }
      },
      onOpenPortal: async (portalId) => {
        const portal = state.portals.find((p) => p.id === portalId);
        applyModeUI('portal');
        updateActivePortalUI(portalId, true);
        if (portal) playPortalTransition(portal);
        await window.mybk.switchPortal(portalId);
      },
      onOpenSplitNotes: async (code, name) => {
        if (copilotRef && typeof copilotRef.isOpen === 'function' && copilotRef.isOpen()) {
          await copilotRef.toggle(false);
        }
        if (studyTools && typeof studyTools.openNotesForSubject === 'function') {
          await studyTools.openNotesForSubject(code, name);
        }
      },
      onOpenExamSubject: async (code, name, semester) => {
        applyModeUI('exam');
        await window.mybk.setAppMode('exam');
        if (examStudio && typeof examStudio.openSubject === 'function') {
          await examStudio.openSubject(code, name, semester);
        }
      },
      onOpenApiKeySettings: () => openSettingsModal('account'),
    });
  }
  if (typeof window.createCopilotController === 'function') {
    copilotRef = window.createCopilotController({
      showToast,
      onCloseSplit: async () => {
        if (studyTools && typeof studyTools.closeSplit === 'function') {
          await studyTools.closeSplit();
        }
      },
      onNotesUpdated: async () => {
        if (studyTools && typeof studyTools.reloadNotes === 'function') {
          await studyTools.reloadNotes();
        }
      },
      onOpenApiKeySettings: () => openSettingsModal('account'),
    });
  }
  if (typeof window.createAmbientMusicEngine === 'function') {
    ambientEngine = window.createAmbientMusicEngine();
  }
  bindEvents();
  bindCommandPaletteEvents();

  const btnScanLmsCourse = document.getElementById('btn-scan-lms-course');
  let lastPortalUrl = '';
  const syncLmsScanPill = () => {
    if (!btnScanLmsCourse) return;
    const isLmsCourse = state.activeMode === 'portal' && /lms\.hcmut\.edu\.vn\/course\/view\.php/i.test(lastPortalUrl);
    btnScanLmsCourse.classList.toggle('hidden', !isLmsCourse);
  };
  if (btnScanLmsCourse) {
    btnScanLmsCourse.addEventListener('click', async () => {
      btnScanLmsCourse.disabled = true;
      try {
        const res = await window.mybk.scanCurrentLmsCourse();
        if (res && res.ok && res.course) {
          showToast(`Đã quét ${res.course.courseCode} (${res.course.chapters.length} chương) — mở Course Hub!`, 'success');
          applyModeUI('planner');
          await window.mybk.setAppMode('planner');
          if (studyPlanner && typeof studyPlanner.openTab === 'function') {
            studyPlanner.openTab('coursehub', res.course.courseCode);
          }
        } else {
          showToast((res && res.error) || 'Không thể quét trang môn học BK-LMS.', 'warning');
        }
      } finally {
        btnScanLmsCourse.disabled = false;
      }
    });
  }

  if (el.btnPlannerMode) {
    el.btnPlannerMode.addEventListener('click', async (event) => {
      spawnGlassRipple(el.btnPlannerMode, event);
      if (state.modalOpen) await closeSettingsModal();
      applyModeUI('planner');
      await window.mybk.setAppMode('planner');
    });
  }

  const selectSpotifyMode = document.getElementById('select-spotify-mode');
  const toggleTray = document.getElementById('toggle-tray');
  const btnQuitApp = document.getElementById('btn-quit-app');

  if (selectSpotifyMode) {
    selectSpotifyMode.addEventListener('change', async () => {
      const spotifyMode = selectSpotifyMode.value === 'web' ? 'web' : 'embed';
      const music = { ...(state.settings.music || {}), spotifyMode };
      const res = await window.mybk.setMusicConfig(music);
      if (res && res.ok) {
        applyMusicUI(res.settings.music);
        showToast(
          spotifyMode === 'web'
            ? 'Đã bật Spotify Web (Full bài) — mở trình phát ▾ để đăng nhập 1 lần.'
            : 'Đã chuyển về Spotify Embed gọn.',
          'info'
        );
      }
    });
  }

  if (toggleTray) {
    toggleTray.addEventListener('change', async () => {
      const updated = await window.mybk.setMinimizeToTray(toggleTray.checked);
      state.settings.minimizeToTray = updated.minimizeToTray;
    });
  }

  if (btnQuitApp) {
    btnQuitApp.addEventListener('click', () => window.mybk.quitApp());
  }

  const initial = await window.mybk.getInitialState();
  state.portals = initial.portals;
  state.activePortalId = initial.activePortalId;
  state.activeMode = initial.activeMode || 'portal';
  state.settings = initial.settings;
  state.keybindingDefinitions = Array.isArray(initial.keybindingDefinitions) ? initial.keybindingDefinitions : [];

  renderPortalsOnce();
  applyThemeUI(state.settings.theme);
  applyDarkPresetUI(state.settings.darkPreset);
  applyWallpaperUI(state.settings.wallpaper);
  applyMusicUI(state.settings.music);
  if (selectSpotifyMode && state.settings.music) {
    selectSpotifyMode.value = state.settings.music.spotifyMode === 'web' ? 'web' : 'embed';
  }
  if (toggleTray) {
    toggleTray.checked = state.settings.minimizeToTray !== false;
  }
  if (ambientEngine && state.settings.music) {
    ambientEngine.setVolume(state.settings.music.volume);
  }
  if (studyTools) {
    studyTools.init(state.settings);
  }
  if (copilotRef) {
    copilotRef.init(state.settings);
  }
  applySidebarUI(state.settings.sidebarCollapsed, state.settings.sidebarHidden);
  applyMyBkExpandedUI(state.settings.mybkExpanded);
  applyZoomUI(state.settings.zoomFactor);
  el.toggleAutoLogin.checked = state.settings.autoLogin;
  applyCredentialUI(initial.credentials);
  applyAiKeyUI(initial.aiKey);
  syncDynamicShortcutHints();
  updateActivePortalUI(state.activePortalId, false);
  applyModeUI(state.activeMode);

  const initialPortal = state.portals.find((p) => p.id === state.activePortalId) || state.portals[0];
  if (initialPortal && state.activeMode === 'portal') {
    playPortalTransition(initialPortal);
  }

  window.mybk.onPortalState((payload) => {
    if (state.activeMode !== 'portal') return;
    if (payload.activePortalId && payload.activePortalId !== state.activePortalId) {
      updateActivePortalUI(payload.activePortalId, true);
    }
    if (typeof payload.title === 'string' && payload.title.trim()) {
      el.pageTitle.textContent = payload.title;
    }
    if (typeof payload.url === 'string') {
      lastPortalUrl = payload.url;
      syncLmsScanPill();
      try {
        const parsed = new URL(payload.url);
        el.pageUrl.textContent = parsed.hostname + (parsed.pathname === '/' ? '' : parsed.pathname);
      } catch {
        el.pageUrl.textContent = payload.url;
      }
    }
    if (typeof payload.canGoBack === 'boolean') {
      el.btnBack.disabled = !payload.canGoBack;
    }
    if (typeof payload.canGoForward === 'boolean') {
      el.btnForward.disabled = !payload.canGoForward;
    }
    if (typeof payload.isLoading === 'boolean') {
      el.loadingBar.classList.toggle('active', payload.isLoading);
    }
  });

  window.mybk.onPortalTransition((portal) => {
    if (portal && portal.id) {
      applyModeUI('portal');
      updateActivePortalUI(portal.id, true);
      playPortalTransition(portal);
      syncLmsScanPill();
    }
  });

  window.mybk.onModeChanged(({ mode }) => {
    applyModeUI(mode);
    syncLmsScanPill();
  });

  window.mybk.onToast(({ message, type }) => {
    showToast(message, type);
  });

  window.mybk.onThemeChanged(({ theme }) => {
    applyThemeUI(theme);
  });

  window.mybk.onSidebarChanged(({ sidebarCollapsed, sidebarHidden }) => {
    applySidebarUI(sidebarCollapsed, sidebarHidden);
  });

  window.mybk.onTrayMusicToggle(() => {
    toggleMusicPlayback();
  });

  if (typeof window.mybk.onWindowState === 'function') {
    window.mybk.onWindowState(({ isMaximized }) => {
      if (!el.winMax) return;
      el.winMax.title = isMaximized ? 'Khôi phục cửa sổ' : 'Phóng to';
      el.winMax.innerHTML = isMaximized
        ? '<svg viewBox="0 0 12 12"><rect x="2" y="3.5" width="6.5" height="6.5" rx="1" /><path d="M4 3.5V2.2a.7.7 0 0 1 .7-.7h5.1a.7.7 0 0 1 .7.7v5.1a.7.7 0 0 1-.7.7H8.5" /></svg>'
        : '<svg viewBox="0 0 12 12"><rect x="2.5" y="2.5" width="7" height="7" rx="1" /></svg>';
    });
  }

  if (typeof window.mybk.onZoomChanged === 'function') {
    window.mybk.onZoomChanged(({ zoomFactor }) => {
      if (Number.isFinite(Number(zoomFactor))) {
        applyZoomUI(Number(zoomFactor));
      }
    });
  }

  if (typeof window.mybk.onCommandPalette === 'function') {
    window.mybk.onCommandPalette(() => {
      toggleCommandPalette();
    });
  }

  if (typeof window.mybk.onToggleSplit === 'function') {
    window.mybk.onToggleSplit(() => {
      if (studyTools) studyTools.toggleSplit();
    });
  }

  if (typeof window.mybk.onKeybindingsChanged === 'function') {
    window.mybk.onKeybindingsChanged(({ keybindings }) => {
      if (keybindings && typeof keybindings === 'object') {
        state.settings.keybindings = keybindings;
        syncDynamicShortcutHints();
        if (state.modalOpen && state.activeSettingsCat === 'keybindings') renderKeybindingsEditor();
        if (state.cmdPaletteOpen) renderCommandPaletteList();
      }
    });
  }

  if (typeof window.mybk.onShortcutTriggered === 'function') {
    window.mybk.onShortcutTriggered(async ({ actionId }) => {
      if (actionId === 'togglePomodoro' && studyTools) {
        studyTools.togglePomo();
      } else if (actionId === 'toggleCalculator' && studyTools) {
        if (state.modalOpen) await closeSettingsModal();
        if (state.cmdPaletteOpen) await closeCommandPalette();
        studyTools.toggleCalcPanel();
      } else if (actionId === 'openFlashcards' && studyTools) {
        if (state.modalOpen) await closeSettingsModal();
        if (state.cmdPaletteOpen) await closeCommandPalette();
        studyTools.toggleFlashcardsModal('cards');
      } else if (actionId === 'examNextQuestion' || actionId === 'examPrevQuestion' || actionId === 'examFlagQuestion') {
        if (examStudio && typeof examStudio.handleShortcutAction === 'function') {
          examStudio.handleShortcutAction(actionId);
        }
      } else if (actionId === 'toggleCopilot' && copilotRef) {
        copilotRef.toggle();
      } else if (actionId === 'askSelection' && copilotRef) {
        copilotRef.askSelection('ask');
      }
    });
  }

  // 2-Column Settings navigation, live search, Key Recorder reset, AI Key, Sync & Pomodoro
  document.querySelectorAll('#settings-cat-nav .settings-cat-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchSettingsCategory(btn.dataset.settingsCat, { clearSearch: true }));
  });
  const settingsSearch = document.getElementById('settings-search-input');
  if (settingsSearch) {
    settingsSearch.addEventListener('input', () => applySettingsFilter());
  }
  const btnResetKb = document.getElementById('btn-reset-keybindings');
  if (btnResetKb) {
    btnResetKb.addEventListener('click', async () => {
      if (typeof window.mybk.resetKeybindings !== 'function') return;
      const res = await window.mybk.resetKeybindings();
      if (res && res.ok) {
        state.settings.keybindings = res.keybindings;
        setKeybindingError('');
        await stopKeyRecording(true);
        syncDynamicShortcutHints();
        if (state.cmdPaletteOpen) renderCommandPaletteList();
        showToast('Đã khôi phục toàn bộ phím tắt mặc định.', 'success');
      }
    });
  }

  const btnSettingsSaveAiKey = document.getElementById('btn-settings-save-ai-key');
  const btnSettingsClearAiKey = document.getElementById('btn-settings-clear-ai-key');
  const btnSettingsOpenAiStudio = document.getElementById('btn-settings-open-aistudio');
  if (btnSettingsSaveAiKey) {
    btnSettingsSaveAiKey.addEventListener('click', async () => {
      const inp = document.getElementById('input-settings-ai-key');
      const keyVal = inp ? inp.value.trim() : '';
      if (!keyVal) {
        showToast('Hãy nhập Gemini API Key trước khi lưu.', 'warning');
        return;
      }
      const res = await window.mybk.saveAiKey(keyVal);
      if (res && res.ok) {
        if (inp) inp.value = '';
        applyAiKeyUI(res.status || { hasApiKey: true });
        showToast('Đã mã hóa và lưu Gemini API Key bằng DPAPI!', 'success');
      } else {
        showToast((res && res.error) || 'Không thể lưu API Key.', 'error');
      }
    });
  }
  if (btnSettingsClearAiKey) {
    btnSettingsClearAiKey.addEventListener('click', async () => {
      const res = await window.mybk.clearAiKey();
      if (res && res.ok) {
        applyAiKeyUI(res.status || { hasApiKey: false });
        showToast('Đã xóa Gemini API Key khỏi máy.', 'info');
      }
    });
  }
  if (btnSettingsOpenAiStudio) {
    btnSettingsOpenAiStudio.addEventListener('click', () => window.mybk.openAiStudio());
  }

  const btnSettingsPomoSave = document.getElementById('btn-settings-pomo-save');
  if (btnSettingsPomoSave) {
    btnSettingsPomoSave.addEventListener('click', async () => {
      const fEl = document.getElementById('settings-pomo-focus');
      const bEl = document.getElementById('settings-pomo-break');
      const focusMin = fEl ? Number(fEl.value) : 25;
      const breakMin = bEl ? Number(bEl.value) : 5;
      if (studyTools && typeof studyTools.savePomoSettings === 'function') {
        await studyTools.savePomoSettings(focusMin, breakMin);
        state.settings.pomodoro = { focusMin, breakMin };
      }
    });
  }

  const btnSettingsOpenReminders = document.getElementById('btn-settings-open-reminders');
  if (btnSettingsOpenReminders) {
    btnSettingsOpenReminders.addEventListener('click', async () => {
      await closeSettingsModal();
      applyModeUI('planner');
      await window.mybk.setAppMode('planner');
      if (studyPlanner && typeof studyPlanner.openTab === 'function') {
        studyPlanner.openTab('reminders');
      }
    });
  }

  const btnSettingsQuickSync = document.getElementById('btn-settings-quick-sync');
  if (btnSettingsQuickSync) {
    btnSettingsQuickSync.addEventListener('click', async () => {
      await closeSettingsModal();
      applyModeUI('planner');
      await window.mybk.setAppMode('planner');
      if (studyPlanner && typeof studyPlanner.openTab === 'function') {
        studyPlanner.openTab('overview');
      }
      if (studyPlanner && typeof studyPlanner.triggerSync === 'function') {
        studyPlanner.triggerSync('quick');
      }
    });
  }

  const btnBackupExport = document.getElementById('btn-backup-export');
  const btnBackupImport = document.getElementById('btn-backup-import');
  const btnToggleBackupPass = document.getElementById('btn-toggle-backup-pass');
  const inputBackupPass = document.getElementById('input-backup-password');
  const btnRefreshSelectors = document.getElementById('btn-refresh-selectors');
  const btnSaveSelectorUrl = document.getElementById('btn-save-selector-url');
  const btnResetSelectorUrl = document.getElementById('btn-reset-selector-url');
  if (btnBackupExport) btnBackupExport.addEventListener('click', () => handleBackupExport());
  if (btnBackupImport) btnBackupImport.addEventListener('click', () => handleBackupImport());
  if (btnToggleBackupPass && inputBackupPass) {
    btnToggleBackupPass.addEventListener('click', () => {
      const isHidden = inputBackupPass.type === 'password';
      inputBackupPass.type = isHidden ? 'text' : 'password';
      btnToggleBackupPass.textContent = isHidden ? 'Ẩn' : 'Hiện';
    });
  }
  if (inputBackupPass) {
    inputBackupPass.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && pendingBackupImport) {
        e.preventDefault();
        handleBackupImport();
      }
    });
  }
  if (btnRefreshSelectors) btnRefreshSelectors.addEventListener('click', () => handleRefreshSelectors());
  if (btnSaveSelectorUrl) btnSaveSelectorUrl.addEventListener('click', () => handleSaveSelectorUrl());
  if (btnResetSelectorUrl) btnResetSelectorUrl.addEventListener('click', () => handleResetSelectorUrl());
  if (typeof window.mybk.onSelectorStatusChanged === 'function') {
    window.mybk.onSelectorStatusChanged((st) => refreshSelectorBadge(st));
  }
  refreshSelectorBadge();
  renderKeybindingsEditor();
}

function setBackupStatusBanner(message, type = 'info') {
  const banner = document.getElementById('backup-status-banner');
  if (!banner) return;
  if (!message) {
    banner.textContent = '';
    banner.className = 'backup-status-banner hidden';
    return;
  }
  banner.textContent = message;
  banner.className = `backup-status-banner ${type}`;
}

function formatShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('vi-VN', { hour12: false });
}

async function refreshSelectorBadge(statusOverride = null) {
  const badge = document.getElementById('selector-config-badge');
  const metaEl = document.getElementById('selector-config-meta');
  const urlInput = document.getElementById('input-selector-remote-url');
  if (!badge) return;
  try {
    let st = statusOverride;
    if (!st) {
      if (typeof window.mybk.getSelectorConfigStatus !== 'function') return;
      const res = await window.mybk.getSelectorConfigStatus();
      if (!res || !res.ok || !res.status) return;
      st = res.status;
    }
    const srcMap = { remote: 'online', cache: 'cache', bundled: 'mặc định' };
    badge.textContent = `${st.configVersion} (${srcMap[st.source] || st.source})`;
    if (metaEl) {
      const parts = [`Nguồn: ${srcMap[st.source] || st.source}`];
      if (st.lastFetchedAt) parts.push(`Tải lúc: ${formatShortTime(st.lastFetchedAt)}`);
      else if (st.updatedAt) parts.push(`Bản: ${st.updatedAt}`);
      parts.push(st.isDefaultUrl ? 'URL: GitHub mặc định' : 'URL: Tùy chỉnh');
      if (st.lastError) parts.push(`Lỗi gần nhất: ${st.lastError}`);
      metaEl.textContent = parts.join(' · ');
      metaEl.classList.toggle('error', Boolean(st.lastError));
    }
    if (urlInput && document.activeElement !== urlInput) {
      urlInput.value = st.isDefaultUrl ? '' : (st.remoteUrl || '');
    }
  } catch {
    // ignore
  }
}

async function handleSaveSelectorUrl() {
  const urlInput = document.getElementById('input-selector-remote-url');
  if (!urlInput || typeof window.mybk.setSelectorRemoteUrl !== 'function') return;
  const raw = urlInput.value.trim();
  const res = await window.mybk.setSelectorRemoteUrl(raw);
  if (!res || !res.ok) {
    showToast((res && res.error) || 'URL cấu hình Selector không hợp lệ (cần https://).', 'error');
    return;
  }
  state.settings.remoteSelectorUrl = res.settings ? res.settings.remoteSelectorUrl : raw;
  await refreshSelectorBadge(res.status);
  showToast(
    res.status && res.status.isDefaultUrl
      ? 'Đã dùng lại URL Selector GitHub mặc định.'
      : 'Đã lưu URL Selector tùy chỉnh — đang kiểm tra tải về...',
    'info'
  );
  await handleRefreshSelectors();
}

async function handleResetSelectorUrl() {
  if (typeof window.mybk.setSelectorRemoteUrl !== 'function') return;
  const res = await window.mybk.setSelectorRemoteUrl('');
  if (!res || !res.ok) {
    showToast((res && res.error) || 'Không thể đặt lại URL mặc định.', 'error');
    return;
  }
  const urlInput = document.getElementById('input-selector-remote-url');
  if (urlInput) urlInput.value = '';
  state.settings.remoteSelectorUrl = '';
  await refreshSelectorBadge(res.status);
  showToast('Đã khôi phục URL Selector mặc định.', 'success');
}

async function handleRefreshSelectors() {
  const btn = document.getElementById('btn-refresh-selectors');
  if (btn) btn.disabled = true;
  try {
    const res = await window.mybk.refreshSelectorConfig();
    await refreshSelectorBadge(res && res.status ? res.status : null);
    if (res && res.ok) {
      showToast(`Đã cập nhật cấu hình Selector: ${res.status.configVersion}`, 'success');
    } else {
      showToast((res && res.error) || 'Không thể tải cấu hình Selector từ xa (đang dùng bản cục bộ).', 'warning');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleBackupExport() {
  const pwdInput = document.getElementById('input-backup-password');
  const password = pwdInput ? pwdInput.value : '';
  const res = await window.mybk.backupExport({ password });
  if (!res || res.canceled) return;
  if (!res.ok) {
    setBackupStatusBanner(res.error || 'Không thể xuất bản sao lưu.', 'error');
    showToast(res.error || 'Không thể xuất bản sao lưu.', 'error');
    return;
  }
  if (pwdInput) pwdInput.value = '';
  const encLabel = res.encrypted ? 'đã mã hóa AES-256-GCM' : 'JSON thường (chưa đặt mật khẩu)';
  const msg = `Đã xuất ${res.fileCount} tệp dữ liệu (${encLabel}).`;
  setBackupStatusBanner(msg, 'success');
  showToast(msg, 'success');
}

async function handleBackupImport() {
  const pwdInput = document.getElementById('input-backup-password');
  let inspectRes = pendingBackupImport;

  if (!inspectRes) {
    inspectRes = await window.mybk.backupInspect();
    if (!inspectRes || inspectRes.canceled) return;
    if (!inspectRes.ok) {
      setBackupStatusBanner(inspectRes.error || 'File sao lưu không hợp lệ.', 'error');
      showToast(inspectRes.error || 'File sao lưu không hợp lệ.', 'error');
      return;
    }
  }

  const password = pwdInput ? pwdInput.value : '';
  if (inspectRes.encrypted && !password) {
    pendingBackupImport = inspectRes;
    await openSettingsModal('data');
    const fileLabel = String(inspectRes.filePath || '').split(/[\\/]/).pop() || 'backup';
    const metaParts = [`File "${fileLabel}" đã mã hóa AES-256-GCM`];
    if (inspectRes.appVersion) metaParts.push(`v${inspectRes.appVersion}`);
    if (typeof inspectRes.fileCount === 'number') metaParts.push(`${inspectRes.fileCount} tệp`);
    if (inspectRes.createdAt) metaParts.push(formatShortTime(inspectRes.createdAt));
    setBackupStatusBanner(`${metaParts.join(' · ')}. Nhập mật khẩu rồi bấm "Khôi phục từ file" (hoặc Enter).`, 'warning');
    if (pwdInput) pwdInput.focus();
    showToast('File sao lưu có mã hóa. Vui lòng nhập mật khẩu để giải mã.', 'warning');
    return;
  }

  const res = await window.mybk.backupImport({ filePath: inspectRes.filePath, password });
  if (!res || !res.ok) {
    const errMsg = (res && res.error) || 'Không thể khôi phục dữ liệu.';
    if (inspectRes.encrypted) {
      pendingBackupImport = inspectRes;
    }
    setBackupStatusBanner(errMsg, 'error');
    showToast(errMsg, 'error');
    return;
  }

  pendingBackupImport = null;
  if (pwdInput) pwdInput.value = '';
  const restoredCount = Array.isArray(res.restoredFiles) ? res.restoredFiles.length : 0;
  const bakCount = Array.isArray(res.backedUpFiles) ? res.backedUpFiles.length : 0;
  setBackupStatusBanner(
    `Đã khôi phục ${restoredCount} tệp dữ liệu${bakCount > 0 ? ` (đã lưu ${bakCount} bản .bak dự phòng)` : ''}.`,
    'success'
  );

  if (res.settings && typeof res.settings === 'object') {
    state.settings = { ...state.settings, ...res.settings };
    applyThemeUI(state.settings.theme);
    applyDarkPresetUI(state.settings.darkPreset);
    applyWallpaperUI(state.settings.wallpaper);
    applyMusicUI(state.settings.music);
    const selectSpotifyMode = document.getElementById('select-spotify-mode');
    if (selectSpotifyMode && state.settings.music) {
      selectSpotifyMode.value = state.settings.music.spotifyMode === 'web' ? 'web' : 'embed';
    }
    const toggleTray = document.getElementById('toggle-tray');
    if (toggleTray) toggleTray.checked = state.settings.minimizeToTray !== false;
    if (el.toggleAutoLogin) el.toggleAutoLogin.checked = Boolean(state.settings.autoLogin);
    const pomoFocusEl = document.getElementById('settings-pomo-focus');
    const pomoBreakEl = document.getElementById('settings-pomo-break');
    if (pomoFocusEl && state.settings.pomodoro) pomoFocusEl.value = state.settings.pomodoro.focusMin || 25;
    if (pomoBreakEl && state.settings.pomodoro) pomoBreakEl.value = state.settings.pomodoro.breakMin || 5;
    applySidebarUI(state.settings.sidebarCollapsed, state.settings.sidebarHidden);
    applyMyBkExpandedUI(state.settings.mybkExpanded);
    applyZoomUI(state.settings.zoomFactor);
    syncDynamicShortcutHints();
    renderKeybindingsEditor();
    if (state.cmdPaletteOpen) renderCommandPaletteList();
  }
  await refreshSelectorBadge();
  if (studyPlanner && typeof studyPlanner.refresh === 'function') studyPlanner.refresh();
  if (examStudio && typeof examStudio.refresh === 'function') examStudio.refresh();
  if (studyToolsRef && typeof studyToolsRef.reloadNotes === 'function') studyToolsRef.reloadNotes();
  if (studyToolsRef && typeof studyToolsRef.refreshStudyHubData === 'function') studyToolsRef.refreshStudyHubData();
  if (copilotRef && typeof copilotRef.refreshHistory === 'function') copilotRef.refreshHistory();
}

init();
