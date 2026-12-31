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
  resetAdBlockStats: () => ipcRenderer.invoke('adblock:reset-stats'),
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
  anilistGetState: () => ipcRenderer.invoke('anilist:get-state'),
  anilistSetClientId: (clientId) => ipcRenderer.invoke('anilist:set-client-id', clientId),
  anilistLoginPopup: (payload) => ipcRenderer.invoke('anilist:login-popup', payload),
  anilistLoginToken: (token) => ipcRenderer.invoke('anilist:login-token', token),
  anilistOpenDevSettings: () => ipcRenderer.invoke('anilist:open-dev-settings'),
  anilistLogout: () => ipcRenderer.invoke('anilist:logout'),
  anilistSync: () => ipcRenderer.invoke('anilist:sync'),
  anilistSaveStatus: (payload) => ipcRenderer.invoke('anilist:save-status', payload),
  anilistDeleteEntry: (entryId) => ipcRenderer.invoke('anilist:delete-entry', entryId),
  onAniListState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('anilist:state', handler);
    return () => ipcRenderer.removeListener('anilist:state', handler);
  },
});
