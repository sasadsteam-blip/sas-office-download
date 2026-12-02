// Title bar, splash and offline screen of the desktop app. Talks to the main process through window.sasShell.
(function () {
  const api = window.sasShell;
  const $ = (s) => document.querySelector(s);
  document.body.classList.add(api.platform === 'darwin' ? 'mac' : api.platform === 'win32' ? 'win' : 'linux');

  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => api.send('go', b.dataset.go)));
  $('#back').addEventListener('click', () => api.send('back'));
  $('#fwd').addEventListener('click', () => api.send('forward'));
  $('#reload').addEventListener('click', () => api.send('reload'));
  $('#menu').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(); api.send('menu', { x: Math.round(r.left), y: Math.round(r.bottom + 6) }); });
  $('#upd').addEventListener('click', () => api.send('install-update'));
  $('#retry').addEventListener('click', () => api.send('retry'));
  addEventListener('online', () => api.send('retry'));

  let retryTimer = null;
  api.on('state', (s) => {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.key === s.section));
    $('#back').disabled = !s.canBack; $('#fwd').disabled = !s.canForward;
    $('#reload').classList.toggle('spin', !!s.loading);
    $('#progress').classList.toggle('on', !!s.loading && s.ready);
    const off = !s.online; $('#net').classList.toggle('off', off); $('#net em').textContent = off ? 'غير متصل' : 'متصل';
    $('#upd').hidden = !s.updateReady;
    if (s.updateReady) $('#upd span').textContent = 'تحديث ' + s.updateReady + ' جاهز';
    document.body.classList.toggle('ready', !!s.ready && !s.failed);
    document.body.classList.toggle('fullscreen', !!s.fullscreen);
    $('#splash').hidden = !!s.failed;
    $('#offline').hidden = !s.failed;
    $('#ver').textContent = 'الإصدار ' + s.version;
    clearInterval(retryTimer);
    if (s.failed) {
      let n = 10; $('#retry-note').textContent = 'محاولة تلقائية خلال ' + n + ' ثوانٍ';
      retryTimer = setInterval(() => { n -= 1; if (n <= 0) { clearInterval(retryTimer); $('#retry-note').textContent = 'جارٍ المحاولة…'; api.send('retry'); } else $('#retry-note').textContent = 'محاولة تلقائية خلال ' + n + ' ثوانٍ'; }, 1000);
    }
    if (s.slow) $('#splash-note').textContent = 'الاتصال بطيء قليلًا… لحظات';
  });
  api.send('shell-ready');
})();
