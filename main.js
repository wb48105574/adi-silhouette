const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { getFfmpegPath, assertFfmpeg, transcodeToWav } = require('./main/ffmpeg');
const { loadPresets, savePresets } = require('./main/presets');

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
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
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
      properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  }

  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出透明视频',
    defaultPath: path.join(app.getPath('videos'), `${defaultName}.mov`),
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

ipcMain.handle('app:info', async () => ({
  version: app.getVersion(),
  platform: process.platform
}));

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
  if (exportWorker) {
    try {
      exportWorker.postMessage({ type: 'cancel' });
    } catch (error) {
      // Ignore.
    }
  }
});
