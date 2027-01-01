const fs = require('fs');
const path = require('path');

const DEFAULT_SELECTORS_PATH = path.join(__dirname, 'default-selectors.json');
const DEFAULT_REMOTE_URL =
  'https://raw.githubusercontent.com/dmm205134-grass/mybk-desktop/main/src/main/default-selectors.json';

const DEFAULT_LMS_COURSE_PAGE_SELECTORS = Object.freeze({
  courseHeader: '.page-header-headings h1, #page-header h1, h1',
  breadcrumbCourse: '.breadcrumb a[href*="/course/view.php"], nav[aria-label*="breadcrumb" i] a[href*="/course/view.php"]',
  sectionContainer: 'li.section.main, .course-content ul.topics li.section, .course-content ul.weeks li.section, [data-for="section"], .section.main, li.section',
  sectionTitle: '.sectionname, h3.sectionname, .course-section-header h3, [data-for="section_title"], h3, h2',
  sectionSummary: '.summary, .summarytext, .course-description-item',
  activityItem: 'li.activity, .activity-item, [data-for="cmitem"], .activity',
  activityTitle: '.instancename, .activityname a, .aalink, a[href]',
  activityLink: 'a.aalink[href], .activityname a[href], a[href*="/mod/"], a[href]',
  activityDates: '[data-region="activity-dates"], .activity-dates, .description .course-description-item, .contentafterlink',
});

const DEFAULT_OPTIONAL_SELECTORS = Object.freeze({
  stinfoTableRow: 'table tr, [role="row"]',
  lmsCourseCards: '.course-info-container, .dashboard-card, .coursebox, [data-region="course-content"]',
  lmsCourseLink: 'a[href*="/course/view.php"]',
  lmsCourseTitle: '.multiline, .coursename, h3, h4, .card-title',
  lmsCourseShortname: '.text-muted, .categoryname, .shortname',
  lmsEventItem: '.block_timeline [data-region="event-list-item"], [data-region="event-list-item"], .block_calendar_upcoming .event, .event, [data-type="event"], .calendar_event_course',
  lmsAnnouncementItem: '.forumpost, .announcement, [data-region="announcements"] li, .block_news_items .post, .news-item',
  dkmhWindowNotice: '.alert, .panel, .card, .notice, .banner, p, li, tr',
  dkmhTable: 'table',
  dkmhRow: 'table tr, [role="row"]',
});

function loadBundledSelectors() {
  const raw = fs.readFileSync(DEFAULT_SELECTORS_PATH, 'utf8');
  return JSON.parse(raw);
}

function isAllowedHcmutUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'hcmut.edu.vn' || host.endsWith('.hcmut.edu.vn');
  } catch {
    return false;
  }
}

function isValidRemoteSelectorUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return false;
    if (!u.hostname) return false;
    if (u.username || u.password) return false;
    return true;
  } catch {
    return false;
  }
}

function isSafeCssSelector(sel) {
  if (typeof sel !== 'string') return false;
  const trimmed = sel.trim();
  if (!trimmed || trimmed.length > 500) return false;
  // Reject script tags or backticks / control chars
  if (/[`<>]/.test(trimmed)) return false;
  return true;
}

function validateSelectorConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') {
    throw new Error('Cấu hình selector không phải đối tượng JSON hợp lệ.');
  }
  if (cfg.schemaVersion !== 1) {
    throw new Error(`Phiên bản schema selector không được hỗ trợ: ${cfg.schemaVersion}`);
  }
  if (typeof cfg.configVersion !== 'string' || !cfg.configVersion.trim()) {
    throw new Error('Thiếu configVersion trong cấu hình selector.');
  }
  const p = cfg.portals;
  if (!p || typeof p !== 'object') {
    throw new Error('Thiếu mục portals trong cấu hình selector.');
  }
  if (!isAllowedHcmutUrl(p.stinfoUrl) || !isAllowedHcmutUrl(p.lmsUrl) || !isAllowedHcmutUrl(p.dkmhUrl)) {
    throw new Error('URL cổng trong cấu hình selector phải thuộc tên miền https://*.hcmut.edu.vn.');
  }
  if (!Array.isArray(p.stinfoFallbackRoutes) || p.stinfoFallbackRoutes.length === 0) {
    throw new Error('stinfoFallbackRoutes phải là mảng URL hợp lệ.');
  }
  for (const r of p.stinfoFallbackRoutes) {
    if (!isAllowedHcmutUrl(r)) {
      throw new Error(`Route fallback không hợp lệ: ${r}`);
    }
  }
  const s = cfg.selectors;
  if (!s || typeof s !== 'object') {
    throw new Error('Thiếu mục selectors trong cấu hình selector.');
  }
  const requiredSelectors = ['sidebarToggle', 'navVisible', 'spaNavCandidates', 'domReady'];
  for (const key of requiredSelectors) {
    if (!isSafeCssSelector(s[key])) {
      throw new Error(`CSS selector không hợp lệ cho trường "${key}".`);
    }
  }

  const normalizedSelectors = {
    sidebarToggle: s.sidebarToggle.trim(),
    navVisible: s.navVisible.trim(),
    spaNavCandidates: s.spaNavCandidates.trim(),
    domReady: s.domReady.trim(),
  };

  for (const [key, fallback] of Object.entries(DEFAULT_OPTIONAL_SELECTORS)) {
    if (s[key] !== undefined && s[key] !== null) {
      if (!isSafeCssSelector(s[key])) {
        throw new Error(`CSS selector không hợp lệ cho trường "${key}".`);
      }
      normalizedSelectors[key] = s[key].trim();
    } else {
      normalizedSelectors[key] = fallback;
    }
  }

  const normalizedCoursePage = {};
  if (s.lmsCoursePage !== undefined && s.lmsCoursePage !== null) {
    if (typeof s.lmsCoursePage !== 'object' || Array.isArray(s.lmsCoursePage)) {
      throw new Error('CSS selector không hợp lệ cho trường "lmsCoursePage".');
    }
    for (const [key, fallback] of Object.entries(DEFAULT_LMS_COURSE_PAGE_SELECTORS)) {
      const val = s.lmsCoursePage[key];
      if (val !== undefined && val !== null) {
        if (!isSafeCssSelector(val)) {
          throw new Error(`CSS selector không hợp lệ cho trường "lmsCoursePage.${key}".`);
        }
        normalizedCoursePage[key] = val.trim();
      } else {
        normalizedCoursePage[key] = fallback;
      }
    }
  } else {
    Object.assign(normalizedCoursePage, DEFAULT_LMS_COURSE_PAGE_SELECTORS);
  }
  normalizedSelectors.lmsCoursePage = normalizedCoursePage;

  return {
    schemaVersion: 1,
    configVersion: cfg.configVersion.trim(),
    updatedAt: String(cfg.updatedAt || ''),
    portals: {
      stinfoUrl: p.stinfoUrl,
      stinfoFallbackRoutes: [...p.stinfoFallbackRoutes],
      lmsUrl: p.lmsUrl,
      dkmhUrl: p.dkmhUrl,
    },
    selectors: normalizedSelectors,
  };
}

function createSelectorConfigManager({
  userDataDir = '',
  remoteUrl = DEFAULT_REMOTE_URL,
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
} = {}) {
  const bundled = validateSelectorConfig(loadBundledSelectors());
  const cachePath = userDataDir ? path.join(userDataDir, 'selector-config-cache.json') : '';

  let currentRemoteUrl =
    remoteUrl && isValidRemoteSelectorUrl(remoteUrl) ? String(remoteUrl).trim() : DEFAULT_REMOTE_URL;
  let activeConfig = bundled;
  let source = 'bundled';
  let lastFetchedAt = null;
  let lastError = null;

  // Attempt to load cached remote config if present and valid
  if (cachePath && fs.existsSync(cachePath)) {
    try {
      const cachedRaw = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      const validated = validateSelectorConfig(cachedRaw.config || cachedRaw);
      activeConfig = validated;
      source = 'cache';
      lastFetchedAt = cachedRaw.fetchedAt || null;
    } catch {
      // Ignore corrupt cache and stay on bundled defaults
    }
  }

  function getConfig() {
    return activeConfig;
  }

  function getStatus() {
    return {
      configVersion: activeConfig.configVersion,
      updatedAt: activeConfig.updatedAt,
      source,
      lastFetchedAt,
      remoteUrl: currentRemoteUrl,
      isDefaultUrl: currentRemoteUrl === DEFAULT_REMOTE_URL,
      lastError,
    };
  }

  function setRemoteUrl(nextUrl) {
    const raw = typeof nextUrl === 'string' ? nextUrl.trim() : '';
    if (!raw) {
      currentRemoteUrl = DEFAULT_REMOTE_URL;
      return { ok: true, remoteUrl: currentRemoteUrl, isDefaultUrl: true };
    }
    if (!isValidRemoteSelectorUrl(raw)) {
      return { ok: false, error: 'URL cấu hình Selector phải là đường dẫn https:// hợp lệ.' };
    }
    currentRemoteUrl = raw;
    return {
      ok: true,
      remoteUrl: currentRemoteUrl,
      isDefaultUrl: currentRemoteUrl === DEFAULT_REMOTE_URL,
    };
  }

  async function refresh() {
    if (typeof fetchImpl !== 'function') {
      lastError = 'Fetch API không khả dụng.';
      return { ok: false, error: lastError, status: getStatus() };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(currentRemoteUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res || !res.ok) {
        throw new Error(`HTTP ${(res && res.status) || 'error'} khi tải cấu hình selector.`);
      }
      const data = await res.json();
      const validated = validateSelectorConfig(data);
      const now = new Date().toISOString();
      activeConfig = validated;
      source = 'remote';
      lastFetchedAt = now;
      lastError = null;

      if (cachePath) {
        fs.mkdirSync(path.dirname(cachePath), { recursive: true });
        const tmp = `${cachePath}.tmp-${process.pid}-${Date.now()}`;
        fs.writeFileSync(tmp, JSON.stringify({ fetchedAt: now, config: validated }, null, 2), 'utf8');
        fs.renameSync(tmp, cachePath);
      }
      return { ok: true, status: getStatus() };
    } catch (err) {
      lastError =
        err && err.name === 'AbortError'
          ? `Quá thời gian tải cấu hình selector (${timeoutMs}ms).`
          : (err && err.message) || 'Không thể tải cấu hình selector từ xa.';
      return { ok: false, error: lastError, status: getStatus() };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getConfig,
    getStatus,
    setRemoteUrl,
    refresh,
  };
}

module.exports = {
  DEFAULT_REMOTE_URL,
  DEFAULT_LMS_COURSE_PAGE_SELECTORS,
  isValidRemoteSelectorUrl,
  loadBundledSelectors,
  validateSelectorConfig,
  createSelectorConfigManager,
};
