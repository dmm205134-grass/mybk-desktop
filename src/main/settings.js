const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'dark', // 'dark' | 'light' | 'original'
  autoLogin: true,
  sidebarCollapsed: false,
  sidebarHidden: false,
  mybkExpanded: false,
  lastTab: 'lms',
  zoomFactor: 1.0,
  windowBounds: {
    width: 1320,
    height: 840,
  },
});

const VALID_THEMES = new Set(['dark', 'light', 'original']);

function createSettingsStore(baseDir) {
  const filePath = path.join(baseDir, 'settings.json');

  function load() {
    try {
      if (!fs.existsSync(filePath)) {
        return { ...DEFAULT_SETTINGS, windowBounds: { ...DEFAULT_SETTINGS.windowBounds } };
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return sanitize(parsed);
    } catch {
      return { ...DEFAULT_SETTINGS, windowBounds: { ...DEFAULT_SETTINGS.windowBounds } };
    }
  }

  function sanitize(input) {
    const merged = {
      ...DEFAULT_SETTINGS,
      ...(input && typeof input === 'object' ? input : {}),
    };

    if (!VALID_THEMES.has(merged.theme)) {
      merged.theme = DEFAULT_SETTINGS.theme;
    }
    merged.autoLogin = Boolean(merged.autoLogin);
    merged.sidebarCollapsed = Boolean(merged.sidebarCollapsed);
    merged.sidebarHidden = Boolean(merged.sidebarHidden);
    merged.mybkExpanded = Boolean(merged.mybkExpanded);
    if (typeof merged.lastTab !== 'string' || !merged.lastTab.trim()) {
      merged.lastTab = DEFAULT_SETTINGS.lastTab;
    }

    const zoom = Number(merged.zoomFactor);
    merged.zoomFactor = Number.isFinite(zoom) ? Math.min(1.5, Math.max(0.7, zoom)) : 1.0;

    const bounds = merged.windowBounds && typeof merged.windowBounds === 'object'
      ? merged.windowBounds
      : DEFAULT_SETTINGS.windowBounds;
    merged.windowBounds = {
      width: Math.max(900, Math.min(3840, Number(bounds.width) || DEFAULT_SETTINGS.windowBounds.width)),
      height: Math.max(620, Math.min(2160, Number(bounds.height) || DEFAULT_SETTINGS.windowBounds.height)),
    };

    return merged;
  }

  function save(partial) {
    const current = load();
    const next = sanitize({
      ...current,
      ...partial,
      windowBounds: partial && partial.windowBounds
        ? { ...current.windowBounds, ...partial.windowBounds }
        : current.windowBounds,
    });
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  return {
    filePath,
    load,
    save,
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  VALID_THEMES,
  createSettingsStore,
};
