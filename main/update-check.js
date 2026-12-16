const https = require('https');

// Update check — reads the GitHub Releases API for the configured channel.
// No credentials are ever sent (public read-only endpoint). The renderer drives
// this via `update:check`; main performs the network call so CSP/connect-src
// never blocks it and no token/secret can leak into the page.
//
// Channel semantics:
//   - stable: compare against non-prerelease stable tags (x.y.z).
//   - beta:   compare against tags carrying a beta channel (x.y.z-beta...).
// Both channels share the same generic result copy so manual checks read
// naturally regardless of channel.

const GITHUB_RELEASES_URL = 'https://api.github.com/repos/wb48105574/adi-silhouette/releases';
const REQUEST_TIMEOUT_MS = 8000;
const FALLBACK_PUBLISHED_VERSIONS = ['0.1.0'];

function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

function normalizeVersion(value) {
  const raw = String(value || '').trim().replace(/^v/i, '');
  const match = /^(\d+(?:\.\d+){1,3})(?:[-+].*)?$/.exec(raw);
  return match ? match[1] : '';
}

function fetchJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'ADI-Silhouette', Accept: 'application/vnd.github+json' } }, (response) => {
      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.resume();
        reject(new Error(`HTTP ${response.statusCode}`));
        return;
      }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on('error', reject);
    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error('timeout'));
    });
  });
}

// Parse a "0.7.0-beta" style channel tag into a comparable { version, channel }.
function parseTag(tag) {
  const match = /^v?(\d+\.\d+\.\d+)(?:-(.+))?$/.exec(String(tag || ''));
  if (!match) return null;
  return { version: match[1], channel: match[2] || 'stable' };
}

function publishedVersionFromRelease(release) {
  if (!release || release.draft) return '';
  const parsed = parseTag(release.tag_name);
  if (parsed && parsed.version) return parsed.version;
  return normalizeVersion(release.tag_name);
}

function listPublishedVersionsFromReleases(releases) {
  const list = Array.isArray(releases) ? releases : [];
  const seen = new Set();
  const out = [];
  for (const release of list) {
    const version = publishedVersionFromRelease(release);
    if (!version || seen.has(version)) continue;
    seen.add(version);
    out.push(version);
  }
  out.sort((a, b) => compareVersions(b, a));
  return out;
}

async function fetchPublishedReleaseVersions(options) {
  const timeoutMs =
    options && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : REQUEST_TIMEOUT_MS;
  const releases = await fetchJson(GITHUB_RELEASES_URL, timeoutMs);
  return listPublishedVersionsFromReleases(releases);
}

async function checkForUpdates(currentVersion, channel) {
  const releases = await fetchJson(GITHUB_RELEASES_URL, REQUEST_TIMEOUT_MS);
  const list = Array.isArray(releases) ? releases : [];

  if (channel === 'beta') {
    // Newest published release whose tag carries the "beta" channel.
    const betaReleases = list
      .map((release) => {
        const tag = parseTag(release.tag_name);
        return tag && tag.channel === 'beta' && !release.draft ? tag : null;
      })
      .filter(Boolean);
    if (betaReleases.length === 0) {
      return {
        ok: true,
        upToDate: true,
        found: false,
        version: currentVersion,
        latest: null,
        message: '已是最新发布版本。'
      };
    }
    betaReleases.sort((a, b) => compareVersions(b.version, a.version));
    const latest = betaReleases[0].version;
    return {
      ok: true,
      upToDate: compareVersions(currentVersion, latest) >= 0,
      found: true,
      version: currentVersion,
      latest,
      latestVersion: latest,
      message: compareVersions(currentVersion, latest) >= 0
        ? '已是最新发布版本。'
        : `发现新版本 ${latest}。`
    };
  }

  // Stable/default: newest non-draft, non-prerelease stable tag.
  const stableReleases = list
    .map((release) => (release.prerelease || release.draft ? null : parseTag(release.tag_name)))
    .filter((tag) => tag && tag.channel === 'stable');
  if (stableReleases.length === 0) {
    return {
      ok: true,
      upToDate: true,
      found: false,
      version: currentVersion,
      latest: null,
      message: '已是最新发布版本。'
    };
  }
  stableReleases.sort((a, b) => compareVersions(b.version, a.version));
  const latest = stableReleases[0].version;
  return {
    ok: true,
    upToDate: compareVersions(currentVersion, latest) >= 0,
    found: true,
    version: currentVersion,
    latest,
    latestVersion: latest,
    message: compareVersions(currentVersion, latest) >= 0
      ? '已是最新发布版本。'
      : `发现新版本 ${latest}。`
  };
}

module.exports = {
  checkForUpdates,
  compareVersions,
  fetchPublishedReleaseVersions,
  listPublishedVersionsFromReleases,
  normalizeVersion,
  publishedVersionFromRelease,
  FALLBACK_PUBLISHED_VERSIONS
};
