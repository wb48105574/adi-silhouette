const { app, BrowserWindow, dialog, ipcMain, Menu, shell, Tray, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { Worker } = require('worker_threads');
const { getFfmpegPath, assertFfmpeg, transcodeToWav } = require('./main/ffmpeg');
const { loadPresets, savePresets, migratePresets, presetsDir } = require('./main/presets');
const {
  loadSettings,
  saveSettings,
  defaults: settingsDefaults,
  validateDirectory,
  validationMessage
} = require('./main/settings');
const { checkForUpdates, fetchPublishedReleaseVersions, FALLBACK_PUBLISHED_VERSIONS } = require('./main/update-check');
const {
  ensureRollbackRoot,
  listRollbacks,
  listPublishedRollbacks,
  findRollback,
  rollbackRoot
} = require('./main/rollbacks');
const {
  fetchRollbackCandidates,
  prepareRelease,
  launchRollbackSwap,
  rollbackStagingBase
} = require('./main/online-rollback');
const {
  downloadUpdateInstaller,
  validateInstallerInfo
} = require('./main/update-installer');

const APP_NAME = 'ADI Silhouette';
const LEGACY_APP_NAME = 'Spectrum Studio';
app.setName(APP_NAME);

// Keep the existing user's preset "1" and saved appearance after the rename.
// Only seed the new profile when it has no presets yet; never overwrite it.
function migrateLegacyUserData() {
  const appData = app.getPath('appData');
  const current = path.join(appData, APP_NAME);
  const legacy = path.join(appData, LEGACY_APP_NAME);
  app.setPath('userData', current);
  if (!fs.existsSync(legacy) || fs.existsSync(path.join(current, 'presets.json'))) {
    return;
  }
  fs.mkdirSync(current, { recursive: true });
  for (const entry of ['presets.json', 'Preferences', 'Local State', 'Local Storage', 'Session Storage']) {
    const source = path.join(legacy, entry);
    const target = path.join(current, entry);
    try {
      if (fs.existsSync(source) && !fs.existsSync(target)) {
        fs.cpSync(source, target, { recursive: true, force: false, errorOnExist: false });
      }
    } catch (error) {
      console.error(`Could not migrate ${entry}:`, error.message);
    }
  }
}
migrateLegacyUserData();

let mainWindow = null;
let exportWorker = null;
let exportBusy = false;
let tray = null;
let isQuitting = false;
let closeChoiceResolver = null;
let publishedRollbackVersionsCache = null;
let publishedRollbackVersionsCacheAt = 0;
const PUBLISHED_ROLLBACK_CACHE_TTL_MS = 5 * 60 * 1000;
let rollbackJob = null;
let updateInstallerJob = null;
let rollbackListCache = null;
const ROLLBACK_LIST_CACHE_TTL_MS = 60 * 1000;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#0b0d12',
    title: APP_NAME,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', (event) => {
    // Prevent recursion when we call app.quit() / win.close() intentionally.
    void handleWindowCloseRequest(event);
  });
  mainWindow.on('closed', () => {
    resolveCloseChoice(null);
    mainWindow = null;
  });
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function normalizeCloseBehavior(value) {
  return value === 'hide' || value === 'quit' || value === 'ask' ? value : 'ask';
}

function isMainWindowUsable() {
  return mainWindow && !mainWindow.isDestroyed();
}

function showMainWindow() {
  if (!isMainWindowUsable()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function getAppIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png'),
    path.join(__dirname, 'build', 'icon.png'),
    path.join(__dirname, 'build', 'icon.ico'),
    process.execPath
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (candidate === process.execPath || fs.existsSync(candidate)) return candidate;
    } catch (_error) {
      // try next candidate
    }
  }
  return process.execPath;
}

function createTray() {
  if (tray || process.platform !== 'win32') return tray;
  const iconPath = getAppIconPath();
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty() && iconPath !== process.execPath) {
    image = nativeImage.createFromPath(process.execPath);
  }
  if (image.isEmpty()) {
    image = nativeImage.createEmpty();
  }
  tray = new Tray(image);
  tray.setToolTip(APP_NAME);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示窗口',
      click: () => showMainWindow()
    },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => showMainWindow());
  return tray;
}

function destroyTray() {
  if (!tray) return;
  try {
    tray.destroy();
  } catch (_error) {
    // ignore tray destroy errors on shutdown
  }
  tray = null;
}

function waitForCloseChoice() {
  if (closeChoiceResolver) {
    return closeChoiceResolver.promise;
  }
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  closeChoiceResolver = { promise, resolve };
  return promise;
}

function resolveCloseChoice(payload) {
  if (!closeChoiceResolver) return false;
  const resolver = closeChoiceResolver;
  closeChoiceResolver = null;
  resolver.resolve(payload || null);
  return true;
}

async function requestCloseChoiceFromRenderer() {
  if (!isMainWindowUsable()) return { action: 'quit', remember: false, source: 'no-window' };
  send('app:close-requested', {
    defaultAction: 'hide',
    rememberDefault: true
  });
  const choice = await waitForCloseChoice();
  const action = choice && (choice.action === 'hide' || choice.action === 'quit') ? choice.action : null;
  if (!action) return { action: 'cancel', remember: false, source: 'renderer' };
  return { action, remember: choice.remember === true, source: 'renderer' };
}

async function handleWindowCloseRequest(event) {
  if (isQuitting) return;
  const settings = loadSettings();
  const behavior = normalizeCloseBehavior(settings.closeBehavior);
  if (behavior === 'quit') {
    isQuitting = true;
    return;
  }
  event.preventDefault();

  if (behavior === 'hide') {
    createTray();
    if (isMainWindowUsable()) mainWindow.hide();
    return;
  }

  const choice = await requestCloseChoiceFromRenderer();
  if (choice.action === 'cancel') {
    return;
  }
  if (choice.remember) {
    const next = loadSettings();
    next.closeBehavior = choice.action;
    saveSettings(next);
  }
  if (choice.action === 'hide') {
    createTray();
    if (isMainWindowUsable()) mainWindow.hide();
    return;
  }
  isQuitting = true;
  app.quit();
}

async function getPublishedRollbackVersions(options) {
  const force = options && options.force === true;
  const now = Date.now();
  if (!force && Array.isArray(publishedRollbackVersionsCache) && (now - publishedRollbackVersionsCacheAt) < PUBLISHED_ROLLBACK_CACHE_TTL_MS) {
    return { versions: publishedRollbackVersionsCache, source: 'cache' };
  }
  try {
    const versions = await fetchPublishedReleaseVersions({ timeoutMs: 5000 });
    const safe = Array.isArray(versions) && versions.length > 0 ? versions : FALLBACK_PUBLISHED_VERSIONS.slice();
    publishedRollbackVersionsCache = safe;
    publishedRollbackVersionsCacheAt = now;
    return { versions: safe, source: 'github' };
  } catch (_error) {
    const fallback = Array.isArray(publishedRollbackVersionsCache) && publishedRollbackVersionsCache.length > 0
      ? publishedRollbackVersionsCache
      : FALLBACK_PUBLISHED_VERSIONS.slice();
    return { versions: fallback, source: 'fallback', offline: true };
  }
}

// Resolve the effective default export directory (setting first, then the OS
// Videos directory). If the configured path became invalid, fall back to the
// system Videos directory rather than opening a broken dialog.
function defaultExportDir() {
  const settings = loadSettings();
  if (settings.defaultExportDir) {
    const check = validateDirectory(settings.defaultExportDir);
    if (check.ok) {
      return settings.defaultExportDir;
    }
  }
  return '';
}

function safeFileName(name) {
  return String(name || 'audio')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

ipcMain.handle('dialog:openAudio', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择音频文件',
    properties: ['openFile'],
    filters: [
      {
        name: '音频文件',
        extensions: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aiff', 'aif']
      }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const filePath = result.filePaths[0];
  const data = await fs.promises.readFile(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    data: new Uint8Array(data)
  };
});

ipcMain.handle('file:read', async (_event, filePath) => {
  const data = await fs.promises.readFile(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    data: new Uint8Array(data)
  };
});

ipcMain.handle('audio:transcode', async (_event, filePath) => {
  const temporary = path.join(
    app.getPath('temp'),
    `adi-silhouette-${Date.now()}-${Math.random().toString(16).slice(2)}.wav`
  );
  try {
    await transcodeToWav(filePath, temporary);
    const data = await fs.promises.readFile(temporary);
    return {
      path: temporary,
      name: `${path.basename(filePath)}.wav`,
      data: new Uint8Array(data)
    };
  } finally {
    fs.promises.unlink(temporary).catch(() => {});
  }
});

ipcMain.handle('dialog:saveExport', async (_event, options) => {
  const format = options && options.format ? options.format : 'qtrle';
  const defaultName = safeFileName(options && options.defaultName) || 'adi-silhouette-export';

  if (format === 'png') {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 PNG 序列输出文件夹',
      defaultPath: defaultExportDir() || undefined,
      properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  }

  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出透明视频',
    defaultPath: path.join(defaultExportDir() || app.getPath('videos'), `${defaultName}.mov`),
    filters: [{ name: 'QuickTime 视频', extensions: ['mov'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory']
  });

  return result.canceled ? null : result.filePath;
});

ipcMain.handle('presets:load', async () => loadPresets());

ipcMain.handle('presets:save', async (_event, data) => {
  savePresets(data);
  return true;
});

// Settings get/set (main-process source of truth, persisted in settings.json).
ipcMain.handle('settings:get', async () => {
  const settings = loadSettings();
  return {
    ...settings,
    defaultExportDir: settings.defaultExportDir || '',
    presetsDir: settings.presetsDir || '',
    systemVideosDir: app.getPath('videos'),
    systemUserDataDir: app.getPath('userData'),
    effectivePresetsDir: presetsDir()
  };
});

// Choose a directory via the native dialog and validate it. Returns
// { ok, path?, error? }.
ipcMain.handle('settings:chooseDirectory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择文件夹',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { ok: false, canceled: true };
  }
  const dir = result.filePaths[0];
  const check = validateDirectory(dir);
  if (!check.ok) {
    return { ok: false, error: validationMessage(check.error) };
  }
  return { ok: true, path: dir };
});

// Set the default export directory ("" clears to system default).
ipcMain.handle('settings:setExportDir', async (_event, dir) => {
  const settings = loadSettings();
  const next = typeof dir === 'string' ? dir : '';
  if (next !== '') {
    const check = validateDirectory(next);
    if (!check.ok) {
      return { ok: false, error: validationMessage(check.error) };
    }
  }
  settings.defaultExportDir = next;
  saveSettings(settings);
  return { ok: true, defaultExportDir: next };
});

// Set the presets directory. When changing to a valid new location, migrate the
// existing presets.json. On migration failure, roll back (keep old dir) and
// report the error. "" clears back to the userData default.
ipcMain.handle('settings:setPresetsDir', async (_event, dir) => {
  const settings = loadSettings();
  const previous = settings.presetsDir || app.getPath('userData');
  const next = typeof dir === 'string' ? dir : '';

  if (next !== '') {
    const check = validateDirectory(next);
    if (!check.ok) {
      return { ok: false, error: validationMessage(check.error) };
    }
    if (next === previous) {
      return { ok: true, presetsDir: next };
    }
    const migration = migratePresets(previous, next);
    if (!migration.ok) {
      return { ok: false, error: '预设迁移失败，已保留原位置。', rollback: true };
    }
  }

  settings.presetsDir = next;
  saveSettings(settings);
  return { ok: true, presetsDir: next };
});

// Toggle the auto-update-check flag.
ipcMain.handle('settings:setAutoUpdate', async (_event, enabled) => {
  const settings = loadSettings();
  settings.autoUpdateCheck = enabled === true;
  saveSettings(settings);
  return { ok: true, autoUpdateCheck: settings.autoUpdateCheck };
});

ipcMain.handle('settings:setSuppressUpdatePrompts', async (_event, enabled) => {
  const settings = loadSettings();
  settings.suppressUpdatePrompts = enabled === true;
  saveSettings(settings);
  return { ok: true, suppressUpdatePrompts: settings.suppressUpdatePrompts };
});

ipcMain.handle('app:resolveCloseChoice', async (_event, payload) => {
  const action = payload && (payload.action === 'hide' || payload.action === 'quit') ? payload.action : null;
  const remember = payload && payload.remember === true;
  if (!action) {
    resolveCloseChoice(null);
    return { ok: false, error: 'invalid-close-choice' };
  }
  const delivered = resolveCloseChoice({ action, remember });
  return { ok: delivered, action, remember };
});

ipcMain.handle('shell:openExternal', async (_event, url) => {
  const target = String(url || '');
  // Only allow the sanctioned GitHub repo URL (and https scheme) to be opened,
  // so a compromised renderer cannot launch arbitrary protocols.
  if (!/^https:\/\//i.test(target)) {
    return false;
  }
  try {
    await shell.openExternal(target);
    return true;
  } catch (error) {
    return false;
  }
});

ipcMain.handle('update:check', async (_event, channel, version) => {
  // Alpha builds are pre-release too: they should still see newer Beta builds.
  // Stable (0.1.x) keeps comparing only against stable releases.
  const wantsBeta = channel === 'beta' || channel === 'alpha';
  const effectiveChannel = wantsBeta ? 'beta' : 'stable';
  // Renderer may pass build version for beta-channel comparisons; stable uses
  // app version. Message copy is generic in update-check.
  const currentVersion =
    wantsBeta && typeof version === 'string' && version
      ? version
      : app.getVersion();
  try {
    const result = await checkForUpdates(currentVersion, effectiveChannel);
    return { ok: true, ...result, channel: effectiveChannel };
  } catch (error) {
    return {
      ok: false,
      offline: true,
      version: currentVersion,
      channel: effectiveChannel,
      message: '当前无法检查更新，请稍后再试。'
    };
  }
});

// Updating is handled inside the app: download the small official Setup
// downloader, show its progress in the in-app modal, then launch it. The user
// never has to visit GitHub or handle a browser download themselves.
ipcMain.handle('update:downloadInstaller', async (_event, payload) => {
  if (updateInstallerJob) {
    return { ok: false, error: '已有一个新版本下载任务正在进行。' };
  }
  if (exportBusy) {
    return { ok: false, error: '正在导出视频，请完成后再下载新版本。' };
  }
  const version = String(payload && payload.version || '').trim();
  const controller = new AbortController();
  try {
    const safe = validateInstallerInfo(payload && payload.installer);
    const job = { controller };
    updateInstallerJob = job;
    const sendProgress = (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:installer-progress', {
          ...progress,
          version
        });
      }
    };
    const result = await downloadUpdateInstaller(safe, {
      version: version || 'latest',
      directory: path.join(app.getPath('temp'), 'ADISilhouetteUpdate'),
      signal: controller.signal,
      onProgress: sendProgress
    });
    if (controller.signal.aborted) {
      return { ok: false, cancelled: true, error: '已取消下载新版下载器。' };
    }
    const openError = await shell.openPath(result.path);
    if (openError) {
      return { ok: false, error: '无法启动新版下载器：' + openError };
    }
    isQuitting = true;
    setTimeout(() => app.quit(), 1200);
    return { ok: true, path: result.path };
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, cancelled: true, error: '已取消下载新版下载器。' };
    }
    return {
      ok: false,
      error: String((error && error.message) || error || '下载新版下载器失败。')
    };
  } finally {
    if (updateInstallerJob && updateInstallerJob.controller === controller) {
      updateInstallerJob = null;
    }
  }
});

ipcMain.handle('update:cancelInstaller', async () => {
  if (!updateInstallerJob) return { ok: false };
  try {
    updateInstallerJob.controller.abort();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});

ipcMain.handle('shell:showItem', async (_event, targetPath) => {
  if (!targetPath) {
    return false;
  }
  try {
    const stats = await fs.promises.stat(targetPath);
    if (stats.isDirectory()) {
      await shell.openPath(targetPath);
    } else {
      shell.showItemInFolder(targetPath);
    }
    return true;
  } catch (error) {
    return false;
  }
});

// "installed" is informational only: it tells the renderer whether Windows has
// an uninstall registration for this copy. The uninstall entry itself is
// offered whenever a real uninstall.exe sits beside the app, including our
// portable build. The uninstaller always asks for a second confirmation, so a
// portable copy cannot be deleted by a single accidental click.
function detectInstallMode() {
  try {
    const exeDir = path.resolve(path.dirname(process.execPath));
    if (process.platform !== 'win32') return 'portable';
    if (!fs.existsSync(path.join(exeDir, 'uninstall.exe'))) return 'portable';
    const script = [
      "$ErrorActionPreference='Stop'",
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
      "$item=Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ADISilhouette' -ErrorAction Stop",
      '[Console]::Out.Write([string]$item.InstallLocation)'
    ].join('; ');
    const registered = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 4000
    }).trim();
    if (!registered) return 'portable';
    const installedDir = path.resolve(registered.replace(/^"|"$/g, ''));
    return installedDir.toLowerCase() === exeDir.toLowerCase() ? 'installed' : 'portable';
  } catch (_error) {
    return 'portable';
  }
}

ipcMain.handle('app:info', async () => ({
  version: app.getVersion(),
  platform: process.platform,
  installMode: detectInstallMode(),
  hasUninstaller: fs.existsSync(path.join(path.dirname(process.execPath), 'uninstall.exe')),
  currentExecutable: process.execPath
}));

// ---------------------------------------------------------------------------
// Offline rollback: start a previously saved portable build. Only cached
// versions listed under userData/rollbacks are accepted, so the renderer can
// never point this at an arbitrary executable.
// ---------------------------------------------------------------------------
function collectShortcutFiles(dir, depth, out) {
  if (!dir || depth > 2) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_error) {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectShortcutFiles(full, depth + 1, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
      out.push(full);
    }
  }
}

function retargetRollbackShortcuts(entry) {
  if (process.platform !== 'win32') return 0;
  const appData = app.getPath('appData');
  const roots = [
    app.getPath('desktop'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar')
  ];
  const current = path.resolve(process.execPath).toLowerCase();
  let updated = 0;
  for (const root of roots) {
    const files = [];
    collectShortcutFiles(root, 0, files);
    for (const linkPath of files) {
      let link;
      try {
        link = shell.readShortcutLink(linkPath);
      } catch (_error) {
        continue;
      }
      if (!link || !link.target || path.resolve(link.target).toLowerCase() !== current) continue;
      try {
        shell.writeShortcutLink(linkPath, 'update', {
          target: entry.executable,
          cwd: path.dirname(entry.executable),
          description: `ADI Silhouette ${entry.label}`,
          icon: entry.executable,
          iconIndex: 0,
          args: ''
        });
        updated += 1;
      } catch (_error) {
        // A rollback is still useful when a protected shortcut cannot change.
      }
    }
  }
  return updated;
}

function normalizeReleaseSelector(value) {
  return String(value || '').trim().replace(/^v/i, '');
}

ipcMain.handle('rollback:list', async (_event, options) => {
  const currentRelease =
    normalizeReleaseSelector(options && options.currentRelease) || app.getVersion();
  const force = !!(options && options.force);
  if (
    !force &&
    rollbackListCache &&
    rollbackListCache.currentRelease === currentRelease &&
    Date.now() - rollbackListCache.at < ROLLBACK_LIST_CACHE_TTL_MS
  ) {
    return { ok: true, versions: rollbackListCache.versions, source: 'cache' };
  }
  try {
    const versions = await fetchRollbackCandidates(currentRelease, { timeoutMs: 8000 });
    rollbackListCache = { currentRelease, at: Date.now(), versions };
    return { ok: true, versions, source: 'github' };
  } catch (error) {
    return {
      ok: false,
      versions: [],
      error: '无法读取 GitHub 发布版本：' + String((error && error.message) || error || '网络错误')
    };
  }
});

ipcMain.handle('rollback:openFolder', async () => {
  try {
    await shell.openPath(ensureRollbackRoot());
    return { ok: true, root: rollbackRoot() };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});

ipcMain.handle('rollback:start', async (_event, payload) => {
  if (rollbackJob) {
    return { ok: false, error: '已有回滚任务正在进行，请稍候。' };
  }
  const requestedVersion = typeof payload === 'string'
    ? payload
    : (payload && typeof payload.version === 'string' ? payload.version : '');
  const suppressUpdatePrompts = !!(payload && typeof payload === 'object' && payload.suppressUpdatePrompts === true);
  const currentRelease =
    normalizeReleaseSelector(payload && payload.currentRelease) || app.getVersion();
  if (!requestedVersion) {
    return { ok: false, error: '没有选择要回滚的版本。' };
  }
  if (normalizeReleaseSelector(requestedVersion).toLowerCase() === normalizeReleaseSelector(currentRelease).toLowerCase()) {
    return { ok: false, error: '这个版本就是当前正在运行的版本，无需回滚。' };
  }
  let candidates;
  try {
    candidates = await fetchRollbackCandidates(currentRelease, { timeoutMs: 10000 });
  } catch (error) {
    return { ok: false, error: '无法读取 GitHub 发布版本：' + String((error && error.message) || error) };
  }
  const wanted = normalizeReleaseSelector(requestedVersion).toLowerCase();
  const entry = candidates.find((item) => normalizeReleaseSelector(item.version).toLowerCase() === wanted);
  if (!entry) {
    return { ok: false, error: '这个版本不在 GitHub 已发布版本列表中，可能已被移除或尚未发布。' };
  }
  if (!entry.sha256) {
    return { ok: false, error: 'GitHub 未提供该版本的 SHA-256 校验信息，无法安全回滚。' };
  }
  const exeDir = path.dirname(process.execPath);
  try {
    fs.accessSync(path.dirname(exeDir), fs.constants.W_OK);
    fs.accessSync(exeDir, fs.constants.W_OK);
  } catch (_error) {
    return { ok: false, error: '当前程序目录不可写，无法自动回滚。请把应用安装在可写位置后重试。' };
  }
  const jobId = 'rb-' + Date.now() + '-' + Math.random().toString(16).slice(2, 8);
  const jobRoot = path.join(rollbackStagingBase(), jobId);
  const logPath = path.join(path.dirname(rollbackStagingBase()), 'rollback.log');
  rollbackJob = { jobId, root: jobRoot };
  const sendProgress = (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('rollback:progress', Object.assign({
        jobId,
        version: entry.version,
        label: entry.label
      }, progress));
    }
  };
  sendProgress({ phase: 'prepare', percent: 1, label: entry.label });
  try {
    const sevenZipCandidates = [
      path.join(process.resourcesPath || '', '7zr.exe'),
      path.join(__dirname, 'resources', '7zr.exe')
    ];
    const sevenZipPath = sevenZipCandidates.find((candidate) => fs.existsSync(candidate)) || sevenZipCandidates[0];
    const prepared = await prepareRelease(entry, {
      jobRoot,
      sevenZipPath,
      onProgress: (progress) => sendProgress(progress)
    });
    const settings = loadSettings();
    settings.suppressUpdatePrompts = suppressUpdatePrompts;
    saveSettings(settings);
    sendProgress({ phase: 'ready', percent: 95, label: entry.label });
    await launchRollbackSwap({
      appDir: exeDir,
      stageAppDir: prepared.appDir,
      jobRoot: prepared.jobRoot,
      currentPid: process.pid,
      wasInstalled: detectInstallMode() === 'installed',
      displayVersion: entry.version,
      logPath
    });
    sendProgress({ phase: 'restart', percent: 96, label: entry.label });
    isQuitting = true;
    setTimeout(() => app.quit(), 1200);
    return {
      ok: true,
      version: entry.version,
      label: entry.label,
      suppressUpdatePrompts
    };
  } catch (error) {
    rollbackJob = null;
    try {
      fs.rmSync(jobRoot, { recursive: true, force: true });
    } catch (_error) {
      // The temporary job is best-effort cleanup; the user-facing error matters.
    }
    const message = String((error && error.message) || error);
    sendProgress({ phase: 'error', percent: 0, error: message });
    return { ok: false, error: '回滚失败：' + message };
  }
});

ipcMain.handle('uninstall:start', async (_event, options) => {
  const exeDir = path.dirname(process.execPath);
  const uninstaller = path.join(exeDir, 'uninstall.exe');
  if (!fs.existsSync(uninstaller)) {
    return {
      started: false,
      error: '当前程序目录中没有找到卸载程序。请直接删除程序文件夹，个人数据可按需保留。'
    };
  }
  const keepUserData = !!(options && options.keepUserData === true);
  const mode = keepUserData ? '--keep-data' : '--delete-data';
  try {
    const child = spawn(uninstaller, ['--from-app', mode], {
      detached: true,
      stdio: 'ignore',
      // Keep the uninstaller window visible. It asks for a final confirmation
      // again before removing anything; hiding it made the app look like it
      // simply vanished.
      windowsHide: false,
      cwd: exeDir
    });
    child.unref();
  } catch (error) {
    return {
      started: false,
      error: String((error && error.message) ? error.message : error)
    };
  }
  // Give the renderer a moment to receive the acknowledgement, then quit so
  // the uninstaller can remove the files we still hold open.
  setTimeout(() => app.quit(), 250);
  return { started: true };
});

ipcMain.handle('export:start', async (_event, request) => {
  if (exportBusy) {
    return { ok: false, message: '已有导出任务正在进行。' };
  }

  let ffmpegPath;
  try {
    ffmpegPath = assertFfmpeg();
  } catch (error) {
    return { ok: false, message: error.message };
  }

  const format = request && request.format;
  if (!['qtrle', 'prores', 'png'].includes(format)) {
    return { ok: false, message: '不支持的导出格式。' };
  }

  const width = Math.round(Number(request.width));
  const height = Math.round(Number(request.height));
  const fps = Math.round(Number(request.fps));
  const frameCount = Math.round(Number(request.frameCount));
  const startFrame = Math.max(0, Math.round(Number(request.startFrame) || 0));
  const outputPath = request.outputPath;

  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 320 ||
    height < 180 ||
    width > 7680 ||
    height > 4320 ||
    !Number.isFinite(fps) ||
    fps < 1 ||
    fps > 120 ||
    !Number.isFinite(frameCount) ||
    frameCount < 1 ||
    !outputPath
  ) {
    return { ok: false, message: '导出参数不完整。' };
  }

  let finalOutput = outputPath;
  if (format !== 'png' && !finalOutput.toLowerCase().endsWith('.mov')) {
    finalOutput += '.mov';
  }

  let bars;
  try {
    bars = request.bars instanceof Float32Array
      ? request.bars
      : new Float32Array(request.bars);
  } catch (error) {
    return { ok: false, message: '频谱数据无效。' };
  }

  let envelope = null;
  if (request.envelope) {
    try {
      envelope = request.envelope instanceof Float32Array
        ? request.envelope
        : new Float32Array(request.envelope);
    } catch (error) {
      return { ok: false, message: '波形数据无效。' };
    }
  }

  // Beta 7 鼓点缩放：ampEnv 与 bars/envelope 同路径透传（Float32Array 可
  // 结构化克隆）。缺失或无效时置 null，worker 侧走 scale=1 旧路径。
  let ampEnv = null;
  if (request.ampEnv) {
    try {
      ampEnv = request.ampEnv instanceof Float32Array
        ? request.ampEnv
        : new Float32Array(request.ampEnv);
    } catch (error) {
      return { ok: false, message: '鼓点缩放数据无效。' };
    }
  }

  exportBusy = true;
  const worker = new Worker(path.join(__dirname, 'main', 'export-worker.js'), {
    workerData: {
      format,
      width,
      height,
      fps,
      frameCount,
      startFrame,
      analysisFps: Number(request.analysisFps) || 60,
      bars,
      envelope,
      envelopeRate: Number(request.envelopeRate) || 200,
      ampEnv,
      barCount: Math.max(1, Math.round(Number(request.barCount) || 64)),
      params: request.params,
      outputPath: finalOutput,
      ffmpegPath
    }
  });
  exportWorker = worker;

  let settled = false;
  const finish = () => {
    if (settled) {
      return;
    }
    settled = true;
    exportBusy = false;
    exportWorker = null;
  };

  worker.on('message', (message) => {
    if (!message || !message.type) {
      return;
    }
    if (message.type === 'progress') {
      send('export:progress', message);
      return;
    }
    if (message.type === 'done') {
      finish();
      send('export:done', message);
      worker.terminate().catch(() => {});
      return;
    }
    if (message.type === 'cancelled') {
      finish();
      send('export:cancelled', message);
      worker.terminate().catch(() => {});
      return;
    }
    if (message.type === 'error') {
      finish();
      send('export:error', message);
      worker.terminate().catch(() => {});
    }
  });

  worker.on('error', (error) => {
    finish();
    send('export:error', { message: error.message || String(error) });
  });

  worker.on('exit', () => {
    if (exportWorker === worker) {
      finish();
    }
  });

  return { ok: true, outputPath: finalOutput };
});

ipcMain.handle('export:cancel', async () => {
  if (!exportWorker) {
    return false;
  }
  exportWorker.postMessage({ type: 'cancel' });
  return true;
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  destroyTray();
  if (exportWorker) {
    try {
      exportWorker.postMessage({ type: 'cancel' });
    } catch (error) {
      // Ignore.
    }
  }
});
