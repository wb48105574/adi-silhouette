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
  getSettings: () => ipcRenderer.invoke('settings:get'),
  chooseSettingsDirectory: () => ipcRenderer.invoke('settings:chooseDirectory'),
  setExportDir: (dir) => ipcRenderer.invoke('settings:setExportDir', dir),
  setPresetsDir: (dir) => ipcRenderer.invoke('settings:setPresetsDir', dir),
  setAutoUpdate: (enabled) => ipcRenderer.invoke('settings:setAutoUpdate', enabled),
  setSuppressUpdatePrompts: (enabled) =>
    ipcRenderer.invoke('settings:setSuppressUpdatePrompts', enabled),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  checkUpdate: (channel, version) => ipcRenderer.invoke('update:check', channel, version),
  startUpdateInstaller: (payload) => ipcRenderer.invoke('update:downloadInstaller', payload),
  cancelUpdateInstaller: () => ipcRenderer.invoke('update:cancelInstaller'),
  onUpdateInstallerProgress: (callback) => subscribe('update:installer-progress', callback),
  listRollbacks: (options) => ipcRenderer.invoke('rollback:list', options),
  openRollbackFolder: () => ipcRenderer.invoke('rollback:openFolder'),
  startRollback: (payload) => ipcRenderer.invoke('rollback:start', payload),
  onRollbackProgress: (callback) => subscribe('rollback:progress', callback),
  resolveCloseChoice: (payload) => ipcRenderer.invoke('app:resolveCloseChoice', payload),
  onCloseRequested: (callback) => subscribe('app:close-requested', callback),
  appInfo: () => ipcRenderer.invoke('app:info'),
  uninstallApp: (options) => ipcRenderer.invoke('uninstall:start', options),
  onExportProgress: (callback) => subscribe('export:progress', callback),
  onExportDone: (callback) => subscribe('export:done', callback),
  onExportError: (callback) => subscribe('export:error', callback),
  onExportCancelled: (callback) => subscribe('export:cancelled', callback)
});
