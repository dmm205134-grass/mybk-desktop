/**
 * Normalizes Spotify, YouTube Music, and YouTube links for the background
 * WebContentsView music player and builds lightweight volume/transport/state scripts.
 */

const MUSIC_VIEW_DARK_CSS = `
  html, body {
    background: #121212 !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
  }
`;

function parseMusicUrl(rawUrl, options = {}) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Empty URL' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Đường dẫn nhạc không hợp lệ.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Chỉ hỗ trợ đường dẫn http:// hoặc https://.' };
  }

  const host = parsed.hostname.toLowerCase();
  const spotifyMode = options && options.spotifyMode === 'web' ? 'web' : 'embed';

  // Spotify (open.spotify.com/playlist/..., /album/..., /track/..., /embed/...)
  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const cleanPath = parsed.pathname.replace(/^\/intl-[a-z-]+/i, '');
    const match = cleanPath.match(/^\/(?:embed\/)?(playlist|album|track|artist|episode|show)\/([a-zA-Z0-9]+)/);
    if (spotifyMode === 'web') {
      const fullUrl = match ? `https://open.spotify.com/${match[1]}/${match[2]}` : trimmed;
      return {
        ok: true,
        provider: 'spotify',
        label: 'Spotify Web',
        compactHeight: 360,
        url: fullUrl,
      };
    }
    if (match) {
      const [, kind, id] = match;
      return {
        ok: true,
        provider: 'spotify',
        label: 'Spotify',
        compactHeight: kind === 'track' || kind === 'episode' ? 84 : 156,
        url: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      };
    }
    return {
      ok: true,
      provider: 'spotify',
      label: 'Spotify',
      compactHeight: 156,
      url: trimmed,
    };
  }

  // YouTube Music (music.youtube.com/...)
  if (host === 'music.youtube.com') {
    return {
      ok: true,
      provider: 'ytmusic',
      label: 'YouTube Music',
      compactHeight: 200,
      url: trimmed,
    };
  }

  // YouTube (youtube.com, www.youtube.com, m.youtube.com, youtu.be)
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  ) {
    return {
      ok: true,
      provider: 'youtube',
      label: 'YouTube',
      compactHeight: 200,
      url: trimmed,
    };
  }

  return {
    ok: false,
    error: 'Hãy dán link Spotify, YouTube Music hoặc YouTube.',
  };
}

/**
 * Enforces the user's low background volume on all <audio>/<video> tags.
 */
function buildMusicVolumeScript(volumePercent) {
  const vol = Math.min(1, Math.max(0, Number(volumePercent) / 100));
  return `(() => {
    window.__mybkTargetVol = ${vol.toFixed(3)};
    const applyVol = () => {
      const v = window.__mybkTargetVol;
      document.querySelectorAll('audio, video').forEach((m) => {
        try {
          if (Math.abs(m.volume - v) > 0.01) m.volume = v;
        } catch {}
      });
    };
    applyVol();
    if (!window.__mybkVolObserver) {
      window.__mybkVolObserver = setInterval(applyVol, 900);
    }
  })();`;
}

/**
 * Sends play-pause, next, prev, or seek commands to YouTube / YouTube Music / Spotify.
 */
function buildMusicControlScript(action, value = 0) {
  const safeAction = JSON.stringify(String(action || ''));
  const safeVal = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `(() => {
    const action = ${safeAction};
    const val = ${safeVal};
    const media = document.querySelector('video, audio');
    const clickFirst = (selectors) => {
      for (const sel of selectors) {
        const btn = document.querySelector(sel);
        if (btn) { btn.click(); return true; }
      }
      return false;
    };

    if (action === 'play-pause') {
      if (clickFirst([
        '[data-testid="play-pause-button"]',
        '#play-pause-button',
        '.ytp-play-button',
        'button[aria-label*="Play" i]',
        'button[aria-label*="Pause" i]',
        'button[aria-label*="Phát" i]',
        'button[aria-label*="Tạm dừng" i]',
      ])) return true;
      if (media) {
        if (media.paused) media.play().catch(() => {});
        else media.pause();
        return true;
      }
    } else if (action === 'next') {
      if (clickFirst([
        '.next-button',
        '.ytp-next-button',
        '[data-testid="skip-forward-button"]',
        'button[aria-label*="Next" i]',
        'button[aria-label*="Tiếp" i]',
      ])) return true;
      if (media && Number.isFinite(media.duration)) {
        media.currentTime = Math.min(media.duration - 1, media.currentTime + 15);
        return true;
      }
    } else if (action === 'prev') {
      if (clickFirst([
        '.previous-button',
        '.ytp-prev-button',
        '[data-testid="skip-back-button"]',
        'button[aria-label*="Previous" i]',
        'button[aria-label*="Trước" i]',
      ])) return true;
      if (media) {
        media.currentTime = Math.max(0, media.currentTime - 15);
        return true;
      }
    } else if (action === 'seek') {
      if (media && Number.isFinite(media.duration) && media.duration > 0) {
        media.currentTime = Math.min(media.duration, Math.max(0, val));
        return true;
      }
    }
    return false;
  })();`;
}

/**
 * Reads current playback progress and title from the background music view.
 */
function buildMusicStateReadScript() {
  return `(() => {
    const media = document.querySelector('video, audio');
    const titleEl =
      document.querySelector('yt-formatted-string.title.ytmusic-player-bar') ||
      document.querySelector('[data-testid="entityTitle"]') ||
      document.querySelector('h1.ytd-watch-metadata');
    const rawTitle = (titleEl && titleEl.textContent) || document.title || '';
    const title = rawTitle.replace(/\\s*-\\s*(YouTube Music|YouTube|Spotify)\\s*$/i, '').trim();
    if (!media) {
      return { hasMedia: false, playing: false, currentTime: 0, duration: 0, title };
    }
    return {
      hasMedia: true,
      playing: !media.paused && !media.ended,
      currentTime: Number.isFinite(media.currentTime) ? media.currentTime : 0,
      duration: Number.isFinite(media.duration) ? media.duration : 0,
      title,
    };
  })();`;
}

module.exports = {
  MUSIC_VIEW_DARK_CSS,
  parseMusicUrl,
  buildMusicVolumeScript,
  buildMusicControlScript,
  buildMusicStateReadScript,
};
