// SAS Office 2.0 — update window: progress, what is new, then restart & update (Arabic / English).
(function () {
  const api = window.sasShell; const $ = (s) => document.querySelector(s);
  const TX = {
    ar: { kick: 'تحديث جديد', kickReady: 'تحديث جاهز للتثبيت', title: (v) => 'مكتب SAS ' + v, text: 'جارٍ تنزيل الإصدار الجديد في الخلفية. يمكنك متابعة عملك.', readyP: 'البرنامج سيُغلق ويعود خلال ثوانٍ بالإصدار الجديد.', errT: 'تعذّر تنزيل التحديث', errP: 'سنحاول مرة أخرى تلقائيًا. تأكد من الاتصال بالإنترنت.', newH: 'الجديد في هذا الإصدار', ready: 'جاهز', install: 'إعادة التشغيل والتحديث الآن', later: 'عند الإغلاق', laterDl: 'متابعة العمل', note: 'بياناتك وتسجيل دخولك يبقيان كما هما · لا حاجة لتحميل البرنامج من جديد', fallback: ['تحسينات في السرعة والثبات', 'تحديثات في التصميم'] },
    en: { kick: 'New update', kickReady: 'Update ready to install', title: (v) => 'SAS Office ' + v, text: 'The new version is downloading in the background. You can keep working.', readyP: 'The app will close and reopen in a few seconds with the new version.', errT: 'Could not download the update', errP: 'We will try again automatically. Check your internet connection.', newH: 'What is new', ready: 'Ready', install: 'Restart & update now', later: 'When I close', laterDl: 'Keep working', note: 'Your data and sign-in stay as they are · no need to download the app again', fallback: ['Speed and stability improvements', 'Design updates'] }
  };
  $('#u-install').addEventListener('click', () => api.send('install-update'));
  $('#u-later').addEventListener('click', () => api.send('update-later'));
  api.on('update', (u) => {
    const en = u.lang === 'en'; const t = TX[en ? 'en' : 'ar'];
    document.documentElement.lang = en ? 'en' : 'ar'; document.documentElement.dir = en ? 'ltr' : 'rtl';
    $('#u-kicker').textContent = u.ready ? t.kickReady : t.kick;
    $('#u-title').textContent = u.error ? t.errT : t.title(u.version || '');
    $('#u-vv').textContent = (u.current || '') + (en ? ' → ' : ' ← ') + (u.version || '');
    $('#u-text').textContent = u.error ? t.errP : u.ready ? t.readyP : t.text;
    const pct = Math.max(0, Math.min(100, Math.round(u.percent || 0)));
    $('#u-fill').style.width = (u.ready ? 100 : pct) + '%';
    $('#u-pct').textContent = u.ready ? t.ready : pct + '%';
    document.body.classList.toggle('done', !!u.ready);
    $('#u-new-h').textContent = t.newH;
    const lines = String(u.notes || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const ul = $('#u-list'); ul.textContent = '';
    (lines.length ? lines : t.fallback).slice(0, 6).forEach((x) => { const li = document.createElement('li'); li.textContent = x; ul.appendChild(li); });
    $('#u-install').textContent = t.install; $('#u-install').hidden = !u.ready;
    $('#u-later').textContent = u.ready ? t.later : t.laterDl;
    $('#u-note').textContent = t.note;
  });
  api.send('update-ready-ui');
})();
