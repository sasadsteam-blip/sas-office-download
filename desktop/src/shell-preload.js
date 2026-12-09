// Bridge for the app's own screens (title bar, quick search, notification centre, update window). Local pages only.
const { contextBridge, ipcRenderer } = require('electron');
const OUT = new Set(['go', 'back', 'forward', 'reload', 'menu', 'retry', 'install-update', 'shell-ready', 'update-later', 'update-ready-ui', 'palette', 'bell', 'ov-close', 'ov-run', 'ov-read', 'quiet-off']);
const IN = new Set(['state', 'update', 'overlay']);
contextBridge.exposeInMainWorld('sasShell', {
  platform: process.platform,
  send: (ch, data) => { if (OUT.has(ch)) ipcRenderer.send('shell:' + ch, data); },
  on: (ch, fn) => { if (IN.has(ch)) ipcRenderer.on('shell:' + ch, (_e, s) => fn(s)); },
  search: (q) => ipcRenderer.invoke('shell:ov-search', String(q || ''))
});
