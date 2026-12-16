const fs = require('fs');
const path = require('path');
const { app } = require('electron');

// Persisted app settings live in userData/settings.json (separate from
// presets.json so the two concerns stay independent). Keys:
//   defaultExportDir : absolute path or "" (system Videos default)
//   presetsDir       : absolute path or "" (userData default)
//   autoUpdateCheck  : boolean (default true)
//   suppressUpdatePrompts : boolean (default false) — keep checking quietly
//                      but do not show update prompts until the checkbox is
//                      turned off again (manual checks still show their result)
//   closeBehavior        : 'ask' | 'hide' | 'quit' (default 'ask') — window
//                      close action; 'ask' prompts renderer on each close
const SETTINGS_FILE = 'settings.json';

function settingsPath() {
  return path.join(app.getPath('userData'), SETTINGS_FILE);
}

function defaults() {
  return {
    defaultExportDir: '',
    presetsDir: '',
    autoUpdateCheck: true,
    suppressUpdatePrompts: false,
    closeBehavior: 'ask'
  };
}

function loadSettings() {
  const fallback = defaults();
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    const closeBehavior =
      parsed.closeBehavior === 'hide' || parsed.closeBehavior === 'quit' || parsed.closeBehavior === 'ask'
        ? parsed.closeBehavior
        : fallback.closeBehavior;
    return {
      defaultExportDir:
        typeof parsed.defaultExportDir === 'string' ? parsed.defaultExportDir : fallback.defaultExportDir,
      presetsDir: typeof parsed.presetsDir === 'string' ? parsed.presetsDir : fallback.presetsDir,
      autoUpdateCheck:
        typeof parsed.autoUpdateCheck === 'boolean' ? parsed.autoUpdateCheck : fallback.autoUpdateCheck,
      suppressUpdatePrompts:
        typeof parsed.suppressUpdatePrompts === 'boolean'
          ? parsed.suppressUpdatePrompts
          : fallback.suppressUpdatePrompts,
      closeBehavior
    };
  } catch (error) {
    return fallback;
  }
}

function saveSettings(settings) {
  const target = settingsPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2), 'utf8');
  fs.renameSync(temporary, target);
  return true;
}

// ---------------------------------------------------------------------------
// Path validation (4 classes per design spec §2.3). Returns { ok, error? }.
// An empty string means "unset" and is handled by callers as a fallback, so it
// is treated as valid here.
// ---------------------------------------------------------------------------
const WINDOWS_ILLEGAL_CHARS = /[<>:"|?*\u0000-\u001f]/;

function validateDirectory(dir) {
  if (typeof dir !== 'string') {
    return { ok: false, error: 'not-a-string' };
  }
  if (dir === '') {
    return { ok: true };
  }
  if (!path.isAbsolute(dir)) {
    return { ok: false, error: 'not-absolute' };
  }
  if (WINDOWS_ILLEGAL_CHARS.test(dir)) {
    return { ok: false, error: 'illegal-chars' };
  }
  let stats;
  try {
    stats = fs.statSync(dir);
  } catch (error) {
    return { ok: false, error: 'not-exist' };
  }
  if (!stats.isDirectory()) {
    return { ok: false, error: 'not-directory' };
  }
  // Write-permission probe: try to create + remove a temp file.
  const probe = path.join(dir, `.adi-write-probe-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  try {
    fs.writeFileSync(probe, '', 'utf8');
    fs.unlinkSync(probe);
  } catch (error) {
    return { ok: false, error: 'no-write' };
  }
  return { ok: true };
}

// Error → user-facing message (design spec §2.4).
function validationMessage(code) {
  switch (code) {
    case 'not-exist':
      return '所选位置不存在，请重新选择。';
    case 'not-directory':
      return '所选位置不是文件夹。';
    case 'no-write':
      return '没有该位置的写入权限，请换一个位置。';
    case 'illegal-chars':
      return '路径包含非法字符，无法使用。';
    case 'not-absolute':
      return '路径必须是绝对路径。';
    default:
      return '所选位置不可用。';
  }
}

module.exports = {
  loadSettings,
  saveSettings,
  defaults,
  validateDirectory,
  validationMessage
};
