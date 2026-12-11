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
});
