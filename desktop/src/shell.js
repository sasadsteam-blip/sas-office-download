// SAS Office 2.0 — title bar, status bar, splash and offline screen. Follows the office language (Arabic / English).
(function () {
  const api = window.sasShell;
  const $ = (s) => document.querySelector(s);
  document.body.classList.add(api.platform === 'darwin' ? 'mac' : api.platform === 'win32' ? 'win' : 'linux');
  const mod = api.platform === 'darwin' ? '⌘' : 'Ctrl';

  const TX = {
    ar: { brand: 'مكتب SAS', search: 'ابحث عن لاعب، صفحة، أو إجراء…', online: 'متصل', fresh: 'متصل · محدَّث الآن', offline: 'غير متصل', reload: 'تحديث الصفحة', bell: (n) => (n ? 'الإشعارات (' + n + ' جديدة)' : 'الإشعارات'), menu: 'الحساب والقائمة', upd: (v) => 'تحديث ' + v + ' جاهز', sub: 'أكاديمية سلام الرياضية — المكتب وبوابة الموظفين', prep: 'جارٍ تجهيز مكتبك…', conn: 'تم الاتصال · جارٍ فتح المكتب', slow: 'الاتصال بطيء قليلًا… لحظات', last: (n, b) => 'آخر جلسة: ' + n + (b ? ' · ' + b : ''), offH: 'لا يوجد اتصال بالإنترنت', offP: 'تأكد من الشبكة أو الواي فاي. البرنامج سيعود تلقائيًا فور رجوع الاتصال.', retry: 'إعادة المحاولة', auto: (n) => 'محاولة تلقائية خلال ' + n + ' ثوانٍ', trying: 'جارٍ المحاولة…', sNet: 'متصل بالخادم', sOff: 'غير متصل — يعيد المحاولة', sync: (t) => 'آخر مزامنة: ' + t, now: 'الآن', min: (m) => 'منذ ' + m + ' د', branch: (b) => 'الفرع: ' + b, hint: mod + '+K للبحث' },
    en: { brand: 'SAS Office', search: 'Search for a player, page or action…', online: 'Online', fresh: 'Online · up to date', offline: 'Offline', reload: 'Reload', bell: (n) => (n ? 'Notifications (' + n + ' new)' : 'Notifications'), menu: 'Account & menu', upd: (v) => 'Update ' + v + ' ready', sub: 'Salam Academy Sports — office & staff portal', prep: 'Getting your office ready…', conn: 'Connected · opening the office', slow: 'The connection is a little slow…', last: (n, b) => 'Last session: ' + n + (b ? ' · ' + b : ''), offH: 'No internet connection', offP: 'Check your network or Wi-Fi. The app reconnects by itself as soon as you are back online.', retry: 'Try again', auto: (n) => 'Retrying in ' + n + ' s', trying: 'Trying…', sNet: 'Connected to the server', sOff: 'Offline — retrying', sync: (t) => 'Last sync: ' + t, now: 'just now', min: (m) => m + ' min ago', branch: (b) => 'Branch: ' + b, hint: mod + '+K to search' }
  };
  let lang = 'ar', last = {};
  const T = () => TX[lang];
  function applyLang() {
    const t = T();
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    $('#brand').textContent = t.brand; document.title = t.brand;
    $('#search-l').textContent = t.search; $('#search kbd').textContent = mod + ' K';
    $('#reload').title = t.reload; $('#reload').setAttribute('aria-label', t.reload);
    $('#menu').setAttribute('aria-label', t.menu); $('#menu').title = t.menu;
    $('#splash h1').textContent = t.brand; $('#splash p').textContent = t.sub;
    $('#offline h1').textContent = t.offH; $('#offline p').textContent = t.offP; $('#retry').textContent = t.retry;
    $('#s-hint').textContent = t.hint;
  }

  $('#search').addEventListener('click', () => api.send('palette'));
  $('#bell').addEventListener('click', () => api.send('bell'));
  $('#reload').addEventListener('click', () => api.send('reload'));
  $('#menu').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(); api.send('menu', { x: Math.round(lang === 'en' ? r.right - 240 : r.left), y: Math.round(r.bottom + 4) }); });
  $('#upd').addEventListener('click', () => api.send('install-update'));
  $('#retry').addEventListener('click', () => api.send('retry'));
  addEventListener('online', () => api.send('retry'));

  // last person on this computer, for the splash line
  let who = null; try { who = JSON.parse(localStorage.getItem('sas-shell-who') || 'null'); } catch (e) { /* ignore */ }

  let retryTimer = null;
  const ago = (ms) => { if (!ms) return ''; const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? T().now : T().min(m); };
  function render(s) {
    if (s.lang && s.lang !== lang) { lang = s.lang === 'en' ? 'en' : 'ar'; applyLang(); }
    const t = T();
    document.body.classList.toggle('ready', !!s.ready && !s.failed);
    document.body.classList.toggle('signed', !!s.user);
    document.body.classList.toggle('fullscreen', !!s.fullscreen);
    // title bar
    const off = !s.online;
    $('#net').classList.toggle('off', off);
    $('#net em').textContent = off ? t.offline : (s.synced && Date.now() - s.synced < 90000 ? t.fresh : t.online);
    $('#reload').classList.toggle('spin', !!s.loading && !!s.ready);
    $('#progress').classList.toggle('on', !!s.loading && !!s.ready);
    const n = Number(s.unread) || 0;
    $('#count').hidden = !n; $('#count').textContent = n > 99 ? '99+' : String(n);
    $('#bell').setAttribute('aria-label', t.bell(n)); $('#bell').title = t.bell(n);
    if (n > (Number(last.unread) || 0) && last.ready) { $('#bell').classList.remove('ring'); void $('#bell').offsetWidth; $('#bell').classList.add('ring'); }
    $('#bell').classList.toggle('on', s.overlay === 'notes');
    $('#search').classList.toggle('on', s.overlay === 'palette');
    const u = s.user;
    $('#av').textContent = u ? (u.initial || '?') : 'S';
    $('#nm').textContent = u ? u.name : '';
    if (u) { who = { name: u.name, branch: u.branch }; try { localStorage.setItem('sas-shell-who', JSON.stringify(who)); } catch (e) { /* ignore */ } }
    $('#upd').hidden = !s.updateReady; if (s.updateReady) $('#upd span').textContent = t.upd(s.updateReady);
    // status bar
    $('#status').classList.toggle('off', off);
    $('#s-net').textContent = off ? t.sOff : t.sNet;
    $('#s-sync').textContent = s.synced ? t.sync(ago(s.synced)) : '';
    $('#s-branch').textContent = u && u.branch ? t.branch(u.branch) : '';
    $('#s-ver').textContent = 'v' + s.version;
    // splash / offline
    $('#vpill').textContent = String(s.version || '').split('.').slice(0, 2).join('.');
    $('#ver').textContent = 'v' + s.version;
    $('#splash').hidden = !!s.failed; $('#offline').hidden = !s.failed;
    const note = $('#splash-note');
    note.classList.toggle('ok', false);
    note.querySelector('em').textContent = s.slow ? t.slow : t.prep;
    $('#splash-who').textContent = who && who.name ? t.last(who.name, who.branch) : '';
    if (!!s.failed !== !!last.failed) {
      clearInterval(retryTimer);
      if (s.failed) {
        let k = 10; $('#retry-note').textContent = t.auto(k);
        retryTimer = setInterval(() => { k -= 1; if (k <= 0) { clearInterval(retryTimer); $('#retry-note').textContent = T().trying; api.send('retry'); } else $('#retry-note').textContent = T().auto(k); }, 1000);
      }
    }
    last = s;
  }
  api.on('state', render);
  setInterval(() => { if (last.synced) render(last); }, 30000);
  applyLang();
  api.send('shell-ready');
})();
