// Lets the site know it runs inside the desktop app (staff-only screens, no "download the app" banners, app sign-in layout).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sasDesktop', {
  isDesktop: true, platform: process.platform,
  version: () => ipcRenderer.invoke('sas:version'),
  focus: () => ipcRenderer.send('sas:focus'),                       // bring the window forward (notification clicked)
  attention: (n) => ipcRenderer.send('sas:attention', Number(n) || 1) // flash the taskbar / dock badge for new notifications
});
const mark = () => document.documentElement && document.documentElement.classList.add('sas-desktop');
mark(); document.addEventListener('DOMContentLoaded', mark);
