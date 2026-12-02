// Update window: shows the download progress, then offers to restart and install.
(function () {
  const api = window.sasShell; const $ = (s) => document.querySelector(s);
  $('#u-install').addEventListener('click', () => api.send('install-update'));
  $('#u-later').addEventListener('click', () => api.send('update-later'));
  api.on('update', (u) => {
    $('#u-ver').textContent = 'الإصدار ' + u.version + (u.current ? ' (الحالي ' + u.current + ')' : '');
    const pct = Math.max(0, Math.min(100, Math.round(u.percent || 0)));
    $('#u-fill').style.width = (u.ready ? 100 : pct) + '%';
    $('#u-pct').textContent = u.ready ? 'جاهز' : pct + '%';
    document.body.classList.toggle('done', !!u.ready);
    $('#u-install').hidden = !u.ready;
    if (u.ready) { $('#u-title').textContent = 'التحديث جاهز للتثبيت'; $('#u-text').textContent = 'البرنامج سيُغلق ويعود خلال ثوانٍ بالإصدار الجديد. لو اخترت «لاحقًا» يتم التحديث تلقائيًا عند إغلاق البرنامج.'; }
    if (u.error) { $('#u-title').textContent = 'تعذّر تنزيل التحديث'; $('#u-text').textContent = 'سنحاول مرة أخرى تلقائيًا. تأكد من الاتصال بالإنترنت.'; }
  });
  api.send('update-ready-ui');
})();
