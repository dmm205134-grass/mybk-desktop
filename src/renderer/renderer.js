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
  modalOpen: false,
  cmdPaletteOpen: false,
  popoverOpen: false,
  musicPlaying: false,
  musicDrawerOpen: false,
};

let examStudio = null;
let studyPlanner = null;
let studyToolsRef = null;
let ambientEngine = null;
let pendingAutoLandscape = false;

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

function applySidebarUI(collapsed, hidden = state.settings.sidebarHidden) {
  state.settings.sidebarCollapsed = Boolean(collapsed);
  state.settings.sidebarHidden = Boolean(hidden);
  el.sidebar.classList.toggle('collapsed', state.settings.sidebarCollapsed);
  el.sidebar.classList.toggle('hidden', state.settings.sidebarHidden);
  if (el.sidebarEdgeTrigger) {
    el.sidebarEdgeTrigger.classList.toggle('active', state.settings.sidebarHidden);
  }
  el.btnToggleSidebar.classList.toggle('active', !state.settings.sidebarHidden);
  el.btnToggleSidebar.title = state.settings.sidebarHidden
    ? 'Hiện thanh bên (Ctrl+B)'
    : 'Ẩn thanh bên (Ctrl+B)';
  setTimeout(syncPortalIndicator, 180);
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

async function openSettingsModal() {
  if (state.cmdPaletteOpen) await closeCommandPalette();
  if (studyToolsRef) studyToolsRef.closePopovers();
  state.modalOpen = true;
  el.modal.classList.remove('hidden');
  await syncModalOverlayState();
}

async function closeSettingsModal() {
  state.modalOpen = false;
  el.modal.classList.add('hidden');
  el.inputPassword.value = '';
  await syncModalOverlayState();
}

function bindEvents() {
  el.btnBack.addEventListener('click', () => window.mybk.navigateAction('back'));
  el.btnForward.addEventListener('click', () => window.mybk.navigateAction('forward'));
  el.btnReload.addEventListener('click', () => window.mybk.navigateAction('reload'));
  el.btnHome.addEventListener('click', () => window.mybk.navigateAction('home'));
  el.btnExternal.addEventListener('click', () => window.mybk.openExternal());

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

  el.btnAuthStatus.addEventListener('click', openSettingsModal);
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

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleCommandPalette();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === '\\') {
      e.preventDefault();
      if (studyToolsRef) studyToolsRef.toggleSplit();
      return;
    }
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
    items.push({
      id: `portal:${p.id}`,
      group: 'Cổng MyBK',
      icon: PORTAL_ICONS[p.id] || '🔗',
      title: p.name,
      subtitle: p.description || p.url,
      shortcut: p.shortcut || '',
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
      shortcut: 'Ctrl+6',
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
      shortcut: 'Ctrl+7',
      keywords: 'lo trinh tong quan overview lich thi deadline',
      run: () => openPlannerTab('overview'),
    },
    {
      id: 'planner:exams',
      group: 'Lộ trình & ĐKMH',
      icon: '📝',
      title: 'Lịch thi học kỳ',
      subtitle: 'Xem danh sách ngày giờ, phòng thi giữa kỳ & cuối kỳ',
      shortcut: '',
      keywords: 'lich thi exam phong thi giua ky cuoi ky',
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
      id: 'planner:courses',
      group: 'Lộ trình & ĐKMH',
      icon: '📚',
      title: 'Danh sách môn học & Tóm tắt AI',
      subtitle: 'Tra cứu CTĐT, trạng thái môn & tóm tắt AI từng môn',
      shortcut: '',
      keywords: 'mon hoc courses tom tat ctdt',
      run: () => openPlannerTab('courses'),
    },
    {
      id: 'planner:roadmap',
      group: 'Lộ trình & ĐKMH',
      icon: '🧭',
      title: 'Lộ trình học kéo thả (Custom + AI)',
      subtitle: 'Kéo thả môn vào học kỳ chính / hè, kiểm tra tiên quyết',
      shortcut: '',
      keywords: 'lo trinh roadmap keo tha hoc ky he tien quyet',
      run: () => openPlannerTab('roadmap'),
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
      id: 'tool:split',
      group: 'Công cụ học tập',
      icon: '🧩',
      title: 'Bật / Tắt Chia đôi màn hình (Ghi chú / Cổng 2)',
      subtitle: 'Ghi chú Markdown/KaTeX song song bài giảng',
      shortcut: 'Ctrl+\\',
      keywords: 'chia doi split view ghi chu notes',
      run: () => studyToolsRef && studyToolsRef.toggleSplit(),
    },
    {
      id: 'tool:pomo',
      group: 'Công cụ học tập',
      icon: '🍅',
      title: 'Bắt đầu / Tạm dừng Pomodoro',
      subtitle: 'Đồng hồ tập trung chuẩn thời gian thực',
      shortcut: '',
      keywords: 'pomodoro hen gio tap trung focus',
      run: () => studyToolsRef && studyToolsRef.togglePomo(),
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
      shortcut: 'Ctrl+Shift+T',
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
    studyPlanner = window.createStudyPlanner({ showToast });
  }
  if (typeof window.createAmbientMusicEngine === 'function') {
    ambientEngine = window.createAmbientMusicEngine();
  }
  bindEvents();
  bindCommandPaletteEvents();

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
  applySidebarUI(state.settings.sidebarCollapsed, state.settings.sidebarHidden);
  applyMyBkExpandedUI(state.settings.mybkExpanded);
  applyZoomUI(state.settings.zoomFactor);
  el.toggleAutoLogin.checked = state.settings.autoLogin;
  applyCredentialUI(initial.credentials);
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
    }
  });

  window.mybk.onModeChanged(({ mode }) => {
    applyModeUI(mode);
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

  const btnBackupExport = document.getElementById('btn-backup-export');
  const btnBackupImport = document.getElementById('btn-backup-import');
  const btnRefreshSelectors = document.getElementById('btn-refresh-selectors');
  if (btnBackupExport) btnBackupExport.addEventListener('click', () => handleBackupExport());
  if (btnBackupImport) btnBackupImport.addEventListener('click', () => handleBackupImport());
  if (btnRefreshSelectors) btnRefreshSelectors.addEventListener('click', () => handleRefreshSelectors());
  refreshSelectorBadge();
}

async function refreshSelectorBadge() {
  const badge = document.getElementById('selector-config-badge');
  if (!badge || typeof window.mybk.getSelectorConfigStatus !== 'function') return;
  try {
    const res = await window.mybk.getSelectorConfigStatus();
    if (res && res.ok && res.status) {
      const srcMap = { remote: 'online', cache: 'cache', bundled: 'mặc định' };
      badge.textContent = `${res.status.configVersion} (${srcMap[res.status.source] || res.status.source})`;
    }
  } catch {
    // ignore
  }
}

async function handleRefreshSelectors() {
  const btn = document.getElementById('btn-refresh-selectors');
  if (btn) btn.disabled = true;
  try {
    const res = await window.mybk.refreshSelectorConfig();
    await refreshSelectorBadge();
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
    showToast(res.error || 'Không thể xuất bản sao lưu.', 'error');
    return;
  }
  if (pwdInput) pwdInput.value = '';
  const encLabel = res.encrypted ? 'đã mã hóa AES-256-GCM' : 'JSON thường';
  showToast(`Đã xuất ${res.fileCount} tệp dữ liệu (${encLabel}).`, 'success');
}

async function handleBackupImport() {
  const inspectRes = await window.mybk.backupInspect();
  if (!inspectRes || inspectRes.canceled) return;
  if (!inspectRes.ok) {
    showToast(inspectRes.error || 'File sao lưu không hợp lệ.', 'error');
    return;
  }

  const pwdInput = document.getElementById('input-backup-password');
  let password = pwdInput ? pwdInput.value : '';
  if (inspectRes.encrypted && !password) {
    openSettingsModal();
    if (pwdInput) pwdInput.focus();
    showToast('File sao lưu có mã hóa. Vui lòng nhập mật khẩu vào ô Sao lưu rồi bấm Khôi phục lại.', 'warning');
    return;
  }

  const res = await window.mybk.backupImport({ filePath: inspectRes.filePath, password });
  if (!res || !res.ok) {
    showToast((res && res.error) || 'Không thể khôi phục dữ liệu.', 'error');
    return;
  }
  if (pwdInput) pwdInput.value = '';
  if (res.settings && res.settings.theme) {
    state.settings = { ...state.settings, ...res.settings };
    applyThemeUI(res.settings.theme);
  }
}

init();
