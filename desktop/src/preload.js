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
// tell the app which language the office is shown in, so the title bar, menus and update window follow it
const sendLang = () => { const l = (document.documentElement && document.documentElement.lang) || 'ar'; ipcRenderer.send('sas:lang', /^en/i.test(l) ? 'en' : 'ar'); };
document.addEventListener('DOMContentLoaded', () => {
  sendLang();
  new MutationObserver(sendLang).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
});
