const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { compareVersions, normalizeVersion } = require('./update-check');

// Offline rollback cache. Old portable builds are unpacked here by the user,
// the installer or the release tooling, one directory per version:
//   userData/rollbacks/0.7.0-beta/ADISilhouette/ADI Silhouette.exe
//   userData/rollbacks/0.1.0/ADISilhouette/ADI Silhouette.exe
// A direct exe inside the version directory is accepted too. Nothing is
// downloaded here; rollback must keep working when GitHub is unreachable.
//
// Beta 0.7.3: only versions published on GitHub Releases are exposed/allowed.
// The caller provides the published whitelist (or a safe fallback).

function rollbackRoot() {
  return path.join(app.getPath('userData'), 'rollbacks');
}

function ensureRollbackRoot() {
  const root = rollbackRoot();
  fs.mkdirSync(root, { recursive: true });
  return root;
}

function versionLabel(version) {
  const raw = String(version || '');
  const prefixed = /^([ab])(\d+\.\d+\.\d+(?:[-+].*)?)$/i.exec(raw);
  if (prefixed) {
    return `${prefixed[1].toLowerCase() === 'a' ? 'Alpha' : 'Beta'} ${prefixed[2]}`;
  }
  const isBeta = /(?:^|[-_.])beta\d*(?:$|[-_.])/i.test(raw);
  const isAlpha = /(?:^|[-_.])alpha\d*(?:$|[-_.])/i.test(raw);
  const clean = raw.replace(/[-_.]?(?:beta|alpha)\d*.*$/i, '') || raw;
  if (isBeta) return `Beta ${clean}`;
  if (isAlpha) return `Alpha ${clean}`;
  return `正式版 ${clean}`;
}

function normalizeRollbackVersion(value) {
  const normalized = normalizeVersion(value);
  if (normalized) return normalized;
  return String(value || '').trim().replace(/^v/i, '');
}

function readVersion(dir) {
  try {
    return fs.readFileSync(path.join(dir, 'version.txt'), 'utf8').trim();
  } catch (_error) {
    return '';
  }
}

function findAppInDirectory(versionDir) {
  const direct = path.join(versionDir, 'ADI Silhouette.exe');
  const nestedDir = path.join(versionDir, 'ADISilhouette');
  const nested = path.join(nestedDir, 'ADI Silhouette.exe');
  if (fs.existsSync(nested)) {
    return { executable: nested, appDir: nestedDir, version: readVersion(nestedDir) };
  }
  if (fs.existsSync(direct)) {
    return { executable: direct, appDir: versionDir, version: readVersion(versionDir) };
  }
  return null;
}

function listRollbacks() {
  let entries;
  try {
    entries = fs.readdirSync(rollbackRoot(), { withFileTypes: true });
  } catch (_error) {
    return [];
  }
  const versions = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(rollbackRoot(), entry.name);
    const found = findAppInDirectory(dir);
    if (!found) continue;
    const version = normalizeRollbackVersion(found.version || entry.name);
    if (!version) continue;
    versions.push({
      version,
      label: versionLabel(version),
      folder: entry.name,
      executable: found.executable,
      appDir: found.appDir
    });
  }
  versions.sort((a, b) => compareVersions(b.version, a.version));
  return versions;
}

function filterRollbacksByPublished(versions, publishedVersions) {
  const allowed = new Set(
    (Array.isArray(publishedVersions) ? publishedVersions : [])
      .map((item) => normalizeRollbackVersion(item))
      .filter(Boolean)
  );
  if (allowed.size === 0) return [];
  return (Array.isArray(versions) ? versions : []).filter((entry) => allowed.has(normalizeRollbackVersion(entry.version)));
}

function listPublishedRollbacks(publishedVersions) {
  return filterRollbacksByPublished(listRollbacks(), publishedVersions);
}

function findRollback(version, publishedVersions) {
  const wanted = normalizeRollbackVersion(version);
  if (!wanted) return null;
  const pool = Array.isArray(publishedVersions) ? listPublishedRollbacks(publishedVersions) : listRollbacks();
  return pool.find((entry) => normalizeRollbackVersion(entry.version) === wanted) || null;
}

module.exports = {
  rollbackRoot,
  ensureRollbackRoot,
  listRollbacks,
  listPublishedRollbacks,
  filterRollbacksByPublished,
  findRollback,
  versionLabel,
  normalizeRollbackVersion
};
