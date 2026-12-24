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
};

let examStudio = null;

const el = {
  sidebar: document.getElementById('sidebar'),
  sidebarEdgeTrigger: document.getElementById('sidebar-edge-trigger'),
  btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
  mybkGroup: document.getElementById('mybk-group'),
  btnMyBkGroup: document.getElementById('btn-mybk-group'),
  mybkActiveSub: document.getElementById('mybk-active-sub'),
  btnExamMode: document.getElementById('btn-exam-mode'),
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
  state.activeMode = mode === 'exam' ? 'exam' : 'portal';
  const isExam = state.activeMode === 'exam';

  el.btnExamMode.classList.toggle('active', isExam);
  el.btnMyBkGroup.classList.toggle('active', !isExam);
  el.navControls.style.opacity = isExam ? '0.35' : '1';
  el.navControls.style.pointerEvents = isExam ? 'none' : 'auto';
  el.btnExternal.style.display = isExam ? 'none' : 'inline-flex';
  el.portalTransition.classList.toggle('hidden', isExam);

  if (isExam) {
    el.pageTitle.textContent = 'Phòng Thi Thử AI';
    el.pageUrl.textContent = 'Đọc mọi đề thi · Tự giải chi tiết';
    el.loadingBar.classList.remove('active');
  }

  if (examStudio) {
    examStudio.setVisible(isExam);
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
    btn.title = `${portal.name} — ${portal.description} (${portal.shortcut})`;
    btn.innerHTML = `
      <span class="portal-icon">${PORTAL_ICONS[portal.id] || '🔗'}</span>
      <span class="portal-meta">
        <span class="portal-name">${portal.name}</span>
        <span class="portal-shortcut">${portal.shortcut}</span>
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
  state.modalOpen = true;
  el.modal.classList.remove('hidden');
  await window.mybk.setModalOpen(true);
}

async function closeSettingsModal() {
  state.modalOpen = false;
  el.modal.classList.add('hidden');
  el.inputPassword.value = '';
  await window.mybk.setModalOpen(false);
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
    if (state.activeMode === 'exam') {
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

  document.addEventListener('pointermove', (e) => {
    const item = e.target && e.target.closest
      ? e.target.closest('.portal-item, .group-toggle-btn, .exam-nav-btn, .theme-option, .pill-btn, .exam-card, .mcq-option')
      : null;
    if (!item) return;
    const rect = item.getBoundingClientRect();
    item.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    item.style.setProperty('--my', `${e.clientY - rect.top}px`);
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

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.modalOpen) {
      closeSettingsModal();
    }
  });
}

async function init() {
  examStudio = window.createExamStudio({ showToast });
  bindEvents();

  const initial = await window.mybk.getInitialState();
  state.portals = initial.portals;
  state.activePortalId = initial.activePortalId;
  state.activeMode = initial.activeMode || 'portal';
  state.settings = initial.settings;

  renderPortalsOnce();
  applyThemeUI(state.settings.theme);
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
}

init();
