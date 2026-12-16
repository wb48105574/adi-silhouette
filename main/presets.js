const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { loadSettings } = require('./settings');

// The presets directory can be overridden via settings.json `presetsDir`
// (empty string = default `userData`). All reads/writes resolve through this
// function so a relocated presets.json keeps working across restarts.
function presetsDir() {
  const settings = loadSettings();
  if (settings.presetsDir && typeof settings.presetsDir === 'string') {
    return settings.presetsDir;
  }
  return app.getPath('userData');
}

function presetsPath() {
  return path.join(presetsDir(), 'presets.json');
}

function loadPresets() {
  try {
    const raw = fs.readFileSync(presetsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    const normalized = normalizePresets({
      userPresets: Array.isArray(parsed.userPresets) ? parsed.userPresets : [],
      lastState: parsed.lastState && typeof parsed.lastState === 'object' ? parsed.lastState : null
    });
    if (normalized.changed) {
      // Persist the one-time migration so the rename/drop survives on disk,
      // not just in memory. Spread the original parsed object first so any
      // unknown top-level fields are preserved verbatim.
      const next = { ...parsed, userPresets: normalized.userPresets, lastState: normalized.lastState };
      try {
        savePresets(next);
      } catch (error) {
        // Migration is still applied in memory this run; a later successful
        // save (e.g. a user preset edit) will also write the cleaned data.
      }
    }
    return { userPresets: normalized.userPresets, lastState: normalized.lastState };
  } catch (error) {
    return { userPresets: [], lastState: null };
  }
}

// Beta 7 one-time data cleanup applied on load (idempotent, protects user
// presets and their history):
//  - Rename the legacy user preset「1」(id user-1797326853503) to「月白剪影」,
//    keeping its id and every parameter.
//  - Drop any user preset named「动态 · 无上限（测试）」or「参考 · 白柱频谱」
//    (these built-ins were removed in Beta 7; a leftover user copy should not
//    resurface them).
//  - If lastState points at a removed preset id, fall back to a safe built-in.
const REMOVED_PRESET_NAMES = ['动态 · 无上限（测试）', '参考 · 白柱频谱'];
const LEGACY_PRESET_ID = 'user-1797326853503';
const LEGACY_PRESET_RENAME = '月白剪影';

function normalizePresets(data) {
  let changed = false;
  const userPresets = [];
  for (const preset of data.userPresets || []) {
    if (REMOVED_PRESET_NAMES.includes(preset.name)) {
      changed = true;
      continue;
    }
    const item = { ...preset };
    if (item.id === LEGACY_PRESET_ID && item.name === '1') {
      item.name = LEGACY_PRESET_RENAME;
      changed = true;
    }
    userPresets.push(item);
  }

  let lastState = data.lastState || null;
  if (lastState && lastState.__presetId) {
    const known =
      ['builtin-ambient', 'builtin-minimal', 'builtin-mirror', 'builtin-player-strip',
        'builtin-waveform'].includes(lastState.__presetId) ||
      userPresets.some((item) => item.id === lastState.__presetId);
    if (!known) {
      lastState = { ...lastState };
      delete lastState.__presetId;
      changed = true;
    }
  }

  return { userPresets, lastState, changed };
}

function savePresets(data) {
  const target = presetsPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(temporary, target);
  return true;
}

// Migrate presets.json from `fromDir` to `toDir`. Returns
// { ok: true } or { ok: false, error }. Never leaves a partially-migrated
// state: copies first, verifies, then removes the source only on success.
function migratePresets(fromDir, toDir) {
  const source = path.join(fromDir, 'presets.json');
  const target = path.join(toDir, 'presets.json');
  if (!fs.existsSync(source)) {
    return { ok: true, moved: false };
  }
  fs.mkdirSync(toDir, { recursive: true });

  let sourceData;
  try {
    sourceData = JSON.parse(fs.readFileSync(source, 'utf8'));
  } catch (error) {
    return { ok: false, error: 'source-unreadable' };
  }

  // If the target already has a presets.json, merge: same-id presets keep the
  // disk (target) version, missing ids are appended from the source.
  let targetData = { userPresets: [], lastState: null };
  if (fs.existsSync(target)) {
    try {
      targetData = JSON.parse(fs.readFileSync(target, 'utf8'));
    } catch (error) {
      targetData = { userPresets: [], lastState: null };
    }
  }

  const mergedUserPresets = [...(targetData.userPresets || [])];
  for (const incoming of sourceData.userPresets || []) {
    if (!mergedUserPresets.some((item) => item.id === incoming.id)) {
      mergedUserPresets.push(incoming);
    }
  }
  const merged = {
    userPresets: mergedUserPresets,
    lastState: sourceData.lastState || targetData.lastState || null
  };

  // Write merged target atomically.
  const temporary = `${target}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(merged, null, 2), 'utf8');
    fs.renameSync(temporary, target);
  } catch (error) {
    return { ok: false, error: 'target-write-failed' };
  }

  // Remove the source only after the target write succeeded.
  try {
    fs.unlinkSync(source);
  } catch (error) {
    // Target is already correct; a stale source is acceptable (rollback-safe).
    return { ok: true, moved: true, sourceCleanupFailed: true };
  }
  return { ok: true, moved: true };
}

module.exports = {
  presetsDir,
  presetsPath,
  loadPresets,
  savePresets,
  migratePresets,
  normalizePresets
};
