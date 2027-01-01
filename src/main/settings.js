const fs = require('fs');
const path = require('path');
const { DEFAULT_KEYBINDINGS, sanitizeKeybindings } = require('./keybindings');

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'dark', // 'dark' | 'light' | 'original'
  darkPreset: 'vscode-agy', // 'vscode-agy' | 'aurora' | 'carbon'
  wallpaper: {
    enabled: false,
    source: '', // local file data/path or https:// URL
    posX: 50,   // 0..100 (%)
    posY: 50,   // 0..100 (%)
    zoom: 100,  // 100..200 (%)
    dim: 45,    // 0..85 (%) dark overlay for readability
    blur: 0,    // 0..24 (px) — 0 keeps 4K images razor-sharp
    rotation: 0, // 0 | 90 | 180 | 270 (degrees)
  },
  music: {
    mode: 'ambient', // 'ambient' | 'custom'
    customUrl: '',   // Spotify or YouTube / YouTube Music URL
    volume: 18,      // 0..100 (%) — gentle low volume for studying
    spotifyMode: 'embed', // 'embed' | 'web' (Full Web Player)
  },
  pomodoro: {
    focusMin: 25,
    breakMin: 5,
  },
  keybindings: DEFAULT_KEYBINDINGS,
  minimizeToTray: true,
  splitRatio: 0.52,
  copilotRatio: 0.68,
  autoLogin: true,
  remoteSelectorUrl: '',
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
const VALID_DARK_PRESETS = new Set(['vscode-agy', 'aurora', 'carbon']);

function createSettingsStore(baseDir) {
  const filePath = path.join(baseDir, 'settings.json');

  function makeDefaults() {
    return {
      ...DEFAULT_SETTINGS,
      wallpaper: { ...DEFAULT_SETTINGS.wallpaper },
      music: { ...DEFAULT_SETTINGS.music },
      pomodoro: { ...DEFAULT_SETTINGS.pomodoro },
      keybindings: { ...DEFAULT_KEYBINDINGS },
      windowBounds: { ...DEFAULT_SETTINGS.windowBounds },
    };
  }

  function load() {
    try {
      if (!fs.existsSync(filePath)) {
        return makeDefaults();
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return sanitize(parsed);
    } catch {
      return makeDefaults();
    }
  }

  function clamp(val, min, max, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }

  function sanitize(input) {
    const merged = {
      ...DEFAULT_SETTINGS,
      ...(input && typeof input === 'object' ? input : {}),
    };

    if (!VALID_THEMES.has(merged.theme)) {
      merged.theme = DEFAULT_SETTINGS.theme;
    }
    if (!VALID_DARK_PRESETS.has(merged.darkPreset)) {
      merged.darkPreset = DEFAULT_SETTINGS.darkPreset;
    }

    const wp = merged.wallpaper && typeof merged.wallpaper === 'object'
      ? merged.wallpaper
      : DEFAULT_SETTINGS.wallpaper;
    const rawRot = Number(wp.rotation);
    const normalizedRot = Number.isFinite(rawRot)
      ? ((((Math.round(rawRot / 90) * 90) % 360) + 360) % 360)
      : 0;
    merged.wallpaper = {
      enabled: Boolean(wp.enabled && wp.source),
      source: typeof wp.source === 'string' ? wp.source.trim() : '',
      posX: clamp(wp.posX, 0, 100, 50),
      posY: clamp(wp.posY, 0, 100, 50),
      zoom: clamp(wp.zoom, 100, 200, 100),
      dim: clamp(wp.dim, 0, 85, 45),
      blur: clamp(wp.blur, 0, 24, 0),
      rotation: normalizedRot,
    };

    const mus = merged.music && typeof merged.music === 'object'
      ? merged.music
      : DEFAULT_SETTINGS.music;
    const cleanUrl = typeof mus.customUrl === 'string' ? mus.customUrl.trim() : '';
    merged.music = {
      mode: mus.mode === 'custom' && cleanUrl ? 'custom' : 'ambient',
      customUrl: cleanUrl,
      volume: clamp(mus.volume, 0, 100, 18),
      spotifyMode: mus.spotifyMode === 'web' ? 'web' : 'embed',
    };

    const pomo = merged.pomodoro && typeof merged.pomodoro === 'object'
      ? merged.pomodoro
      : DEFAULT_SETTINGS.pomodoro;
    merged.pomodoro = {
      focusMin: Math.round(clamp(pomo.focusMin, 5, 120, 25)),
      breakMin: Math.round(clamp(pomo.breakMin, 1, 60, 5)),
    };

    merged.keybindings = sanitizeKeybindings(input && input.keybindings);

    merged.minimizeToTray = merged.minimizeToTray !== false;
    merged.splitRatio = Math.round(clamp(merged.splitRatio, 0.3, 0.7, 0.52) * 100) / 100;
    merged.copilotRatio = Math.round(clamp(merged.copilotRatio, 0.5, 0.8, 0.68) * 100) / 100;

    merged.autoLogin = Boolean(merged.autoLogin);
    const rawSelectorUrl = typeof merged.remoteSelectorUrl === 'string' ? merged.remoteSelectorUrl.trim() : '';
    let safeSelectorUrl = '';
    if (rawSelectorUrl && rawSelectorUrl.length <= 512) {
      try {
        const parsed = new URL(rawSelectorUrl);
        if (parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password) {
          safeSelectorUrl = rawSelectorUrl;
        }
      } catch {
        safeSelectorUrl = '';
      }
    }
    merged.remoteSelectorUrl = safeSelectorUrl;
    merged.sidebarCollapsed = Boolean(merged.sidebarCollapsed);
    merged.sidebarHidden = Boolean(merged.sidebarHidden);
    merged.mybkExpanded = Boolean(merged.mybkExpanded);
    if (typeof merged.lastTab !== 'string' || !merged.lastTab.trim()) {
      merged.lastTab = DEFAULT_SETTINGS.lastTab;
    }

    merged.zoomFactor = clamp(merged.zoomFactor, 0.7, 1.5, 1.0);

    const bounds = merged.windowBounds && typeof merged.windowBounds === 'object'
      ? merged.windowBounds
      : DEFAULT_SETTINGS.windowBounds;
    merged.windowBounds = {
      width: clamp(bounds.width, 900, 3840, DEFAULT_SETTINGS.windowBounds.width),
      height: clamp(bounds.height, 620, 2160, DEFAULT_SETTINGS.windowBounds.height),
    };

    return merged;
  }

  function save(partial) {
    const current = load();
    const next = sanitize({
      ...current,
      ...partial,
      wallpaper: partial && partial.wallpaper
        ? { ...current.wallpaper, ...partial.wallpaper }
        : current.wallpaper,
      music: partial && partial.music
        ? { ...current.music, ...partial.music }
        : current.music,
      pomodoro: partial && partial.pomodoro
        ? { ...current.pomodoro, ...partial.pomodoro }
        : current.pomodoro,
      keybindings: partial && partial.keybindings
        ? { ...current.keybindings, ...partial.keybindings }
        : current.keybindings,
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
