/**
 * Normalizes Spotify, YouTube Music, and YouTube links for the background
 * WebContentsView music player and builds a lightweight volume-control script.
 */

function parseMusicUrl(rawUrl) {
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

  // Spotify (open.spotify.com/playlist/..., /album/..., /track/..., /embed/...)
  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const cleanPath = parsed.pathname.replace(/^\/intl-[a-z-]+/i, '');
    const match = cleanPath.match(/^\/(?:embed\/)?(playlist|album|track|artist|episode|show)\/([a-zA-Z0-9]+)/);
    if (match) {
      const [, kind, id] = match;
      return {
        ok: true,
        provider: 'spotify',
        label: 'Spotify',
        url: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      };
    }
    return {
      ok: true,
      provider: 'spotify',
      label: 'Spotify',
      url: trimmed,
    };
  }

  // YouTube Music (music.youtube.com/...)
  if (host === 'music.youtube.com') {
    return {
      ok: true,
      provider: 'ytmusic',
      label: 'YouTube Music',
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
      url: trimmed,
    };
  }

  return {
    ok: false,
    error: 'Hãy dán link Spotify, YouTube Music hoặc YouTube.',
  };
}

/**
 * Generates an idempotent JS snippet injected into the music WebContentsView
 * to smoothly enforce the user's low background volume on all <audio>/<video> tags.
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

module.exports = {
  parseMusicUrl,
  buildMusicVolumeScript,
};
