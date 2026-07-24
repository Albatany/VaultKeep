const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vaultAPI', {
  exists: () => ipcRenderer.invoke('vault:exists'),
  setup: (password) => ipcRenderer.invoke('vault:setup', password),
  unlock: (password) => ipcRenderer.invoke('vault:unlock', password),
  lock: () => ipcRenderer.invoke('vault:lock'),
  getAll: () => ipcRenderer.invoke('entries:getAll'),
  add: (entry) => ipcRenderer.invoke('entries:add', entry),
  update: (id, entry) => ipcRenderer.invoke('entries:update', id, entry),
  remove: (id) => ipcRenderer.invoke('entries:delete', id),
  copyTemp: (text, seconds) => ipcRenderer.invoke('clipboard:writeTemp', text, seconds),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  onLocked: (cb) => ipcRenderer.on('vault:locked', cb),
});