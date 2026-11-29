'use strict';
// The only bridge between the window and the main process. It exposes a fixed list of calls, one per
// action, and nothing generic: the page cannot invoke an arbitrary channel or reach ipcRenderer.
// (CommonJS because sandboxed preload scripts cannot be ES modules.)
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (arg) => ipcRenderer.invoke(channel, arg);

// Events from the main process. The callback never sees the IPC event object; the return value removes the listener.
const on = (channel) => (cb) => {
  if (typeof cb !== 'function') return () => {};
  const listener = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld(
  'vk',
  Object.freeze({
    state: call('state'),
    create: call('create'),
    unlock: call('unlock'),
    migrate: call('migrate'),
    lock: call('lock'),
    ping: call('ping'),
    recover: call('vault:recover'),
    erase: call('vault:erase'),

    list: call('list'),
    edit: call('entry:edit'),
    save: call('entry:save'),
    favorite: call('entry:favorite'),
    remove: call('entry:delete'),
    undo: call('entry:undo'),
    reveal: call('entry:reveal'),
    copy: call('entry:copy'),
    totp: call('entry:totp'),
    open: call('entry:open'),

    breachCheck: call('health:breach'),
    setPrefs: call('prefs:set'),
    refreshIcons: call('icons:refresh'),
    changePassword: call('password:change'),

    exportBackup: call('data:export'),
    importCsv: call('data:importCsv'),
    pickBackup: call('restore:pick'),
    restore: call('restore:apply'),

    info: call('app:info'),
    showFolder: call('app:showFolder'),

    onLocked: on('vk:locked'),
    onIcons: on('vk:icons'),
    onClipboardCleared: on('vk:clip-cleared'),
  }),
);
