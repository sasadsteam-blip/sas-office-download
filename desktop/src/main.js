// SAS Office 2.2 — desktop app for the academy office & staff portal (Windows / macOS).
// The window is the app's own shell (title bar with quick search, notification centre and account menu, a status bar,
// splash and offline screens). The live office is shown inside it, so staff always get the latest version.
// Public website pages open in the normal browser.
const { app, BrowserWindow, WebContentsView, Menu, Tray, Notification, nativeImage, shell, session, ipcMain, dialog, nativeTheme, clipboard, net, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');

const DEV = !app.isPackaged && process.env.SAS_SITE; // local testing only
const SITE = DEV || 'https://sas-egy.net';
const HOME = SITE + '/#/office';
const BAR = 40; // title bar
const FOOT = 0;
const ALLOWED_HOSTS = new Set(['sas-egy.net', 'www.sas-egy.net', 'lkphjkzvmkvoffszgpmh.supabase.co', 'accounts.google.com']);
const STAFF_ROUTES = new Set(['office', 'portal', 'login', 'reset']);
const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

if (!app.requestSingleInstanceLock()) { app.quit(); }
// use the operating system's location service (Windows Location / macOS Location Services) for attendance check-in
app.commandLine.appendSwitch('enable-features', 'WinrtGeolocationImplementation');
app.setAppUserModelId('net.sas-egy.office');
// links like sas-office://portal/payments open the app on that page
try { if (process.defaultApp && process.argv.length >= 2) app.setAsDefaultProtocolClient('sas-office', process.execPath, [path.resolve(process.argv[1])]); else app.setAsDefaultProtocolClient('sas-office'); } catch { /* ignore */ }

// ---------- problem log (for support): userData/logs/sas-office.log, kept small ----------
const logDir = () => path.join(app.getPath('userData'), 'logs');
function logProblem(what, detail) {
  try {
    fs.mkdirSync(logDir(), { recursive: true }); const f = path.join(logDir(), 'sas-office.log');
    try { if (fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + '.old'); } catch { /* new file */ }
    fs.appendFileSync(f, `[${new Date().toISOString()}] v${app.getVersion()} ${what}: ${String(detail && (detail.stack || detail.message || JSON.stringify(detail)) || '').slice(0, 2000)}\n`);
  } catch { /* ignore */ }
}
process.on('uncaughtException', (e) => logProblem('error', e));
process.on('unhandledRejection', (e) => logProblem('rejection', e));

// ---------- remembered window size and last page ----------
const file = (n) => path.join(app.getPath('userData'), n);
const readJson = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return d; } };
const writeJson = (n, v) => { try { fs.writeFileSync(file(n), JSON.stringify(v)); } catch { /* ignore */ } };
const allowed = (url) => { try { const u = new URL(url); return (u.protocol === 'https:' && ALLOWED_HOSTS.has(u.hostname)) || (DEV && url.startsWith(DEV)); } catch { return false; } };
const routeOf = (url) => { try { const u = new URL(url); return (u.hash || '').replace(/^#\/?/, ''); } catch { return ''; } };
const sectionOf = (url) => {
  const r = routeOf(url);
  if (r.startsWith('portal/payments')) return 'payments';
  if (r.startsWith('portal/desk')) return 'desk';
  if (r.startsWith('portal')) return 'portal';
  if (r.startsWith('office')) return 'office';
  return '';
};

let win = null, site = null, overlay = null, overlayOn = '', updWin = null, unseen = 0, tray = null;
// started by Windows / macOS at sign-in: stay in the tray (notifications keep working) until the person opens the app
const startHidden = process.argv.includes('--hidden') || (isMac && app.getLoginItemSettings().wasOpenedAsHidden);
const upd = { version: '', percent: 0, ready: false, error: false, notes: '' };
const state = { ready: false, failed: false, loading: true, online: true, slow: false, updateReady: '', fullscreen: false, lastUrl: '', title: '', lang: 'ar', user: null, unread: 0, synced: 0 };
let notes = { unread: 0, items: [] };
// the app speaks the office language (Arabic / English), like the website
const L = (ar, en) => (state.lang === 'en' ? en : ar);
{ const saved = readJson('prefs.json', {}); if (saved.lang === 'en') state.lang = 'en'; }

function pushState() {
  if (!win || win.isDestroyed()) return;
  const wc = site && site.webContents; const h = wc && wc.navigationHistory;
  win.webContents.send('shell:state', {
    ...state, quiet: quietOn(), overlay: overlayOn, version: app.getVersion(), section: wc ? sectionOf(wc.getURL()) : '',
    canBack: !!(h && h.canGoBack()), canForward: !!(h && h.canGoForward())
  });
}

function layout() {
  if (!win || !site) return;
  const [w, h] = win.getContentSize();
  site.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR - FOOT) });
  if (overlay) overlay.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
}
let attached = false;
function showSite(on) {
  if (!site || on === attached) return;
  if (on) { win.contentView.addChildView(site); layout(); site.webContents.focus(); } else win.contentView.removeChildView(site);
  attached = on;
}

// ---------- quick search (Ctrl+K) and notification centre: a transparent layer above the office ----------
function openOverlay(mode) {
  if (!win || !state.ready || state.failed) return;
  if (overlayOn === mode) return closeOverlay();
  if (!overlay) {
    overlay = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'shell-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
    overlay.setBackgroundColor('#00000000');
    overlay.webContents.loadFile(path.join(__dirname, 'overlay.html'));
    overlay.webContents.on('before-input-event', onKeys);
  }
  if (!overlayOn) win.contentView.addChildView(overlay);
  overlayOn = mode; layout();
  const send = () => { overlay.webContents.send('shell:overlay', { mode, lang: state.lang, notes, user: state.user }); overlay.webContents.focus(); };
  if (overlay.webContents.isLoading()) overlay.webContents.once('did-finish-load', send); else send();
  pushState();
}
function closeOverlay() {
  if (!overlay || !overlayOn) return;
  win.contentView.removeChildView(overlay); overlayOn = '';
  overlay.webContents.send('shell:overlay', { mode: '', lang: state.lang });
  if (site) site.webContents.focus();
  pushState();
}
const siteJs = (code) => (site ? site.webContents.executeJavaScript(code).catch(() => null) : Promise.resolve(null));

// The office inside the app: hide website-only parts (public header/footer, chat bubble, "download the app" prompts)
const SITE_CSS = `
/* the app is the office & staff portal only: no public-website header, footer, links or chat */
#app > header.header, #app > footer.footer, .soc-rail, .sc-fab, .sc-panel,
.o-desk-top, .o-desk-link, .o-desk-banner, [data-p="desk-app"],
a.o-site-link[href="#/"], a.p-site-link[href="#/"], .mobile-dash-nav a[href="#/"], .o-pop a[href="#/"], .p-auth-copy { display: none !important; }
::-webkit-scrollbar { width: 11px; height: 11px; }
::-webkit-scrollbar-thumb { background: rgba(150, 160, 150, .28); border-radius: 8px; border: 3px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background-color: rgba(150, 160, 150, .45); }
::-webkit-scrollbar-track { background: transparent; }
.p-auth { min-height: 100vh; display: grid; align-items: center; }
/* desktop app: staff sign-in screen */
.p-applogin { min-height: 100vh; display: grid; place-items: center; padding: 32px; background: radial-gradient(900px 600px at 80% 20%, rgba(201,162,74,.10), transparent 60%), radial-gradient(800px 600px at 10% 100%, rgba(40,120,80,.14), transparent 60%), #111a15; color: #eee6cc; }
.pal-wrap { width: min(980px, 100%); display: grid; grid-template-columns: 1.05fr 1fr; border-radius: 26px; overflow: hidden; border: 1px solid rgba(233,220,181,.10); box-shadow: 0 30px 80px rgba(0,0,0,.45); background: #15201a; }
.pal-side { padding: 48px 44px; display: flex; flex-direction: column; justify-content: center; gap: 14px; background: linear-gradient(160deg, rgba(201,162,74,.16), rgba(201,162,74,.02) 55%), #17241d; border-inline-end: 1px solid rgba(233,220,181,.08); }
.pal-side img { width: 88px; height: 88px; border-radius: 50%; box-shadow: 0 0 0 1px rgba(214,178,90,.4), 0 12px 30px rgba(0,0,0,.35); }
.pal-side h1 { font-size: 34px; font-weight: 800; margin: 6px 0 0; color: #f3ead0; }
.pal-side p { color: #a9b9ae; line-height: 1.9; font-size: 15px; margin: 0; }
.pal-side ul { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 10px; }
.pal-side li { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 14.5px; color: #e6dcc0; }
.pal-side li svg { width: 20px; height: 20px; padding: 3px; border-radius: 50%; background: rgba(214,178,90,.18); color: #d9b45c; flex: none; }
.pal-card { padding: 44px 42px; display: flex; flex-direction: column; justify-content: center; }
.pal-card h2 { font-size: 24px; font-weight: 800; margin: 0; color: #f3ead0; }
.pal-sub { color: #a9b9ae; margin: 6px 0 18px; font-size: 14.5px; }
.pal-card .p-tabs { margin-bottom: 18px; }
.pal-card .field { color: #d9d0b4; }
.pal-card input { background: #0f1713 !important; border-color: rgba(233,220,181,.14) !important; color: #f3ead0 !important; }
.pal-card input:focus { border-color: #c9a24a !important; box-shadow: 0 0 0 3px rgba(201,162,74,.18) !important; }
.pal-note { display: block; margin-top: 18px; color: #8fa196; font-size: 12.5px; line-height: 1.7; }
@media (max-width: 860px) { .pal-wrap { grid-template-columns: 1fr; } .pal-side { padding: 30px; } .pal-side ul { display: none; } }
.pal-card .btn.full { background: linear-gradient(145deg, #e2c06b, #b38a2e) !important; color: #14201a !important; border: 0 !important; font-weight: 800; box-shadow: 0 10px 26px rgba(201,162,74,.22); }
.pal-card .btn.full:hover { filter: brightness(1.06); }
.pal-card .p-forgot-link { display: none; }
#app > main.p-applogin { zoom: 1 !important; }
`;

function createWindow() {
  const st = readJson('window-state.json', { width: 1440, height: 900, maximized: true });
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1440, height: st.height || 900, minWidth: 1024, minHeight: 680,
    title: 'مكتب SAS', backgroundColor: '#131916', show: false,
    icon: path.join(__dirname, '..', 'build', isWin ? 'icon.ico' : 'icon.png'),
    titleBarStyle: 'hidden',
    ...(isWin ? { titleBarOverlay: { color: '#0d1310', symbolColor: '#c5d2c9', height: BAR - 1 } } : {}),
    ...(isMac ? { trafficLightPosition: { x: 14, y: 13 } } : {}),
    webPreferences: { preload: path.join(__dirname, 'shell-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  if (!isMac) win.setMenuBarVisibility(false);
  if (st.maximized) win.maximize();
  win.loadFile(path.join(__dirname, 'shell.html'));
  win.once('ready-to-show', () => { if (!startHidden) win.show(); });
  const save = () => { try { if (!win.isFullScreen()) writeJson('window-state.json', { ...win.getNormalBounds(), maximized: win.isMaximized() }); } catch { /* ignore */ } };
  ['resize', 'move', 'close'].forEach((ev) => win.on(ev, save));
  // closing the window keeps the app running in the background (tray), so alerts still arrive; Quit ends it
  win.on('close', (e) => {
    if (app.isQuitting || !prefsGet().background) return;
    e.preventDefault(); win.hide();
    if (!prefsGet().trayTold) { prefsSet({ trayTold: true }); notify(L('مكتب SAS يعمل في الخلفية', 'SAS Office is still running'), L('ستصلك التنبيهات هنا. افتحه من أيقونته بجوار الساعة، وللإغلاق الكامل اختر «إنهاء».', 'Alerts will still reach you. Open it from its icon by the clock; choose Quit to close it completely.')); }
  });
  ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach((ev) => win.on(ev, () => { state.fullscreen = win.isFullScreen(); layout(); pushState(); }));
  win.on('closed', () => { win = null; site = null; attached = false; });
  win.on('show', () => checkSiteVersion());
  win.on('focus', () => { checkSiteVersion(); unseen = 0; win.flashFrame(false); try { app.setBadgeCount(0); } catch { /* ignore */ } setBadge(0); });
  win.webContents.on('before-input-event', onKeys);
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // ----- the office view -----
  site = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  site.setBackgroundColor('#131916');
  const wc = site.webContents;
  wc.on('before-input-event', onKeys);
  wc.on('dom-ready', () => wc.insertCSS(SITE_CSS).catch(() => {}));

  // Links outside the academy open in the normal browser (WhatsApp, maps, payment pages…); receipts & reports open in a window
  wc.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || /^https:\/\/sas-egy\.net\/(#\/(office|portal)|[^#]*\.(pdf|png|jpe?g|csv|xlsx))/.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#ffffff', icon: path.join(__dirname, '..', 'build', 'icon.png') } };
    if (/^(https?:|mailto:|tel:|whatsapp:)/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!allowed(url)) { e.preventDefault(); if (/^(https?:|mailto:|tel:)/.test(url)) shell.openExternal(url); } });

  // Staff office & portal only: public website pages open in the browser and the app returns to the office
  const guard = (url) => {
    let u; try { u = new URL(url); } catch { return; }
    if (!u.hostname.endsWith('sas-egy.net') && !(DEV && url.startsWith(DEV))) return;
    const first = routeOf(url).split(/[/?]/)[0];
    if (STAFF_ROUTES.has(first)) { if (first === 'office' || first === 'portal') writeJson('last.json', { url }); return; }
    if (first) shell.openExternal(url);
    wc.loadURL(HOME);
  };
  wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) { guard(url); pushState(); checkSiteVersion(); } });
  wc.on('did-navigate', (_e, url) => { guard(url); pushState(); });
  wc.on('did-start-loading', () => { state.loading = true; pushState(); });
  wc.on('did-stop-loading', () => { state.loading = false; pushState(); });
  wc.on('did-finish-load', () => {
    if (state.failed) return;
    wc.executeJavaScript(`window.SAS_QUIET_UNTIL=${quietOn() ? quietUntil() : 0}`).catch(() => {});
    state.ready = true; state.online = true; state.slow = false;
    setTimeout(() => { showSite(true); pushState(); }, attached ? 0 : 250);
  });
  wc.on('did-fail-load', (_e, code, _d, url, isMain) => {
    if (!isMain || code === -3) return;
    state.failed = true; state.online = false; state.lastUrl = url || state.lastUrl; showSite(false); pushState();
  });
  wc.on('render-process-gone', (_e, d) => { logProblem('page stopped', d); state.failed = true; showSite(false); pushState(); });
  wc.on('page-title-updated', (_e, title) => {
    const clean = title && !/^https?:/.test(title) ? title.split('|')[0].trim() : '';
    state.title = clean; if (win) win.setTitle(clean ? clean + ' — ' + L('مكتب SAS', 'SAS Office') : L('مكتب SAS', 'SAS Office')); pushState();
  });
  wc.on('context-menu', (_e, p) => {
    const items = [];
    if (p.isEditable) items.push({ label: L('قص', 'Cut'), role: 'cut', enabled: p.editFlags.canCut }, { label: L('نسخ', 'Copy'), role: 'copy', enabled: p.editFlags.canCopy }, { label: L('لصق', 'Paste'), role: 'paste', enabled: p.editFlags.canPaste }, { type: 'separator' }, { label: L('تحديد الكل', 'Select all'), role: 'selectAll' });
    else if (p.selectionText) items.push({ label: L('نسخ', 'Copy'), role: 'copy' });
    if (p.linkURL) items.push({ type: 'separator' }, { label: L('نسخ الرابط', 'Copy link'), click: () => clipboard.writeText(p.linkURL) }, { label: L('فتح في المتصفح', 'Open in browser'), click: () => shell.openExternal(p.linkURL) });
    if (!items.length) items.push({ label: L('رجوع', 'Back'), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() }, { label: L('تحديث الصفحة', 'Reload'), click: () => wc.reload() }, { label: L('طباعة…', 'Print…'), click: () => wc.print() });
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  const last = readJson('last.json', {}).url;
  state.lastUrl = last && last.startsWith(SITE + '/#/') && /#\/(office|portal)/.test(last) ? last : HOME;
  setTimeout(() => { if (!state.ready && !state.failed) { state.slow = true; pushState(); } }, 9000);
  // Fast start: keep the office's files on this computer (they are versioned, so updates still arrive at once);
  // the page itself is always asked fresh, and old copies are dropped once after the app is updated.
  const prefs = readJson('prefs.json', {});
  const start = () => wc.loadURL(state.lastUrl, { extraHeaders: 'Cache-Control: no-cache\nPragma: no-cache\n' });
  if (prefs.cacheVer !== app.getVersion()) session.defaultSession.clearCache().catch(() => {}).finally(() => { writeJson('prefs.json', { ...readJson('prefs.json', {}), cacheVer: app.getVersion() }); start(); });
  else start();
}


// ---------- always run the latest site ----------
// The app can stay open in the tray for days; the page then keeps old code in memory. When the window is shown or
// focused (at most every 3 minutes, never while hidden) we ask the live site for its office version; if it changed,
// the page reloads by itself — or, if someone is typing or a form is open, a small bar asks to update.
let verAt = 0;
async function checkSiteVersion(force) {
  if (!site || state.failed || !win || !win.isVisible()) return;
  if (!force && Date.now() - verAt < 120000) return; verAt = Date.now();
  const wc = site.webContents;
  try {
    const r = await wc.executeJavaScript(`(async () => {
      const RX = /[\\w.-]+\\.(?:js|css)\\?v=[\\w.-]+/g; const have = {};
      document.querySelectorAll('script[src],link[href],meta[name=sas-office]').forEach((e) => ((e.getAttribute('src') || e.getAttribute('href') || e.getAttribute('content') || '').match(RX) || []).forEach((x) => { have[x] = 1; }));
      const h = await fetch('/index.html?_=' + Date.now(), { cache: 'no-store' }).then((x) => x.ok ? x.text() : '').catch(() => '');
      const all = h.match(RX) || []; const mine = 'x'; const live = all.length && all.some((x) => !have[x]) ? 'new' : 'x';
      const busy = !!document.querySelector('dialog[open], .modal.open, #p-modal:not([hidden])') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
      return { mine, live, busy };
    })()`, true);
    if (!r || !r.live || r.live === r.mine) return;
    // just published: wait 90 s for the servers to finish spreading the new files, then load them
    if (!force) { if (!checkSiteVersion.wait) checkSiteVersion.wait = setTimeout(() => { checkSiteVersion.wait = null; checkSiteVersion(true); }, 90000); return; }
    if (!r.busy) { logProblem('site updated', { from: r.mine, to: r.live }); wc.reloadIgnoringCache(); return; }
    wc.executeJavaScript(`(() => { if (document.getElementById('sas-upd')) return; const b = document.createElement('div'); b.id = 'sas-upd'; const en = document.documentElement.lang === 'en';
      b.style.cssText = 'position:fixed;inset-inline:0;bottom:16px;margin:auto;width:max-content;max-width:92vw;z-index:2147483000;display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:14px;background:#18211c;color:#e9efe9;border:1px solid #c8a24d80;box-shadow:0 12px 30px #0006;font:600 14px Cairo,system-ui';
      b.innerHTML = '<span>' + (en ? 'A new version is ready' : 'فيه نسخة جديدة من النظام') + '</span><button type="button" style="background:#c8a24d;color:#10231a;border:0;border-radius:10px;padding:6px 14px;font:inherit;cursor:pointer">' + (en ? 'Update now' : 'تحديث الآن') + '</button>';
      b.querySelector('button').onclick = () => location.reload(); document.body.appendChild(b); })()`, true).catch(() => {});
  } catch (e) { /* offline or page busy: try again next time */ }
}

// ---------- title-bar actions ----------
const go = (r) => { if (!site) return; state.failed = false; site.webContents.loadURL(SITE + '/#/' + r); };
// a page asked for by a taskbar shortcut (--go=portal/payments) or a link (sas-office://portal/payments)
function routeFromArgs(argv) {
  for (const a of argv || []) {
    let r = '';
    if (a.startsWith('--go=')) r = a.slice(5);
    else if (a.startsWith('sas-office://')) r = a.slice(13).replace(/^\/+/, '');
    r = r.replace(/[^a-z0-9/_-]/gi, '').slice(0, 80);
    if (r && STAFF_ROUTES.has(r.split('/')[0])) return r;
    if (a === '--search') return '#search';
  }
  return '';
}
function openRoute(r) { if (!r) return; showWin(); if (r === '#search') setTimeout(() => openOverlay('palette'), 300); else setTimeout(() => go(r), win && site ? 0 : 1500); }
// Windows taskbar: small gold dot on the icon while there are unseen notices
let badgeImg = null;
function setBadge(n) {
  if (!isWin || !win) return;
  try { if (!badgeImg) badgeImg = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'badge.png')); win.setOverlayIcon(n > 0 ? badgeImg : null, n > 0 ? String(n) : ''); } catch { /* ignore */ }
}
// ---------- quiet alerts (2.3.0): no chime, no pop-up, no flashing for a while — notices still arrive and are counted ----------
const quietUntil = () => Number(prefsGet().quietUntil || 0);
const quietOn = () => quietUntil() > Date.now();
function sendQuiet() { siteJs(`window.SAS_QUIET_UNTIL=${quietOn() ? quietUntil() : 0}`); state.quiet = quietOn(); pushState(); if (tray) tray.setContextMenu(trayMenu()); }
function setQuiet(kind) {
  let until = 0;
  if (kind === 'hour') until = Date.now() + 3600e3;
  else if (kind === 'morning') { const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= 8 ? 1 : 0)); d.setHours(8, 0, 0, 0); until = d.getTime(); }
  prefsSet({ quietUntil: until }); sendQuiet();
  clearTimeout(setQuiet.t); if (until) setQuiet.t = setTimeout(sendQuiet, Math.min(until - Date.now() + 500, 2147483000));
}
const quietMenu = () => [
  { label: L('التنبيهات شغّالة', 'Alerts on'), type: 'radio', checked: !quietOn(), click: () => setQuiet('') },
  { label: L('إيقاف الصوت والتنبيهات ساعة', 'Quiet for one hour'), type: 'radio', checked: quietOn() && quietUntil() - Date.now() <= 3600e3, click: () => setQuiet('hour') },
  { label: L('إيقافها لحد 8 الصبح', 'Quiet until 8 am'), type: 'radio', checked: quietOn() && quietUntil() - Date.now() > 3600e3, click: () => setQuiet('morning') }
];
// ---------- card scanner from any page (2.3.0): a card read while no text box is selected opens the check-in desk ----------
ipcMain.on('sas:scan', (_e, code) => {
  if (prefsGet().scanAnywhere === false || !site) return;
  const c = String(code || '').replace(/[^0-9A-Za-z-]/g, '').slice(0, 40); if (c.length < 4) return;
  siteJs(`window.__sasDesk && window.__sasDesk.player(null, 'attend', ${JSON.stringify(c)})`);
});
// ---------- a second window (2.3.0): e.g. the cash desk on one screen and the office on another ----------
const extraWins = new Set();
function openExtraWindow(url) {
  const w = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600, backgroundColor: '#131916', autoHideMenuBar: true, title: L('مكتب SAS', 'SAS Office'),
    icon: path.join(__dirname, '..', 'build', isWin ? 'icon.ico' : 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  const wc = w.webContents;
  wc.setWindowOpenHandler(({ url: u }) => { if (/^(https?:|mailto:|tel:|whatsapp:)/.test(u) && !allowed(u)) shell.openExternal(u); return { action: allowed(u) ? 'allow' : 'deny' }; });
  wc.on('will-navigate', (e, u) => { if (!allowed(u)) { e.preventDefault(); if (/^(https?:|mailto:|tel:)/.test(u)) shell.openExternal(u); } });
  wc.on('dom-ready', () => { wc.insertCSS(SITE_CSS).catch(() => {}); wc.executeJavaScript(`window.SAS_QUIET_UNTIL=${quietOn() ? quietUntil() : 0}`).catch(() => {}); });
  wc.on('before-input-event', (e, input) => { const mod = isMac ? input.meta : input.control; const k = (input.key || '').toLowerCase(); if (input.type === 'keyDown' && ((mod && k === 'r') || k === 'f5')) { e.preventDefault(); wc.reload(); } });
  w.loadURL(url && url.startsWith(SITE + '/#/') ? url : SITE + '/#/portal/payments');
  extraWins.add(w); w.on('closed', () => extraWins.delete(w));
}
// ---------- receipts straight to the receipt printer (chosen once in the menu), no print window ----------
let printers = [];
async function loadPrinters() { try { printers = win ? await win.webContents.getPrintersAsync() : []; } catch { printers = []; } return printers; }
ipcMain.handle('sas:print-html', async (e, html, opts) => {
  if (!site || e.sender !== site.webContents) return { ok: false };
  const p = prefsGet(); const kind = opts && opts.kind === 'receipt' ? 'receipt' : 'doc';
  const device = kind === 'receipt' ? p.receiptPrinter : '';
  if (!device) return { ok: false, reason: 'no-printer' };
  const pw = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await pw.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(String(html || '').slice(0, 3e6), 'utf8').toString('base64'));
    await new Promise((r) => setTimeout(r, 700)); // logo and fonts
    const ok = await new Promise((res) => pw.webContents.print({ silent: true, deviceName: device, printBackground: true, margins: { marginType: 'none' } }, (done, why) => { if (!done) logProblem('print', why); res(done); }));
    return { ok };
  } catch (err) { logProblem('print', err); return { ok: false }; }
  finally { setTimeout(() => { try { pw.destroy(); } catch { /* ignore */ } }, 1500); }
});
function printerMenu() {
  const cur = prefsGet().receiptPrinter || '';
  return [{ label: L('اسأل كل مرة (نافذة الطباعة)', 'Ask every time (print window)'), type: 'radio', checked: !cur, click: () => prefsSet({ receiptPrinter: '' }) },
    ...printers.map((x) => ({ label: x.displayName || x.name, type: 'radio', checked: cur === x.name, click: () => prefsSet({ receiptPrinter: x.name }) }))];
}
function shortcutsHelp() {
  const m = isMac ? '⌘' : 'Ctrl';
  dialog.showMessageBox(win, { type: 'info', title: L('اختصارات لوحة المفاتيح', 'Keyboard shortcuts'), message: L('اختصارات لوحة المفاتيح', 'Keyboard shortcuts'), buttons: [L('تمام', 'OK')],
    detail: [[`${m}+K`, L('بحث سريع عن لاعب أو صفحة', 'Quick search for a player or page')], [`${m}+Shift+N`, L('نافذة إضافية (شاشة تانية)', 'Another window (second screen)')], [`${m}+Shift+Space`, L('فتح البرنامج والبحث من أي مكان في الجهاز', 'Open the app and search from anywhere')], [`${m}+1`, L('المكتب', 'Office')], [`${m}+2`, L('البوابة', 'Portal')], [`${m}+3`, L('شبّاك التحصيل', 'Cash desk')], [`${m}+4`, L('التسجيل والحضور', 'Registration & attendance')], [`${m}+P`, L('طباعة الصفحة', 'Print the page')], [`${m}+R / F5`, L('تحديث الصفحة', 'Reload')], [`${m}+ + / −`, L('تكبير / تصغير', 'Zoom in / out')], [`${m}+/`, L('هذه القائمة', 'This list')], [`${m}+Q`, L('إنهاء البرنامج', 'Quit')]].map((x) => x[0] + '   —   ' + x[1]).join('\n') });
}
const retry = () => { if (!site || !state.failed) return; state.failed = false; state.online = true; pushState(); site.webContents.loadURL(state.lastUrl || HOME); };
const zoom = (d) => { if (!site) return; const wc = site.webContents; wc.setZoomLevel(d === 0 ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + d))); };
ipcMain.on('shell:shell-ready', pushState);
ipcMain.on('shell:go', (_e, r) => { if (['office', 'portal', 'portal/payments', 'portal/desk'].includes(r)) go(r); });
ipcMain.on('shell:back', () => site && site.webContents.navigationHistory.canGoBack() && site.webContents.navigationHistory.goBack());
ipcMain.on('shell:forward', () => site && site.webContents.navigationHistory.canGoForward() && site.webContents.navigationHistory.goForward());
ipcMain.on('shell:reload', () => { if (state.failed) retry(); else if (site) site.webContents.reloadIgnoringCache(); });
ipcMain.on('shell:retry', retry);
ipcMain.on('shell:quiet-off', () => setQuiet(''));
ipcMain.on('shell:install-update', () => { if (updater && upd.ready) { app.isQuitting = true; setImmediate(() => updater.quitAndInstall(true, true)); } });
ipcMain.on('shell:update-later', () => { if (updWin && !updWin.isDestroyed()) updWin.close(); });
ipcMain.on('shell:update-ready-ui', () => sendUpd());
ipcMain.on('sas:focus', showWin);
ipcMain.on('sas:attention', (_e, n) => {
  if (!win) return;
  unseen += Math.max(1, Math.min(99, Number(n) || 1));
  if (isMac) app.setBadgeCount(unseen); else app.setBadgeCount && app.setBadgeCount(unseen);
  if (!win.isFocused()) { if (!quietOn()) win.flashFrame(true); setBadge(unseen); }
  if (tray) tray.setToolTip(L('مكتب SAS — ', 'SAS Office — ') + unseen + L(' إشعار جديد', ' new'));
});
ipcMain.on('shell:menu', async (_e, pos) => { await loadPrinters(); appMenu().popup({ window: win, x: pos && pos.x, y: pos && pos.y }); });
ipcMain.on('shell:palette', () => openOverlay('palette'));
ipcMain.on('shell:bell', () => openOverlay('notes'));
ipcMain.on('shell:ov-close', closeOverlay);
ipcMain.handle('shell:ov-search', (_e, q) => siteJs(`window.__sasDesk ? window.__sasDesk.search(${JSON.stringify(String(q || '').slice(0, 60))}) : {players:[],pages:[]}`));
ipcMain.on('shell:ov-run', (_e, a) => {
  if (!a || typeof a !== 'object') return;
  closeOverlay();
  const href = String(a.href || '');
  if (a.kind === 'page' && /^#\/(office|portal)/.test(href)) siteJs(`location.hash = ${JSON.stringify(href)}`);
  else if (a.kind === 'player') siteJs(`window.__sasDesk && window.__sasDesk.player(${JSON.stringify(String(a.id || ''))}, ${JSON.stringify(String(a.how || 'open'))}, ${JSON.stringify(String(a.barcode || ''))}, ${JSON.stringify(String(a.name || ''))})`);
  else if (a.kind === 'note') { siteJs(`window.__sasDesk && window.__sasDesk.markRead(${JSON.stringify(String(a.id || ''))})`); siteJs(`location.hash = location.hash.indexOf('#/portal') === 0 ? '#/portal/inbox' : '#/office'`); }
});
ipcMain.on('shell:ov-read', (_e, id) => siteJs(`window.__sasDesk && window.__sasDesk.markRead(${JSON.stringify(String(id || 'all'))})`));
ipcMain.on('sas:user', (_e, u) => {
  state.user = u && typeof u === 'object' ? { name: String(u.name || '').slice(0, 80), email: String(u.email || '').slice(0, 120), branch: String(u.branch || '').slice(0, 60), initial: String(u.initial || '').slice(0, 2) } : null;
  pushState();
});
ipcMain.on('sas:notices', (_e, n) => {
  const items = Array.isArray(n && n.items) ? n.items.slice(0, 30).map((x) => ({ id: String(x.id || ''), title: String(x.title || '').slice(0, 160), body: String(x.body || '').slice(0, 400), at: String(x.created_at || ''), read: !!x.read_at })) : [];
  notes = { unread: Math.max(0, Number(n && n.unread) || 0), items }; state.unread = notes.unread; state.synced = Date.now();
  if (overlay && overlayOn === 'notes') overlay.webContents.send('shell:overlay', { mode: 'notes', lang: state.lang, notes, user: state.user });
  pushState();
});
ipcMain.handle('sas:version', () => app.getVersion());
ipcMain.on('sas:mode', (_e, m) => { const v = m === 'day' ? 'light' : 'dark'; if (nativeTheme.themeSource !== v) nativeTheme.themeSource = v; });
ipcMain.on('sas:lang', (_e, lg) => {
  const v = lg === 'en' ? 'en' : 'ar'; if (v === state.lang) return;
  state.lang = v; prefsSet({ lang: v }); buildMenu(); pushState(); sendUpd();
});

function about() {
  dialog.showMessageBox(win, { type: 'info', title: L('حول البرنامج', 'About'), icon: path.join(__dirname, 'img', 'logo.png'), message: L('مكتب SAS — أكاديمية سلام الرياضية', 'SAS Office — Salam Academy Sports'), detail: L(`الإصدار ${app.getVersion()}\nالمكتب وبوابة الموظفين على sas-egy.net\nيتحدّث البرنامج تلقائيًا.\n\nتصميم وتطوير Athar`, `Version ${app.getVersion()}\nThe office and staff portal of sas-egy.net\nUpdates itself automatically.\n\nDesigned & developed by Athar`), buttons: [L('تم', 'OK')] });
}
async function clearData() {
  const r = await dialog.showMessageBox(win, { type: 'warning', buttons: [L('مسح وتسجيل الخروج', 'Clear & sign out'), L('إلغاء', 'Cancel')], defaultId: 1, cancelId: 1, message: L('مسح بيانات البرنامج؟', 'Clear the app data?'), detail: L('سيتم تسجيل الخروج ومسح البيانات المؤقتة لهذا الجهاز فقط.', 'You will be signed out and this computer’s temporary data will be cleared.') });
  if (r.response === 0) { await session.defaultSession.clearStorageData(); writeJson('last.json', {}); go('office'); }
}
// switch the office language from the app menu (uses the site's own language button)
function toggleLang() {
  if (!site) return;
  site.webContents.executeJavaScript(`(function(){var b=document.querySelector('[data-action="lang"]');if(b){b.click();return 1}try{localStorage.setItem('sas-lang',${JSON.stringify(state.lang === 'en' ? 'ar' : 'en')})}catch(e){}location.reload();return 0})()`).catch(() => {});
}
function appMenu() {
  const u = state.user;
  return Menu.buildFromTemplate([
    ...(u ? [{ label: u.name, enabled: false }, { label: u.email + (u.branch ? ' · ' + u.branch : ''), enabled: false }, { type: 'separator' }] : []),
    { label: L('بحث سريع', 'Quick search'), accelerator: 'CmdOrCtrl+K', click: () => openOverlay('palette') },
    { type: 'separator' },
    { label: L('المكتب', 'Office'), accelerator: 'CmdOrCtrl+1', click: () => go('office') },
    { label: L('البوابة', 'Portal'), accelerator: 'CmdOrCtrl+2', click: () => go('portal') },
    { label: L('شبّاك التحصيل', 'Cash desk'), accelerator: 'CmdOrCtrl+3', click: () => go('portal/payments') },
    { label: L('التسجيل والحضور', 'Registration & attendance'), accelerator: 'CmdOrCtrl+4', click: () => go('portal/desk') },
    { type: 'separator' },
    { label: L('English', 'العربية'), click: toggleLang },
    { label: L('تحديث الصفحة', 'Reload'), accelerator: 'CmdOrCtrl+R', click: () => site && site.webContents.reloadIgnoringCache() },
    { label: L('طباعة…', 'Print…'), accelerator: 'CmdOrCtrl+P', click: () => site && site.webContents.print() },
    { label: L('حجم العرض', 'Zoom'), submenu: [
      { label: L('تكبير', 'Zoom in'), accelerator: 'CmdOrCtrl+=', click: () => zoom(0.5) },
      { label: L('تصغير', 'Zoom out'), accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
      { label: L('الحجم الطبيعي', 'Actual size'), accelerator: 'CmdOrCtrl+0', click: () => zoom(0) }
    ] },
    { label: L('ملء الشاشة', 'Full screen'), accelerator: isMac ? 'Ctrl+Cmd+F' : 'F11', click: () => win && win.setFullScreen(!win.isFullScreen()) },
    { type: 'separator' },
    { label: L('طابعة الإيصالات', 'Receipt printer'), submenu: printerMenu() },
    { label: L('اختصارات لوحة المفاتيح', 'Keyboard shortcuts'), accelerator: 'CmdOrCtrl+/', click: shortcutsHelp },
    { label: L('فتح سجل المشكلات', 'Open problem log'), click: () => { fs.mkdirSync(logDir(), { recursive: true }); shell.openPath(logDir()); } },
    { type: 'separator' },
    { label: L('التحقق من وجود تحديث', 'Check for updates'), click: () => checkUpdates(true) },
    { label: L('مسح البيانات وتسجيل الخروج…', 'Clear data & sign out…'), click: clearData },
    { label: L('حول البرنامج', 'About SAS Office'), click: about },
    { type: 'separator' },
    ...(u ? [{ label: L('تسجيل الخروج', 'Sign out'), click: () => siteJs(`(function(){var b=document.querySelector('[data-o="signout"],[data-p="signout"]');if(b){b.click();return 1}return 0})()`) }] : []),
    { label: L('يعمل عند تشغيل الجهاز', 'Start with the computer'), type: 'checkbox', checked: prefsGet().autostart, click: (m) => setAutostart(m.checked) },
    { label: L('يبقى يعمل في الخلفية عند الإغلاق', 'Keep running when closed'), type: 'checkbox', checked: prefsGet().background, click: (m) => prefsSet({ background: m.checked }) },
    { label: L('تجربة التنبيه', 'Test an alert'), click: testAlert },
    { label: L('إيقاف التنبيهات مؤقتًا', 'Pause alerts'), submenu: quietMenu() },
    { label: L('قراءة الكارت من أي صفحة', 'Read cards from any page'), type: 'checkbox', checked: prefsGet().scanAnywhere !== false, click: (m) => prefsSet({ scanAnywhere: m.checked }) },
    { label: L('فتح نافذة إضافية (شاشة تانية)', 'Open another window (second screen)'), accelerator: 'CmdOrCtrl+Shift+N', click: () => openExtraWindow(site && site.webContents.getURL()) },
    { type: 'separator' },
    { label: L('إنهاء', 'Quit'), accelerator: isMac ? 'Cmd+Q' : 'Ctrl+Q', click: quitApp }
  ]);
}

// Keyboard shortcuts (work in the title bar and in the office)
function onKeys(e, input) {
  if (input.type !== 'keyDown') return;
  const mod = isMac ? input.meta : input.control; const k = (input.key || '').toLowerCase();
  let hit = true;
  if (mod && k === 'k') openOverlay('palette');
  else if (k === 'escape' && overlayOn) closeOverlay();
  else if (mod && k === '1') go('office');
  else if (mod && k === '2') go('portal');
  else if (mod && k === '3') go('portal/payments');
  else if (mod && k === '4') go('portal/desk');
  else if ((mod && k === 'r') || k === 'f5') { if (state.failed) retry(); else site && site.webContents.reloadIgnoringCache(); }
  else if (mod && k === 'p') site && site.webContents.print();
  else if (mod && (k === '=' || k === '+')) zoom(0.5);
  else if (mod && k === '-') zoom(-0.5);
  else if (mod && k === '0') zoom(0);
  else if ((input.alt && k === 'arrowleft') || (isMac && input.meta && k === '[')) site && site.webContents.navigationHistory.canGoBack() && site.webContents.navigationHistory.goBack();
  else if ((input.alt && k === 'arrowright') || (isMac && input.meta && k === ']')) site && site.webContents.navigationHistory.canGoForward() && site.webContents.navigationHistory.goForward();
  else if (!isMac && k === 'f11') win && win.setFullScreen(!win.isFullScreen());
  else if (mod && k === '/') shortcutsHelp();
  else if (mod && input.shift && k === 'n') openExtraWindow(site && site.webContents.getURL());
  else hit = false;
  if (hit) e.preventDefault();
}

// macOS needs an app menu for copy / paste and Cmd+Q; Windows uses the title-bar menu
function buildMenu() {
  if (!isMac) { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'SAS Office', submenu: [{ label: L('حول مكتب SAS', 'About SAS Office'), click: about }, { label: L('التحقق من وجود تحديث', 'Check for updates'), click: () => checkUpdates(true) }, { type: 'separator' }, { label: L('إخفاء', 'Hide'), role: 'hide' }, { label: L('إخفاء الآخرين', 'Hide others'), role: 'hideOthers' }, { type: 'separator' }, { label: L('إنهاء', 'Quit'), role: 'quit' }] },
    { label: L('تحرير', 'Edit'), submenu: [{ label: L('تراجع', 'Undo'), role: 'undo' }, { label: L('إعادة', 'Redo'), role: 'redo' }, { type: 'separator' }, { label: L('قص', 'Cut'), role: 'cut' }, { label: L('نسخ', 'Copy'), role: 'copy' }, { label: L('لصق', 'Paste'), role: 'paste' }, { label: L('تحديد الكل', 'Select all'), role: 'selectAll' }] },
    { label: L('انتقال', 'Go'), submenu: [{ label: L('المكتب', 'Office'), accelerator: 'Cmd+1', click: () => go('office') }, { label: L('البوابة', 'Portal'), accelerator: 'Cmd+2', click: () => go('portal') }, { label: L('شبّاك التحصيل', 'Cash desk'), accelerator: 'Cmd+3', click: () => go('portal/payments') }, { label: L('التسجيل والحضور', 'Registration & attendance'), accelerator: 'Cmd+4', click: () => go('portal/desk') }, { type: 'separator' }, { label: L('English', 'العربية'), click: toggleLang }] },
    { label: L('نافذة', 'Window'), role: 'windowMenu' }
  ]));
}

// ---------- auto-update (GitHub releases) ----------
// A new version downloads by itself; a small window shows the progress and then "restart & update".
// Nothing has to be downloaded or installed by hand, and sign-in and data stay as they are.
let updater = null;
// release notes (GitHub release text) as plain lines for the update window
const notesText = (n) => { const t = Array.isArray(n) ? n.map((x) => x.note || '').join('\n') : String(n || ''); return t.replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.replace(/^[-*•\s]+/, '').trim()).filter(Boolean).slice(0, 6).join('\n'); };
function sendUpd() { if (updWin && !updWin.isDestroyed()) updWin.webContents.send('shell:update', { ...upd, current: app.getVersion(), lang: state.lang }); state.updateReady = upd.ready ? upd.version : ''; pushState(); }
function showUpdateWindow() {
  if (!win || !win.isVisible()) return; // running in the background: the update installs when the app closes, or from the green button
  if (updWin && !updWin.isDestroyed()) { updWin.show(); return sendUpd(); }
  updWin = new BrowserWindow({
    parent: win, modal: false, width: 580, height: 520, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    frame: false, transparent: true, show: false, alwaysOnTop: false, skipTaskbar: true, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'shell-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  updWin.loadFile(path.join(__dirname, 'update.html'));
  updWin.once('ready-to-show', () => { const b = win.getBounds(); updWin.setPosition(Math.round(b.x + (b.width - 580) / 2), Math.round(b.y + Math.min(140, (b.height - 520) / 2))); updWin.show(); });
  updWin.on('closed', () => { updWin = null; });
}
function checkUpdates(manual) {
  if (!app.isPackaged) { if (manual) dialog.showMessageBox(win, { message: L('التحديث التلقائي يعمل في النسخة المثبّتة فقط.', 'Automatic updates work in the installed app only.') }); return; }
  try {
    if (!updater) {
      updater = require('electron-updater').autoUpdater;
      updater.autoDownload = true; updater.autoInstallOnAppQuit = true; updater.allowDowngrade = false;
      updater.on('update-available', (info) => { upd.notes = notesText(info.releaseNotes); upd.version = info.version; upd.percent = 0; upd.ready = false; upd.error = false; showUpdateWindow(); sendUpd(); });
      updater.on('download-progress', (p) => { upd.percent = p.percent; sendUpd(); });
      updater.on('update-downloaded', (info) => { upd.notes = upd.notes || notesText(info.releaseNotes); upd.version = info.version; upd.ready = true; upd.percent = 100; showUpdateWindow(); sendUpd(); });
      updater.on('update-not-available', () => { if (updater._manual) dialog.showMessageBox(win, { type: 'info', message: L('أنت تستخدم أحدث إصدار.', 'You have the latest version.'), detail: L('الإصدار ', 'Version ') + app.getVersion() }); });
      updater.on('error', (err) => { if (upd.version && !upd.ready) { upd.error = true; sendUpd(); } if (updater._manual) dialog.showMessageBox(win, { type: 'warning', message: L('تعذّر التحقق من التحديثات الآن.', 'Could not check for updates right now.'), detail: L('تأكد من الاتصال بالإنترنت وحاول بعد قليل.', 'Check your internet connection and try again shortly.') + '\n\n' + String((err && err.message) || err || '').slice(0, 300) }); });
    }
    updater._manual = manual;
    if (upd.ready) { showUpdateWindow(); return; }
    updater.checkForUpdates().catch(() => {});
  } catch { /* updater unavailable */ }
}

// ---------- background running, start with the computer, tray, alerts ----------
const PREF_DEFAULTS = { autostart: true, background: true };
function prefsGet() { return { ...PREF_DEFAULTS, ...readJson('prefs.json', {}) }; }
function prefsSet(v) { writeJson('prefs.json', { ...readJson('prefs.json', {}), ...v }); if (tray) tray.setContextMenu(trayMenu()); }
function showWin() { if (!win) { createWindow(); return; } if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function quitApp() { app.isQuitting = true; app.quit(); }
function setAutostart(on) {
  prefsSet({ autostart: !!on });
  if (!app.isPackaged) return;
  try { app.setLoginItemSettings(isMac ? { openAtLogin: !!on, openAsHidden: true } : { openAtLogin: !!on, path: process.execPath, args: ['--hidden'], name: 'SAS Office' }); } catch { /* ignore */ }
}
function notify(title, body) {
  try { if (!Notification.isSupported()) return; const n = new Notification({ title, body, icon: path.join(__dirname, '..', 'build', 'icon.png'), silent: false }); n.on('click', showWin); n.show(); } catch { /* ignore */ }
}
function testAlert() {
  notify(L('تجربة تنبيه — مكتب SAS', 'Test alert — SAS Office'), L('التنبيهات تعمل. ستظهر هكذا مع صوت عند وصول إشعار جديد، حتى والبرنامج في الخلفية.', 'Alerts work. New notifications appear like this with a sound, even while the app runs in the background.'));
  siteJs('(function(){try{var C=window.AudioContext||window.webkitAudioContext;var c=new C();[[880,0],[1320,.13]].forEach(function(n){var o=c.createOscillator(),g=c.createGain(),t=c.currentTime+n[1];o.frequency.value=n[0];g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.22,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.45);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.5)})}catch(e){}})()');
}
function trayMenu() {
  const p = prefsGet();
  return Menu.buildFromTemplate([
    { label: L('فتح مكتب SAS', 'Open SAS Office'), click: showWin },
    { label: L('بحث سريع', 'Quick search'), click: () => { showWin(); setTimeout(() => openOverlay('palette'), 300); } },
    { type: 'separator' },
    { label: L('يعمل عند تشغيل الجهاز', 'Start with the computer'), type: 'checkbox', checked: p.autostart, click: (m) => setAutostart(m.checked) },
    { label: L('يبقى يعمل في الخلفية عند الإغلاق', 'Keep running when closed'), type: 'checkbox', checked: p.background, click: (m) => prefsSet({ background: m.checked }) },
    { label: L('تجربة التنبيه', 'Test an alert'), click: testAlert },
    { label: quietOn() ? L('التنبيهات موقوفة مؤقتًا', 'Alerts paused') : L('إيقاف التنبيهات مؤقتًا', 'Pause alerts'), submenu: quietMenu() },
    { type: 'separator' },
    { label: L('إنهاء', 'Quit'), click: quitApp }
  ]);
}
function createTray() {
  try {
    let img = nativeImage.createFromPath(path.join(__dirname, '..', 'build', isWin ? 'icon.ico' : 'icon.png'));
    if (!isWin) img = img.resize({ width: isMac ? 18 : 22, height: isMac ? 18 : 22 });
    tray = new Tray(img);
    tray.setToolTip(L('مكتب SAS', 'SAS Office'));
    tray.setContextMenu(trayMenu());
    tray.on('click', showWin);
    tray.on('double-click', showWin);
  } catch { tray = null; }
}

app.on('second-instance', (_e, argv) => { const r = routeFromArgs(argv); if (r) openRoute(r); else showWin(); });
app.on('open-url', (e, url) => { e.preventDefault(); const r = routeFromArgs([url]); if (app.isReady()) openRoute(r); else app.once('ready', () => setTimeout(() => openRoute(r), 2500)); });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch { /* ignore */ } });
app.on('before-quit', () => { app.isQuitting = true; });
app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  // camera for the QR / card scanner at the front desk, notifications for alerts
  // camera (front-desk scanner), location (attendance check-in), notifications, clipboard
  const PERMS = ['media', 'geolocation', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen'];
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://sas-egy.net/*', 'https://*.sas-egy.net/*'] }, (d, cb) => {
    const h = d.requestHeaders; if (d.resourceType === 'mainFrame' || /\/index\.html|\/sw\.js/.test(d.url)) { h['Cache-Control'] = 'no-cache'; h.Pragma = 'no-cache'; }
    cb({ requestHeaders: h });
  });
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(PERMS.includes(perm) && allowed(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => PERMS.includes(perm) && allowed(origin || (wc && wc.getURL()) || ''));
  // open the connections to the office and its database while the window is drawing
  if (!DEV) ['https://sas-egy.net', 'https://lkphjkzvmkvoffszgpmh.supabase.co'].forEach((url) => { try { session.defaultSession.preconnect({ url, numSockets: 2 }); } catch { /* ignore */ } });
  buildMenu();
  createWindow();
  createTray();
  // first run: start with the computer (the person can turn it off from the menu or the tray icon)
  { const p = readJson('prefs.json', {}); if (p.autostartSet !== true) { prefsSet({ autostartSet: true }); setAutostart(p.autostart !== false); } }
  // open the app and quick search from anywhere on the computer
  try { globalShortcut.register('CommandOrControl+Shift+Space', () => { showWin(); setTimeout(() => openOverlay('palette'), 250); }); } catch { /* taken by another app */ }
  // taskbar right-click shortcuts (Windows)
  if (isWin) try { app.setUserTasks([
    { program: process.execPath, arguments: '--search', iconPath: process.execPath, iconIndex: 0, title: L('بحث سريع', 'Quick search'), description: L('ابحث عن لاعب أو صفحة', 'Find a player or page') },
    { program: process.execPath, arguments: '--go=portal/payments', iconPath: process.execPath, iconIndex: 0, title: L('شبّاك التحصيل', 'Cash desk'), description: L('افتح شبّاك التحصيل', 'Open the cash desk') },
    { program: process.execPath, arguments: '--go=portal/desk', iconPath: process.execPath, iconIndex: 0, title: L('التسجيل والحضور', 'Registration & attendance'), description: L('افتح التسجيل والحضور', 'Open registration & attendance') },
    { program: process.execPath, arguments: '--go=office', iconPath: process.execPath, iconIndex: 0, title: L('المكتب', 'Office'), description: L('افتح المكتب', 'Open the office') }]); } catch { /* ignore */ }
  { const r = routeFromArgs(process.argv); if (r) setTimeout(() => openRoute(r), 2500); }
  setTimeout(loadPrinters, 4000);
  setTimeout(() => checkUpdates(false), 3000);
  setInterval(() => checkUpdates(false), 60 * 60 * 1000);
  setInterval(() => { const on = net.isOnline(); if (on !== state.online && !state.failed) { state.online = on; pushState(); } }, 4000);
});
app.on('activate', showWin);
app.on('window-all-closed', () => { if (!isMac && !prefsGet().background) quitApp(); });
