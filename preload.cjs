const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stanza', {
  boot: () => ipcRenderer.invoke('boot'),
  search: (artist, title) => ipcRenderer.invoke('search', { artist, title }),
  songle: (artist, title, duration) => ipcRenderer.invoke('songle', { artist, title, duration }),
  loadSong: (artist, title) => ipcRenderer.invoke('load-song', { artist, title }),
  saveSong: (artist, title, data) => ipcRenderer.invoke('save-song', { artist, title, data }),
  saveZoom: (zoom) => ipcRenderer.invoke('save-zoom', zoom),
  fullscreen: () => ipcRenderer.invoke('fullscreen'),
  copyText: (text) => ipcRenderer.invoke('copy-text', text),
  onMidi: (callback) => {
    const listener = (_event, bytes) => callback(bytes);
    ipcRenderer.on('midi-bytes', listener);
    return () => ipcRenderer.removeListener('midi-bytes', listener);
  },
});
