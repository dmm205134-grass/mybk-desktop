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
    animation: mybk-page-enter 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes mybk-page-enter {
    from { opacity: 0.72; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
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
    --mybk-bg: #0b1120;
    --mybk-surface: #111827;
    --mybk-elevated: #1e293b;
    --mybk-border: rgba(148, 163, 184, 0.18);
    --mybk-text: #e2e8f0;
    --mybk-text-strong: #f8fafc;
    --mybk-muted: #94a3b8;
    --mybk-accent: #38bdf8;
    --mybk-accent-hover: #7dd3fc;
    --mybk-accent-bg: #0284c7;
  }

  ${COMMON_POLISH_CSS}

  ::-webkit-scrollbar-thumb {
    background-color: rgba(148, 163, 184, 0.28);
  }
  ::-webkit-scrollbar-thumb:hover {
    background-color: rgba(148, 163, 184, 0.45);
  }

  html, body, #page, #page-wrapper, #region-main, #region-main-box,
  .main-inner, .container-fluid, .wrapper, .content-wrapper {
    background-color: var(--mybk-bg) !important;
    color: var(--mybk-text) !important;
  }

  /* Navigation bars & headers */
  header, nav, .navbar, .navbar-default, .navbar-inverse,
  .main-header, .header, #header, .secondary-navigation, .moremenu {
    background: var(--mybk-surface) !important;
    border-color: var(--mybk-border) !important;
    color: var(--mybk-text-strong) !important;
    box-shadow: 0 1px 0 var(--mybk-border) !important;
  }

  .navbar a, .nav-link, .dropdown-item {
    color: var(--mybk-text) !important;
  }
  .navbar a:hover, .nav-link:hover, .nav-link.active, .dropdown-item:hover {
    color: var(--mybk-accent) !important;
    background-color: rgba(56, 189, 248, 0.1) !important;
  }

  /* Surfaces, cards, blocks, drawers, modals */
  .card, .card-body, .card-header, .card-footer,
  .panel, .panel-default, .panel-body, .panel-heading,
  .box, .well, .block, .drawer, .drawercontent,
  .dropdown-menu, .popover, .modal-content, .list-group-item,
  .course-content ul.topics li.section, .course-content ul.weeks li.section,
  .activity-item, .dashboard-card, .bg-white, .bg-light,
  .main-sidebar, .left-side, .sidebar, aside, footer, #page-footer {
    background-color: var(--mybk-surface) !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border) !important;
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
  .text-dark, .text-black {
    color: var(--mybk-text-strong) !important;
  }
  a {
    color: var(--mybk-accent) !important;
  }
  a:hover {
    color: var(--mybk-accent-hover) !important;
  }

  /* Tables */
  table, .table, .generaltable {
    background-color: var(--mybk-surface) !important;
    color: var(--mybk-text) !important;
    border-color: var(--mybk-border) !important;
    border-radius: 10px !important;
    overflow: hidden;
  }
  table th, .table th, .generaltable th {
    background-color: var(--mybk-elevated) !important;
    border-color: var(--mybk-border) !important;
  }
  table td, .table td, .generaltable td {
    background-color: transparent !important;
    border-color: var(--mybk-border) !important;
    color: var(--mybk-text) !important;
  }
  table tr:nth-child(even) td, .table-striped tbody tr:nth-of-type(odd) {
    background-color: rgba(30, 41, 59, 0.45) !important;
  }
  table tr:hover td {
    background-color: rgba(56, 189, 248, 0.08) !important;
  }

  /* Forms & inputs */
  input, select, textarea, .form-control, .custom-select {
    background-color: var(--mybk-elevated) !important;
    color: var(--mybk-text-strong) !important;
    border: 1px solid var(--mybk-border) !important;
  }
  input:focus, select:focus, textarea:focus, .form-control:focus {
    border-color: var(--mybk-accent) !important;
    box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2) !important;
    outline: none !important;
  }

  /* Buttons */
  .btn-primary, input[type="submit"], button[type="submit"] {
    background: linear-gradient(135deg, #0284c7, #0369a1) !important;
    border-color: #0284c7 !important;
    color: #ffffff !important;
  }
  .btn-primary:hover, input[type="submit"]:hover, button[type="submit"]:hover {
    background: linear-gradient(135deg, #38bdf8, #0284c7) !important;
    color: #082f49 !important;
  }
  .btn-secondary, .btn-default, .btn-light, .btn-outline-secondary {
    background-color: var(--mybk-elevated) !important;
    border-color: var(--mybk-border) !important;
    color: var(--mybk-text) !important;
  }
  .btn-secondary:hover, .btn-default:hover, .btn-light:hover {
    border-color: var(--mybk-accent) !important;
    color: var(--mybk-text-strong) !important;
  }

  /* Alerts & badges */
  .alert {
    border-radius: 10px !important;
    border: 1px solid var(--mybk-border) !important;
  }
  .alert-info {
    background-color: rgba(14, 165, 233, 0.14) !important;
    color: #bae6fd !important;
  }
  .alert-warning {
    background-color: rgba(245, 158, 11, 0.14) !important;
    color: #fde68a !important;
  }
  .alert-danger {
    background-color: rgba(239, 68, 68, 0.15) !important;
    color: #fecaca !important;
  }
  .alert-success {
    background-color: rgba(34, 197, 94, 0.14) !important;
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
    --mybk-bg: #f4f7fb;
    --mybk-surface: #ffffff;
    --mybk-elevated: #f8fafc;
    --mybk-border: rgba(15, 23, 42, 0.09);
    --mybk-text: #1e293b;
    --mybk-text-strong: #0f172a;
    --mybk-muted: #64748b;
    --mybk-accent: #0284c7;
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

module.exports = {
  getThemeCss,
};
