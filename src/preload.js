'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ds', {
  meta: () => ipcRenderer.invoke('app:meta'),
  drives: () => ipcRenderer.invoke('drives:list'),
  pickFolder: () => ipcRenderer.invoke('dialog:folder'),
  scan: (root) => ipcRenderer.invoke('scan:start', root),
  cancel: () => ipcRenderer.invoke('scan:cancel'),
  onProgress: (cb) => { const f = (_e, p) => cb(p); ipcRenderer.on('scan:progress', f); return () => ipcRenderer.removeListener('scan:progress', f); },
  show: (p) => ipcRenderer.invoke('fs:show', p),
  trash: (p) => ipcRenderer.invoke('fs:trash', p),
});
