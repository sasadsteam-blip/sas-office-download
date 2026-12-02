// Bridge for the app's own title bar (local page only).
const { contextBridge, ipcRenderer } = require('electron');
const OUT = new Set(['go', 'back', 'forward', 'reload', 'menu', 'retry', 'install-update', 'shell-ready', 'update-later', 'update-ready-ui']);
contextBridge.exposeInMainWorld('sasShell', {
  platform: process.platform,
  send: (ch, data) => { if (OUT.has(ch)) ipcRenderer.send('shell:' + ch, data); },
  on: (ch, fn) => { if (ch === 'state' || ch === 'update') ipcRenderer.on('shell:' + ch, (_e, s) => fn(s)); }
});
