const https = require('https');
const path = require('path');
const { execFile } = require('child_process');

// Update check — reads the GitHub Releases API for the configured channel.
// No credentials are ever sent (public read-only endpoint). The renderer drives
// this via `update:check`; main performs the network call so CSP/connect-src
// never blocks it and no token/secret can leak into the page.
//
// Channel semantics:
//   - stable: compare against non-prerelease stable tags (v0.1.0)
//   - beta:   compare against b-prefixed beta releases (b0.7.4)
//   - alpha:  a-prefixed releases (a0.7.3); not offered as automatic beta updates
// Legacy v0.7.3-beta tags remain readable as beta releases.
// Both channels share the same generic result copy so manual checks read
// naturally regardless of channel.

const GITHUB_RELEASES_URL = 'https://api.github.com/repos/wb48105574/adi-silhouette/releases';
const REQUEST_TIMEOUT_MS = 8000;
const FALLBACK_PUBLISHED_VERSIONS = ['0.1.0'];

function compareVersions(a, b) {
  const strip = (value) =>
    String(value || '').trim().replace(/^[vab](?=\d)/i, '').replace(/[-+].*$/, '');
  const pa = strip(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = strip(b).split('.').map((n) => parseInt(n, 10) || 0);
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
  const raw = String(value || '').trim().replace(/^[vab](?=\d)/i, '');
  const match = /^(\d+(?:\.\d+){1,3})(?:[-+].*)?$/.exec(raw);
  return match ? match[1] : '';
}

function fetchJsonWithNode(url, timeoutMs) {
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

// Some Windows installations/corporate proxies have a root certificate that
// the Chromium/Node trust store does not recognise, while the native Windows
// trust store (used by curl.exe / Schannel) is fine. GitHub Releases reads are
// public and read-only; retry them through Windows' own curl before reporting
// an update/rollback-list failure. TLS verification stays enabled.
function fetchJsonWithWindowsCurl(url, timeoutMs) {
  const curlPath = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'curl.exe'
  );
  const seconds = Math.max(1, Math.ceil((Number(timeoutMs) || REQUEST_TIMEOUT_MS) / 1000));
  const args = [
    '--location',
    '--fail',
    '--silent',
    '--show-error',
    '--ssl-no-revoke',
    '--connect-timeout',
    '6',
    '--max-time',
    String(seconds),
    '-H',
    'User-Agent: ADI-Silhouette',
    '-H',
    'Accept: application/vnd.github+json',
    url
  ];
  return new Promise((resolve, reject) => {
    execFile(
      curlPath,
      args,
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: (Number(timeoutMs) || REQUEST_TIMEOUT_MS) + 1500,
        maxBuffer: 5 * 1024 * 1024
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '')
            .trim()
            .split(/\r?\n/)
            .pop();
          reject(new Error(detail || 'curl failed'));
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch (parseError) {
          reject(parseError);
        }
      }
    );
  });
}

async function fetchJson(url, timeoutMs) {
  try {
    return await fetchJsonWithNode(url, timeoutMs);
  } catch (nodeError) {
    try {
      return await fetchJsonWithWindowsCurl(url, timeoutMs);
    } catch (curlError) {
      const first = String(nodeError && nodeError.message ? nodeError.message : nodeError);
      const second = String(curlError && curlError.message ? curlError.message : curlError);
      throw new Error(`${first}；Windows 证书/curl 备用通道：${second}`);
    }
  }
}

// Parse a version tag into { version, channel, label }.
// Current naming: b0.7.4 (beta), a0.7.3 (alpha), v0.1.0 (stable).
// Legacy v0.7.3-beta / v0.7.3-alpha tags are accepted and displayed in the
// short prefixed form (b0.7.3 / a0.7.3).
function parseTag(tag) {
  const raw = String(tag || '').trim();
  const prefixed = /^([ab])(\d+\.\d+\.\d+)(?:[-+].*)?$/i.exec(raw);
  if (prefixed) {
    const prefix = prefixed[1].toLowerCase();
    return {
      version: prefixed[2],
      channel: prefix === 'b' ? 'beta' : 'alpha',
      label: prefix + prefixed[2]
    };
  }
  const match = /^v?(\d+\.\d+\.\d+)(?:-(.+))?$/i.exec(raw);
  if (!match) return null;
  const suffix = match[2] || '';
  let channel = 'stable';
  if (/^beta(?:$|[.-])/i.test(suffix)) channel = 'beta';
  else if (/^alpha(?:$|[.-])/i.test(suffix)) channel = 'alpha';
  else if (suffix) channel = suffix.toLowerCase();
  const label = channel === 'beta'
    ? `b${match[1]}`
    : (channel === 'alpha' ? `a${match[1]}` : match[1]);
  return { version: match[1], channel, label };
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

async function fetchPublishedReleases(options) {
  const timeoutMs =
    options && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : REQUEST_TIMEOUT_MS;
  const releases = await fetchJson(GITHUB_RELEASES_URL, timeoutMs);
  return Array.isArray(releases) ? releases : [];
}

// The update flow downloads the small official Setup exe, never a portable
// archive. Resolve it from the selected release and carry the size and GitHub's
// asset digest so the downloader can verify exactly what it received.
function installerFromRelease(release) {
  const assets = release && Array.isArray(release.assets) ? release.assets : [];
  const installer = assets.find((asset) =>
    asset &&
    !asset.draft &&
    /^ADI-Silhouette-Setup(?:-[A-Za-z0-9._-]+)?\.exe$/i.test(String(asset.name || '')) &&
    /^https:\/\//i.test(String(asset.browser_download_url || ''))
  );
  if (!installer) return null;
  const digest = String(installer.digest || '').trim();
  const match = /^sha256:([a-f0-9]{64})$/i.exec(digest);
  return {
    name: String(installer.name || ''),
    url: String(installer.browser_download_url || ''),
    size: Number(installer.size) || 0,
    sha256: match ? match[1].toLowerCase() : ''
  };
}

async function checkForUpdates(currentVersion, channel) {
  const releases = await fetchJson(GITHUB_RELEASES_URL, REQUEST_TIMEOUT_MS);
  const list = Array.isArray(releases) ? releases : [];

  if (channel === 'beta') {
    // Newest published release whose tag carries the "beta" channel.
    const betaReleases = list
      .map((release) => {
        const tag = parseTag(release.tag_name);
        return tag && tag.channel === 'beta' && !release.draft
          ? { ...tag, release }
          : null;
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
    const best = betaReleases[0];
    const latest = best.version;
    const display = best.label || latest;
    const installer = installerFromRelease(best.release);
    return {
      ok: true,
      upToDate: compareVersions(currentVersion, latest) >= 0,
      found: true,
      version: currentVersion,
      latest: display,
      latestVersion: display,
      htmlUrl: best.release.html_url || '',
      tag: best.release.tag_name || '',
      installer,
      message: compareVersions(currentVersion, latest) >= 0
        ? '已是最新发布版本。'
        : `发现新版本 ${display}。`
    };
  }

  // Stable/default: newest non-draft, non-prerelease stable tag.
  const stableReleases = list
    .map((release) => {
      if (release.prerelease || release.draft) return null;
      const tag = parseTag(release.tag_name);
      return tag && tag.channel === 'stable' ? { ...tag, release } : null;
    })
    .filter(Boolean);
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
  const best = stableReleases[0];
  const latest = best.version;
  const installer = installerFromRelease(best.release);
  return {
    ok: true,
    upToDate: compareVersions(currentVersion, latest) >= 0,
    found: true,
    version: currentVersion,
    latest,
    latestVersion: latest,
    htmlUrl: best.release.html_url || '',
    tag: best.release.tag_name || '',
    installer,
    message: compareVersions(currentVersion, latest) >= 0
      ? '已是最新发布版本。'
      : `发现新版本 ${latest}。`
  };
}

module.exports = {
  checkForUpdates,
  compareVersions,
  fetchJson,
  installerFromRelease,
  fetchPublishedReleases,
  fetchPublishedReleaseVersions,
  listPublishedVersionsFromReleases,
  normalizeVersion,
  parseTag,
  publishedVersionFromRelease,
  FALLBACK_PUBLISHED_VERSIONS
};
