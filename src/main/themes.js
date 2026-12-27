/**
 * Carefully crafted CSS themes for HCMUT portals:
 * - MyBK (mybk.hcmut.edu.vn)
 * - BK-LMS / BKeL Moodle (lms.hcmut.edu.vn)
 * - HCMUT CAS SSO (sso.hcmut.edu.vn)
 * - BKPay (bkpay.hcmut.edu.vn)
 *
 * Uses true semantic styling (no crude CSS invert filters) so logos,
 * course thumbnails, math formulas, and PDFs stay crisp and accurate.
 */

const GOOGLE_FONTS_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@6..144,400..700&family=Google+Sans+Code:wght@400;500&display=swap');`;

const COMMON_POLISH_CSS = `
  html, body, p, a, li, td, th, h1, h2, h3, h4, h5, h6,
  button, input, select, textarea, label, .btn, .nav-link, .card-title {
    font-family: "Google Sans Flex", "Google Sans", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif !important;
    -webkit-font-smoothing: antialiased;
  }

  code, pre, kbd, samp {
    font-family: "Google Sans Code", Consolas, ui-monospace, monospace !important;
  }

  html, body {
    scroll-behavior: smooth;
  }

  body {
    animation: mybk-page-enter 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  }

  @keyframes mybk-page-enter {
    from { opacity: 0.78; }
    to { opacity: 1; }
  }

  header, nav, .navbar {
    backdrop-filter: blur(18px) saturate(165%) !important;
    -webkit-backdrop-filter: blur(18px) saturate(165%) !important;
  }

  ::-webkit-scrollbar {
    width: 9px;
    height: 9px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    border-radius: 999px;
    border: 2px solid transparent;
    background-clip: content-box;
  }

  .card, .box, .panel, .well, .block, .course-info-container,
  .dashboard-card, .activity-item, .section.main, .modal-content {
    border-radius: 13px !important;
    transition: box-shadow 0.22s ease, transform 0.24s cubic-bezier(0.34, 1.45, 0.64, 1), border-color 0.22s ease !important;
  }

  .dashboard-card:hover, .activity-item:hover, .list-group-item:hover {
    transform: translateY(-2px);
    border-color: rgba(129, 140, 248, 0.45) !important;
    box-shadow:
      0 10px 26px rgba(56, 189, 248, 0.16),
      0 0 0 1px rgba(244, 114, 182, 0.22) !important;
    background-image: radial-gradient(
      240px circle at var(--mybk-mx, 50%) var(--mybk-my, 50%),
      rgba(56, 189, 248, 0.14),
      rgba(192, 132, 252, 0.08) 45%,
      transparent 75%
    ) !important;
  }

  button, .btn, input[type="submit"], input[type="button"], a.btn {
    border-radius: 10px !important;
    font-weight: 500 !important;
    transition: transform 0.22s cubic-bezier(0.34, 1.45, 0.64, 1), box-shadow 0.2s ease, border-color 0.2s ease !important;
  }

  button:active, .btn:active, input[type="submit"]:active, a.btn:active,
  .dashboard-card:active, .activity-item:active {
    transform: scale(0.965) !important;
  }

  input[type="text"], input[type="password"], input[type="email"],
  input[type="search"], select, textarea, .form-control, .custom-select {
    border-radius: 9px !important;
    transition: border-color 0.15s ease, box-shadow 0.15s ease !important;
  }
`;

const DARK_THEME_CSS = `${GOOGLE_FONTS_IMPORT}
  :root {
    color-scheme: dark;
    --mybk-bg: #111318;
    --mybk-surface: #181b22;
    --mybk-elevated: #222631;
    --mybk-card: #1d212b;
    --mybk-border: rgba(255, 255, 255, 0.11);
    --mybk-border-strong: rgba(255, 255, 255, 0.18);
    --mybk-text: #dde3ee;
    --mybk-text-strong: #f8fafc;
    --mybk-muted: #a3afc2;
    --mybk-accent: #7cc0ff;
    --mybk-accent-hover: #bae0ff;
    --mybk-accent-bg: #1f6feb;

    /* Override Bootstrap 4 / 5 & Moodle 4 light tokens */
    --bs-body-bg: #111318 !important;
    --bs-body-color: #dde3ee !important;
    --bs-card-bg: #1d212b !important;
    --bs-card-cap-bg: #222631 !important;
    --bs-secondary-bg: #181b22 !important;
    --bs-tertiary-bg: #222631 !important;
    --bs-border-color: rgba(255, 255, 255, 0.11) !important;
    --bs-link-color: #7cc0ff !important;
    --bs-link-hover-color: #bae0ff !important;
    --white: #1d212b !important;
    --light: #181b22 !important;
    --gray-100: #181b22 !important;
    --gray-200: #222631 !important;
  }

  ${COMMON_POLISH_CSS}

  ::-webkit-scrollbar-thumb {
    background-color: rgba(148, 163, 184, 0.3);
  }
  ::-webkit-scrollbar-thumb:hover {
    background-color: rgba(148, 163, 184, 0.48);
  }

  html, body, #page, #page-wrapper, #page-content, #region-main, #region-main-box,
  .main-inner, .container, .container-fluid, .wrapper, .content-wrapper,
  [role="main"], .pagelayout-mydashboard #page, .pagelayout-mycourses #page {
    background-color: var(--mybk-bg) !important;
    color: var(--mybk-text) !important;
  }

  /* Navigation bars & headers */
  header, nav, .navbar, .navbar-default, .navbar-inverse,
  .main-header, .header, #header, .secondary-navigation, .moremenu,
  .secondary-navigation .navigation {
    background: var(--mybk-surface) !important;
    border-color: var(--mybk-border) !important;
    color: var(--mybk-text-strong) !important;
    box-shadow: 0 1px 0 var(--mybk-border) !important;
  }

  .navbar a, .nav-link, .dropdown-item, .moremenu .nav-link {
    color: var(--mybk-text) !important;
  }
  .navbar a:hover, .nav-link:hover, .nav-link.active, .dropdown-item:hover {
    color: var(--mybk-accent) !important;
    background-color: rgba(124, 192, 255, 0.12) !important;
  }

  /* Moodle 4 Course Overview & Block Containers (eliminate all white boxes) */
  .block_myoverview,
  [data-region="myoverview"],
  [data-region="courses-view"],
  [data-region="paged-content-container"],
  [data-region="paged-content-page"],
  [data-region="filter"],
  .block-cards,
  .dashboard-card-deck,
  .card-deck,
  .card-grid,
  .course-summaryitem,
  .courseindex,
  .maincalendar,
  .calendarwrapper,
  .block .content,
  .block .card-text,
  .bg-white,
  .bg-light,
  .bg-body,
  .p-3.bg-white,
  [style*="background-color: rgb(255, 255, 255)"],
  [style*="background-color: #fff"],
  [style*="background-color:#fff"],
  [style*="background: #fff"],
  [style*="background:#fff"] {
    background-color: var(--mybk-surface) !important;
    background-image: none !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border) !important;
  }

  /* Surfaces, cards, blocks, drawers, modals */
  .card, .card-body, .card-header, .card-footer,
  .panel, .panel-default, .panel-body, .panel-heading,
  .box, .well, .block, .drawer, .drawercontent,
  .dropdown-menu, .popover, .modal-content, .list-group-item,
  .course-content ul.topics li.section, .course-content ul.weeks li.section,
  .activity-item, .course-info-container, .dashboard-card-footer,
  .main-sidebar, .left-side, .sidebar, aside, footer, #page-footer {
    background-color: var(--mybk-surface) !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border) !important;
  }

  /* Course cards: elevated card surface + crisp high-contrast titles */
  .dashboard-card,
  .block-cards .card {
    background-color: var(--mybk-card) !important;
    border: 1px solid var(--mybk-border-strong) !important;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28) !important;
  }

  .dashboard-card .card-body,
  .dashboard-card .course-info-container,
  .dashboard-card .dashboard-card-footer {
    background-color: var(--mybk-card) !important;
  }

  .dashboard-card .coursename,
  .dashboard-card .coursename span,
  .dashboard-card a.aalink,
  .dashboard-card .multiline {
    color: #f1f5f9 !important;
    font-weight: 600 !important;
  }

  .dashboard-card a:hover,
  .dashboard-card .coursename:hover,
  .dashboard-card .coursename:hover span {
    color: var(--mybk-accent) !important;
  }

  .dashboard-card .text-muted,
  .dashboard-card .categoryname,
  .dashboard-card small {
    color: #a3afc2 !important;
  }

  .card-header, .panel-heading, .modal-header, .modal-footer,
  .activity-item:hover, .list-group-item:hover, .dashboard-card:hover {
    background-color: var(--mybk-elevated) !important;
  }

  /* Typography & links */
  h1, h2, h3, h4, h5, h6, strong, b, th, label, .h1, .h2, .h3, .h4, .h5 {
    color: var(--mybk-text-strong) !important;
  }
  p, span, li, td, div, small {
    color: inherit;
  }
  .text-muted, .muted, .dimmed_text {
    color: var(--mybk-muted) !important;
  }
  .text-dark, .text-black, .text-body {
    color: var(--mybk-text-strong) !important;
  }
  a {
    color: var(--mybk-accent) !important;
  }
  a:hover {
    color: var(--mybk-accent-hover) !important;
  }

  /* Tables (ĐKMH, Điểm, Học phí — no white rows ever!) */
  table, .table, .generaltable {
    background-color: var(--mybk-surface) !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border) !important;
    border-radius: 10px !important;
    overflow: hidden;
  }
  table th, .table th, .generaltable th, thead tr, thead th {
    background-color: var(--mybk-elevated) !important;
    border-color: var(--mybk-border) !important;
    color: var(--mybk-text-strong) !important;
  }
  table tr, .table tr, tbody tr {
    background-color: var(--mybk-surface) !important;
    color: var(--mybk-text) !important;
  }
  table td, .table td, .generaltable td {
    background-color: transparent !important;
    border-color: var(--mybk-border) !important;
    color: var(--mybk-text) !important;
  }
  table tr:nth-child(even), .table-striped tbody tr:nth-of-type(odd) {
    background-color: #1c2029 !important;
  }
  table tr.active, table tr.info, table tr.selected, table tr.highlight,
  table tr.table-active, table tr.table-light {
    background-color: #242b3a !important;
    color: var(--mybk-text-strong) !important;
  }
  table tr:hover, table tr:hover td {
    background-color: rgba(124, 192, 255, 0.1) !important;
    color: var(--mybk-text-strong) !important;
  }

  /* MyBK Home Tiles & Angular/SPA Panels (Thông tin SV, MyBK) */
  [data-mybk-dark-bg="surface"] {
    background-color: var(--mybk-surface) !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border) !important;
  }
  [data-mybk-dark-bg="card"] {
    background-color: var(--mybk-card) !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border-strong) !important;
  }
  [data-mybk-dark-bg="tile"] {
    background: linear-gradient(145deg, #1b2436, #161d2c) !important;
    border: 1px solid rgba(124, 192, 255, 0.28) !important;
    color: #f1f5f9 !important;
  }
  [data-mybk-dark-bg="tile"] * {
    color: #e2e8f0 !important;
  }
  [data-mybk-dark-fg="1"] {
    color: var(--mybk-text-strong) !important;
  }

  /* Forms & inputs */
  input, select, textarea, .form-control, .custom-select, .searchinput {
    background-color: var(--mybk-elevated) !important;
    color: var(--mybk-text-strong) !important;
    border: 1px solid var(--mybk-border-strong) !important;
  }
  input::placeholder, textarea::placeholder {
    color: var(--mybk-muted) !important;
  }
  input:focus, select:focus, textarea:focus, .form-control:focus {
    border-color: var(--mybk-accent) !important;
    box-shadow: 0 0 0 3px rgba(124, 192, 255, 0.22) !important;
    outline: none !important;
  }

  /* Buttons */
  .btn-primary, input[type="submit"], button[type="submit"] {
    background: linear-gradient(135deg, #2563eb, #1d4ed8) !important;
    border-color: #3b82f6 !important;
    color: #ffffff !important;
  }
  .btn-primary:hover, input[type="submit"]:hover, button[type="submit"]:hover {
    background: linear-gradient(135deg, #3b82f6, #2563eb) !important;
    color: #ffffff !important;
  }
  .btn-secondary, .btn-default, .btn-light, .btn-outline-secondary, .dropdown-toggle {
    background-color: var(--mybk-elevated) !important;
    border-color: var(--mybk-border-strong) !important;
    color: var(--mybk-text-strong) !important;
  }
  .btn-secondary:hover, .btn-default:hover, .btn-light:hover, .dropdown-toggle:hover {
    border-color: var(--mybk-accent) !important;
    color: #ffffff !important;
  }

  /* Alerts & badges */
  .alert {
    border-radius: 10px !important;
    border: 1px solid var(--mybk-border) !important;
  }
  .alert-info {
    background-color: rgba(14, 165, 233, 0.16) !important;
    color: #bae6fd !important;
  }
  .alert-warning {
    background-color: rgba(245, 158, 11, 0.16) !important;
    color: #fde68a !important;
  }
  .alert-danger {
    background-color: rgba(239, 68, 68, 0.18) !important;
    color: #fecaca !important;
  }
  .alert-success {
    background-color: rgba(34, 197, 94, 0.16) !important;
    color: #bbf7d0 !important;
  }

  /* Keep images & school logos crisp */
  img, svg, canvas, video {
    filter: none !important;
  }
`;

const LIGHT_THEME_CSS = `${GOOGLE_FONTS_IMPORT}
  :root {
    color-scheme: light;
    --mybk-bg: #dfe5ec;
    --mybk-surface: #e9eef4;
    --mybk-elevated: #eff3f8;
    --mybk-border: rgba(15, 23, 42, 0.11);
    --mybk-text: #273244;
    --mybk-text-strong: #131c2b;
    --mybk-muted: #5c6a7e;
    --mybk-accent: #0369a1;
  }

  ${COMMON_POLISH_CSS}

  ::-webkit-scrollbar-thumb {
    background-color: rgba(100, 116, 139, 0.3);
  }
  ::-webkit-scrollbar-thumb:hover {
    background-color: rgba(100, 116, 139, 0.5);
  }

  html, body, #page, #page-wrapper, .content-wrapper {
    background-color: var(--mybk-bg) !important;
    color: var(--mybk-text) !important;
  }

  .card, .panel, .box, .block, .dashboard-card, .activity-item, .modal-content {
    background-color: var(--mybk-surface) !important;
    border: 1px solid var(--mybk-border) !important;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04) !important;
  }

  .dashboard-card:hover, .activity-item:hover {
    box-shadow: 0 8px 20px rgba(2, 132, 199, 0.1) !important;
    border-color: rgba(2, 132, 199, 0.25) !important;
  }

  .btn-primary, input[type="submit"], button[type="submit"] {
    background: linear-gradient(135deg, #0284c7, #0369a1) !important;
    border-color: #0284c7 !important;
    color: #ffffff !important;
  }
  .btn-primary:hover, input[type="submit"]:hover {
    background: linear-gradient(135deg, #0ea5e9, #0284c7) !important;
  }

  table, .table, .generaltable {
    border-radius: 10px !important;
    overflow: hidden;
    background-color: #ffffff !important;
  }
  table th, .table th, .generaltable th {
    background-color: #f1f5f9 !important;
    color: #0f172a !important;
  }
`;

const SSO_EXTRA_DARK_CSS = `
  body {
    display: flex !important;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    background: radial-gradient(circle at top right, #0c4a6e 0%, #0b1120 55%, #020617 100%) !important;
    padding: 24px !important;
  }
  #container, #content, #login, #fm1 {
    border-radius: 16px !important;
  }
  #login, form#fm1 {
    background: rgba(17, 24, 39, 0.92) !important;
    border: 1px solid rgba(56, 189, 248, 0.24) !important;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5) !important;
    padding: 24px !important;
  }
`;

const SSO_EXTRA_LIGHT_CSS = `
  body {
    background: radial-gradient(circle at top right, #e0f2fe 0%, #f8fafc 60%) !important;
  }
  #login, form#fm1 {
    background: #ffffff !important;
    border: 1px solid rgba(15, 23, 42, 0.08) !important;
    border-radius: 16px !important;
    box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08) !important;
    padding: 24px !important;
  }
`;

function getThemeCss(theme, rawUrl = '') {
  if (theme === 'original') {
    return '';
  }

  let hostname = '';
  try {
    hostname = new URL(rawUrl).hostname;
  } catch {
    hostname = '';
  }

  const isSso = hostname === 'sso.hcmut.edu.vn';

  if (theme === 'light') {
    return isSso ? `${LIGHT_THEME_CSS}\n${SSO_EXTRA_LIGHT_CSS}` : LIGHT_THEME_CSS;
  }

  return isSso ? `${DARK_THEME_CSS}\n${SSO_EXTRA_DARK_CSS}` : DARK_THEME_CSS;
}

/**
 * Runtime DOM guard for Dark Mode on dynamic HCMUT portals (Angular Thông tin SV,
 * ĐKMH tables, MyBK tiles, BK-LMS Moodle 4). Automatically darkens any leftover
 * bright/white container backgrounds and brightens dark-on-dark text, while
 * cleaning up completely when switching back to Light or Original mode.
 */
function buildDarkModeGuardScript(enabled) {
  return `(() => {
    const ACTIVE = ${Boolean(enabled)};
    if (window.__mybkDarkObserver) {
      try { window.__mybkDarkObserver.disconnect(); } catch {}
      window.__mybkDarkObserver = null;
    }
    if (window.__mybkDarkTimer) {
      clearTimeout(window.__mybkDarkTimer);
      window.__mybkDarkTimer = null;
    }
    if (Array.isArray(window.__mybkDarkInitTimers)) {
      window.__mybkDarkInitTimers.forEach((t) => clearTimeout(t));
      window.__mybkDarkInitTimers = [];
    }

    if (!ACTIVE) {
      document.querySelectorAll('[data-mybk-dark-bg]').forEach((n) => n.removeAttribute('data-mybk-dark-bg'));
      document.querySelectorAll('[data-mybk-dark-fg]').forEach((n) => n.removeAttribute('data-mybk-dark-fg'));
      return;
    }

    const parseRgb = (str) => {
      if (!str || str === 'transparent') return null;
      const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/i);
      if (!m) return null;
      const a = m[4] === undefined ? 1 : parseFloat(m[4]);
      if (a < 0.25) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
    };

    const luminance = ({ r, g, b }) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    const SKIP_TAGS = new Set(['IMG', 'SVG', 'CANVAS', 'VIDEO', 'IFRAME', 'SCRIPT', 'STYLE', 'LINK', 'META', 'BR', 'HR', 'PATH']);

    const sweep = () => {
      const nodes = document.querySelectorAll(
        'div, section, main, article, aside, header, footer, nav, form, fieldset, ul, li, table, thead, tbody, tr, td, th, p, span, a, label, small, strong, b'
      );
      const winW = window.innerWidth || 1280;
      const bgWrites = [];
      const fgWrites = [];

      // Phase 1: Batch ALL style/layout reads to eliminate forced synchronous reflow
      for (const el of nodes) {
        if (SKIP_TAGS.has(el.tagName)) continue;
        const cls = typeof el.className === 'string' ? el.className : '';
        if (cls.includes('course-image') || cls.includes('summaryimage')) continue;

        const cs = window.getComputedStyle(el);
        const bgImg = cs.backgroundImage;
        const hasPhotoBg = bgImg && bgImg !== 'none' && bgImg.includes('url(');
        const bg = parseRgb(cs.backgroundColor);

        let bgMode = null;
        if (bg && !hasPhotoBg) {
          const lum = luminance(bg);
          const isBrightCyanTile = bg.b > 180 && bg.g > 130 && bg.r < 60 && el.offsetHeight >= 60 && el.offsetWidth >= 120;
          if (isBrightCyanTile) {
            bgMode = 'tile';
          } else if (lum > 0.55) {
            const isRowOrCard = el.tagName === 'TR' || el.tagName === 'TD' || el.offsetWidth < winW * 0.85;
            bgMode = isRowOrCard ? 'card' : 'surface';
          }
        }
        if (bgMode && el.getAttribute('data-mybk-dark-bg') !== bgMode) {
          bgWrites.push([el, bgMode]);
        }

        const isKeepLightBadge = bg && luminance(bg) > 0.55 && !bgMode;
        const fg = parseRgb(cs.color);
        if (fg && !isKeepLightBadge && luminance(fg) < 0.34 && el.getAttribute('data-mybk-dark-fg') !== '1') {
          fgWrites.push(el);
        }
      }

      // Phase 2: Batch ALL DOM attribute writes
      for (let i = 0; i < bgWrites.length; i += 1) {
        bgWrites[i][0].setAttribute('data-mybk-dark-bg', bgWrites[i][1]);
      }
      for (let i = 0; i < fgWrites.length; i += 1) {
        fgWrites[i].setAttribute('data-mybk-dark-fg', '1');
      }
    };

    sweep();
    window.__mybkDarkInitTimers = [setTimeout(sweep, 350), setTimeout(sweep, 1100)];

    const scheduleSweep = () => {
      if (window.__mybkDarkTimer) return;
      window.__mybkDarkTimer = setTimeout(() => {
        window.__mybkDarkTimer = null;
        sweep();
      }, 220);
    };

    if (document.body) {
      window.__mybkDarkObserver = new MutationObserver(scheduleSweep);
      window.__mybkDarkObserver.observe(document.body, { childList: true, subtree: true });
    }
  })();`;
}

module.exports = {
  getThemeCss,
  buildDarkModeGuardScript,
};
