const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('api', {
  openAudio: () => ipcRenderer.invoke('dialog:openAudio'),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  transcodeAudio: (filePath) => ipcRenderer.invoke('audio:transcode', filePath),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  chooseExportPath: (options) => ipcRenderer.invoke('dialog:saveExport', options),
  startExport: (request) => ipcRenderer.invoke('export:start', request),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  showItem: (targetPath) => ipcRenderer.invoke('shell:showItem', targetPath),
  loadPresets: () => ipcRenderer.invoke('presets:load'),
  savePresets: (data) => ipcRenderer.invoke('presets:save', data),
  appInfo: () => ipcRenderer.invoke('app:info'),
  onExportProgress: (callback) => subscribe('export:progress', callback),
  onExportDone: (callback) => subscribe('export:done', callback),
  onExportError: (callback) => subscribe('export:error', callback),
  onExportCancelled: (callback) => subscribe('export:cancelled', callback)
});
