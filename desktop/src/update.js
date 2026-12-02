// Update window: shows the download progress, then offers to restart and install (Arabic / English).
(function () {
  const api = window.sasShell; const $ = (s) => document.querySelector(s);
  const TX = {
    ar: { top: 'مكتب SAS', title: 'يوجد إصدار جديد', text: 'جارٍ تنزيل الإصدار الجديد في الخلفية. يمكنك متابعة عملك.', ver: 'الإصدار ', cur: 'الحالي ', ready: 'جاهز', readyT: 'التحديث جاهز للتثبيت', readyP: 'البرنامج سيُغلق ويعود خلال ثوانٍ بالإصدار الجديد. لو اخترت «لاحقًا» يتم التحديث تلقائيًا عند إغلاق البرنامج.', errT: 'تعذّر تنزيل التحديث', errP: 'سنحاول مرة أخرى تلقائيًا. تأكد من الاتصال بالإنترنت.', install: 'إعادة التشغيل والتحديث الآن', later: 'لاحقًا', note: 'التحديث لا يحتاج تحميل البرنامج من جديد، وبياناتك وتسجيل دخولك يبقيان كما هما.' },
    en: { top: 'SAS Office', title: 'A new version is available', text: 'The new version is downloading in the background. You can keep working.', ver: 'Version ', cur: 'current ', ready: 'Ready', readyT: 'The update is ready to install', readyP: 'The app will close and reopen in a few seconds with the new version. Choose “Later” and it updates when you close the app.', errT: 'Could not download the update', errP: 'We will try again automatically. Check your internet connection.', install: 'Restart & update now', later: 'Later', note: 'No need to download the app again — your data and sign-in stay as they are.' }
  };
  $('#u-install').addEventListener('click', () => api.send('install-update'));
  $('#u-later').addEventListener('click', () => api.send('update-later'));
  api.on('update', (u) => {
    const t = TX[u.lang === 'en' ? 'en' : 'ar'];
    document.documentElement.lang = u.lang === 'en' ? 'en' : 'ar'; document.documentElement.dir = u.lang === 'en' ? 'ltr' : 'rtl';
    $('.u-top small').textContent = t.top; $('#u-install').textContent = t.install; $('#u-later').textContent = t.later; $('#u-note').textContent = t.note;
    $('#u-ver').textContent = t.ver + u.version + (u.current ? ' (' + t.cur + u.current + ')' : '');
    const pct = Math.max(0, Math.min(100, Math.round(u.percent || 0)));
    $('#u-fill').style.width = (u.ready ? 100 : pct) + '%';
    $('#u-pct').textContent = u.ready ? t.ready : pct + '%';
    document.body.classList.toggle('done', !!u.ready);
    $('#u-install').hidden = !u.ready;
    $('#u-title').textContent = u.error ? t.errT : u.ready ? t.readyT : t.title;
    $('#u-text').textContent = u.error ? t.errP : u.ready ? t.readyP : t.text;
  });
  api.send('update-ready-ui');
})();
