/**
 * Lightweight GitHub Releases Auto-Updater for MyBK Desktop.
 * Checks releases/latest on GitHub, compares semver, downloads the Windows Setup .exe
 * with live progress callbacks, and launches the installer cleanly.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_REPO = 'dmm205134-grass/mybk-desktop';

function parseSemver(raw) {
  const clean = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10));
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

/**
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function pickSetupAsset(assets) {
  if (!Array.isArray(assets)) return null;
  const setup = assets.find(
    (a) => a && typeof a.name === 'string' && /setup.*\.exe$/i.test(a.name) && a.browser_download_url
  );
  if (setup) return setup;
  return (
    assets.find((a) => a && typeof a.name === 'string' && /\.exe$/i.test(a.name) && a.browser_download_url) ||
    null
  );
}

async function checkForUpdates({ currentVersion, repo = DEFAULT_REPO, fetchImpl = global.fetch }) {
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'Fetch API không khả dụng.' };
  }
  const url = `https://api.github.com/repos/${repo}/releases/latest`;
  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `MyBK-Desktop/${currentVersion}`,
      },
    });
    if (!res.ok) {
      return { ok: false, error: `GitHub API lỗi HTTP ${res.status}` };
    }
    const release = await res.json();
    const latestTag = String(release.tag_name || '').trim();
    const latestVersion = latestTag.replace(/^v/i, '');
    const hasUpdate = Boolean(latestVersion && compareSemver(latestVersion, currentVersion) > 0);
    const asset = pickSetupAsset(release.assets);

    return {
      ok: true,
      hasUpdate,
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: release.name || `MyBK Desktop v${latestVersion}`,
      releaseUrl: release.html_url || `https://github.com/${repo}/releases/latest`,
      downloadUrl: asset ? asset.browser_download_url : null,
      assetName: asset ? asset.name : null,
      assetSize: asset ? Number(asset.size) || 0 : 0,
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Không thể kiểm tra cập nhật.' };
  }
}

async function downloadUpdateInstaller({
  downloadUrl,
  assetName = 'MyBK-Desktop-Setup.exe',
  onProgress,
  fetchImpl = global.fetch,
}) {
  if (!downloadUrl) {
    throw new Error('Không tìm thấy link tải bộ cài.');
  }
  const res = await fetchImpl(downloadUrl, {
    headers: { 'User-Agent': 'MyBK-Desktop-Updater' },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Tải bộ cài thất bại (HTTP ${res.status})`);
  }

  const totalBytes = Number(res.headers.get('content-length')) || 0;
  const safeName = path.basename(assetName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const destDir = path.join(os.tmpdir(), 'mybk-desktop-updates');
  fs.mkdirSync(destDir, { recursive: true });
  const destPath = path.join(destDir, safeName);

  const fileStream = fs.createWriteStream(destPath);
  const reader = res.body.getReader();
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      fileStream.write(Buffer.from(value));
      if (typeof onProgress === 'function') {
        const percent = totalBytes > 0 ? Math.min(100, Math.round((received / totalBytes) * 100)) : 0;
        onProgress({ received, totalBytes, percent });
      }
    }
  } finally {
    await new Promise((resolve) => fileStream.end(resolve));
  }

  return destPath;
}

module.exports = {
  compareSemver,
  pickSetupAsset,
  checkForUpdates,
  downloadUpdateInstaller,
};
