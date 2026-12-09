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

// 2.3.0 — a card scanner types fast and ends with Enter. When that happens while no text box is selected,
// the app opens the check-in desk with the card (the desk itself checks who may record attendance).
(() => {
  let buf = '', lastT = 0;
  const editable = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || editable(document.activeElement)) { buf = ''; return; }
    const now = Date.now(); if (now - lastT > 60) buf = ''; lastT = now;
    if (e.key === 'Enter') { if (buf.length >= 4) { ipcRenderer.send('sas:scan', buf); e.preventDefault(); } buf = ''; return; }
    if (e.key && e.key.length === 1 && /[0-9A-Za-z-]/.test(e.key)) buf += e.key; else buf = '';
  }, true);
})();
