const fs = require('fs');
const path = require('path');

const DEFAULT_SELECTORS_PATH = path.join(__dirname, 'default-selectors.json');
const DEFAULT_REMOTE_URL =
  'https://raw.githubusercontent.com/dmm205134-grass/mybk-desktop/main/src/main/default-selectors.json';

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
    selectors: {
      sidebarToggle: s.sidebarToggle.trim(),
      navVisible: s.navVisible.trim(),
      spaNavCandidates: s.spaNavCandidates.trim(),
      domReady: s.domReady.trim(),
      lmsEventItem: isSafeCssSelector(s.lmsEventItem) ? s.lmsEventItem.trim() : '[data-region="event-list-item"]',
      dkmhRow: isSafeCssSelector(s.dkmhRow) ? s.dkmhRow.trim() : 'table tr, [role="row"]',
    },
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
      remoteUrl,
      lastError,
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
      const res = await fetchImpl(remoteUrl, {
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
    refresh,
  };
}

module.exports = {
  DEFAULT_REMOTE_URL,
  loadBundledSelectors,
  validateSelectorConfig,
  createSelectorConfigManager,
};
