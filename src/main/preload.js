const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('streamHub', {
  isDesktopApp: true,
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen'),
  getScreenInfo: () => ipcRenderer.invoke('window:screen-info'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  saveLibrary: (payload) => ipcRenderer.invoke('library:save', payload),
  getAdBlockStats: () => ipcRenderer.invoke('adblock:get-stats'),
  toggleAdBlock: () => ipcRenderer.invoke('adblock:toggle'),
  onAdBlockStats: (callback) => {
    const handler = (_event, stats) => callback(stats);
    ipcRenderer.on('adblock:stats', handler);
    return () => ipcRenderer.removeListener('adblock:stats', handler);
  },
  onFullscreenChanged: (callback) => {
    const handler = (_event, isFull) => callback(isFull);
    ipcRenderer.on('window:fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('window:fullscreen-changed', handler);
  },
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getPrefs: () => ipcRenderer.invoke('prefs:get'),
  savePrefs: (payload) => ipcRenderer.invoke('prefs:save', payload),
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: (options) => ipcRenderer.invoke('update:check', options),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  showUpdateInFolder: () => ipcRenderer.invoke('update:show-in-folder'),
  dismissUpdate: (version) => ipcRenderer.invoke('update:dismiss', version),
  openUpdateRelease: () => ipcRenderer.invoke('update:open-release'),
  onUpdateState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('update:state', handler);
    return () => ipcRenderer.removeListener('update:state', handler);
  },
  onUpdateAvailable: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('update:available', handler);
    return () => ipcRenderer.removeListener('update:available', handler);
  },
});
