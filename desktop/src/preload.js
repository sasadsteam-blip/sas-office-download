// Lets the site know it runs inside the desktop app (staff-only screens, no "download the app" banners, app sign-in layout).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sasDesktop', {
  isDesktop: true, platform: process.platform,
  version: () => ipcRenderer.invoke('sas:version'),
  focus: () => ipcRenderer.send('sas:focus'),                       // bring the window forward (notification clicked)
  attention: (n) => ipcRenderer.send('sas:attention', Number(n) || 1), // flash the taskbar / dock badge for new notifications
  setUser: (u) => ipcRenderer.send('sas:user', u || null), // who is signed in (title bar & status bar)
  setNotices: (n) => ipcRenderer.send('sas:notices', n || {}), // unread count and latest notices (notification centre)
  printHtml: (html, o) => ipcRenderer.invoke('sas:print-html', String(html || ''), o || {}) // receipt straight to the chosen receipt printer
});
// the app is always dark
try { if (localStorage.getItem('sas-mode') === 'day') localStorage.setItem('sas-mode', 'night'); } catch (e) { /* ignore */ }
const mark = () => document.documentElement && document.documentElement.classList.add('sas-desktop');
mark(); document.addEventListener('DOMContentLoaded', mark);
// tell the app which language the office is shown in, so the title bar, menus and update window follow it
const sendLang = () => { const l = (document.documentElement && document.documentElement.lang) || 'ar'; ipcRenderer.send('sas:lang', /^en/i.test(l) ? 'en' : 'ar'); };
document.addEventListener('DOMContentLoaded', () => {
  sendLang();
  new MutationObserver(sendLang).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
  // day / night: drop-down lists, date pickers and scrollbars follow the office theme
  const sendMode = () => ipcRenderer.send('sas:mode', document.documentElement.getAttribute('data-mode') === 'day' ? 'day' : 'night');
  sendMode(); new MutationObserver(sendMode).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
});
