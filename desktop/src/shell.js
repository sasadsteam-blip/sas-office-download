// Title bar, splash and offline screen of the desktop app. Follows the office language (Arabic / English).
(function () {
  const api = window.sasShell;
  const $ = (s) => document.querySelector(s);
  document.body.classList.add(api.platform === 'darwin' ? 'mac' : api.platform === 'win32' ? 'win' : 'linux');

  const TX = {
    ar: { brand: 'مكتب SAS', office: 'المكتب', portal: 'البوابة', back: 'رجوع', fwd: 'تقدّم', reload: 'تحديث الصفحة', menu: 'القائمة', online: 'متصل بالإنترنت', offline: 'غير متصل', upd: (v) => 'تحديث ' + v + ' جاهز', updTip: 'تم تنزيل إصدار جديد — اضغط للتحديث', sub: 'أكاديمية سلام الرياضية — المكتب وبوابة الموظفين', prep: 'جارٍ تجهيز مكتبك…', slow: 'الاتصال بطيء قليلًا… لحظات', offH: 'لا يوجد اتصال بالإنترنت', offP: 'تأكد من الشبكة أو الواي فاي. البرنامج سيعود تلقائيًا فور رجوع الاتصال.', retry: 'إعادة المحاولة', auto: (n) => 'محاولة تلقائية خلال ' + n + ' ثوانٍ', trying: 'جارٍ المحاولة…', ver: 'الإصدار ' },
    en: { brand: 'SAS Office', office: 'Office', portal: 'Portal', back: 'Back', fwd: 'Forward', reload: 'Reload', menu: 'Menu', online: 'Online', offline: 'Offline', upd: (v) => 'Update ' + v + ' ready', updTip: 'A new version is downloaded — click to update', sub: 'Salam Academy Sports — office & staff portal', prep: 'Getting your office ready…', slow: 'The connection is a little slow…', offH: 'No internet connection', offP: 'Check your network or Wi-Fi. The app reconnects by itself as soon as you are back online.', retry: 'Try again', auto: (n) => 'Retrying in ' + n + ' s', trying: 'Trying…', ver: 'Version ' }
  };
  let lang = 'ar', last = null;
  const T = () => TX[lang];
  function applyLang() {
    const t = T();
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl'; document.body.dir = document.documentElement.dir;
    $('.brand b').textContent = t.brand; document.title = t.brand;
    document.querySelector('[data-key="office"]').textContent = t.office;
    document.querySelector('[data-key="portal"]').textContent = t.portal;
    [['#back', t.back], ['#fwd', t.fwd], ['#reload', t.reload], ['#menu', t.menu]].forEach(([s, l]) => { $(s).title = l; $(s).setAttribute('aria-label', l); });
    $('#upd').title = t.updTip;
    $('#splash p').textContent = t.sub; $('#splash h1').textContent = t.brand;
    $('#offline h1').textContent = t.offH; $('#offline p').textContent = t.offP; $('#retry').textContent = t.retry;
  }

  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => api.send('go', b.dataset.go)));
  $('#back').addEventListener('click', () => api.send('back'));
  $('#fwd').addEventListener('click', () => api.send('forward'));
  $('#reload').addEventListener('click', () => api.send('reload'));
  $('#menu').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(); api.send('menu', { x: Math.round(lang === 'en' ? r.right - 220 : r.left), y: Math.round(r.bottom + 4) }); });
  $('#upd').addEventListener('click', () => api.send('install-update'));
  $('#retry').addEventListener('click', () => api.send('retry'));
  addEventListener('online', () => api.send('retry'));

  let retryTimer = null;
  api.on('state', (s) => {
    if (s.lang && s.lang !== lang) { lang = s.lang === 'en' ? 'en' : 'ar'; applyLang(); }
    const t = T();
    const sec = s.section === 'payments' || s.section === 'desk' ? 'portal' : s.section;
    document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.key === sec));
    $('#back').disabled = !s.canBack; $('#fwd').disabled = !s.canForward;
    $('#reload').classList.toggle('spin', !!s.loading);
    $('#progress').classList.toggle('on', !!s.loading && s.ready);
    $('#net').classList.toggle('off', !s.online); $('#net').title = s.online ? t.online : t.offline;
    $('#title').textContent = s.ready && !s.failed ? (s.title || t.brand) : '';
    $('#upd').hidden = !s.updateReady; if (s.updateReady) $('#upd span').textContent = t.upd(s.updateReady);
    document.body.classList.toggle('ready', !!s.ready && !s.failed);
    document.body.classList.toggle('fullscreen', !!s.fullscreen);
    $('#splash').hidden = !!s.failed; $('#offline').hidden = !s.failed;
    $('#ver').textContent = t.ver + s.version;
    $('#splash-note').textContent = s.slow ? t.slow : t.prep;
    if (s.failed !== (last && last.failed)) {
      clearInterval(retryTimer);
      if (s.failed) {
        let n = 10; $('#retry-note').textContent = t.auto(n);
        retryTimer = setInterval(() => { n -= 1; if (n <= 0) { clearInterval(retryTimer); $('#retry-note').textContent = T().trying; api.send('retry'); } else $('#retry-note').textContent = T().auto(n); }, 1000);
      }
    }
    last = s;
  });
  applyLang();
  api.send('shell-ready');
})();
