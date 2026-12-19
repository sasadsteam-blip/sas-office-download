// SAS Office 2.0 — quick search (Ctrl+K) and notification centre. Text is built with textContent only.
(function () {
  const api = window.sasShell; const $ = (s) => document.querySelector(s);
  const TX = {
    ar: { ph: 'ابحث عن لاعب، صفحة، أو إجراء…', players: 'لاعبون', actions: 'إجراءات', pages: 'صفحات', nav: 'للتنقل', open: 'للفتح', scope: 'يبحث فقط فيما تملك صلاحيته', none: 'لا توجد نتائج. جرّب اسمًا آخر أو رقم الكارت.', type: 'اكتب اسم لاعب أو رقم كارته، أو اسم صفحة.', active: 'مشترك', inactive: 'غير نشط', sessions: (n) => n + ' حصص متبقية', pay: (n) => 'تحصيل اشتراك لـ «' + n + '»', attend: (n) => 'تسجيل حضور «' + n + '» الآن', file: (n) => 'فتح «' + n + '» في اللاعبين', ncH: 'الإشعارات', all: 'الكل', unread: 'غير المقروء', markAll: 'تعليم الكل كمقروء', empty: 'لا توجد إشعارات.', emptyU: 'لا توجد إشعارات غير مقروءة.', foot: 'صوت التنبيه مفعّل · إشعارات البريد تُضبط من قائمة اسمك في المكتب', now: 'الآن', min: (m) => 'منذ ' + m + ' د', hr: (h) => 'منذ ' + h + ' س', day: (d) => 'منذ ' + d + ' يوم', close: 'إغلاق' },
    en: { ph: 'Search for a player, page or action…', players: 'Players', actions: 'Actions', pages: 'Pages', nav: 'to move', open: 'to open', scope: 'Searches only what you have access to', none: 'No results. Try another name or card number.', type: 'Type a player name or card number, or a page name.', active: 'Active', inactive: 'Inactive', sessions: (n) => n + ' sessions left', pay: (n) => 'Collect a payment for “' + n + '”', attend: (n) => 'Check in “' + n + '” now', file: (n) => 'Open “' + n + '” in Players', ncH: 'Notifications', all: 'All', unread: 'Unread', markAll: 'Mark all as read', empty: 'No notifications.', emptyU: 'No unread notifications.', foot: 'Alert sound on · email alerts are set from your name menu in the office', now: 'now', min: (m) => m + ' min', hr: (h) => h + ' h', day: (d) => d + ' d', close: 'Close' }
  };
  let lang = 'ar', mode = '', notes = { unread: 0, items: [] }, filter = 'all', items = [], sel = 0, seq = 0;
  const T = () => TX[lang];
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = d; return s; };
  const ICON = { pay: '<rect x="2.5" y="6" width="19" height="13" rx="2"/><path d="M2.5 10h19M6.5 15h4"/>', attend: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>', file: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/>', page: '<path d="M4 4h16v16H4z"/><path d="M4 9h16"/>', bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>' };

  function applyLang() {
    const t = T();
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    $('#pal-q').placeholder = t.ph; $('#pal-q').setAttribute('aria-label', t.ph);
    $('#f-nav').textContent = t.nav; $('#f-open').textContent = t.open; $('#f-note').textContent = t.scope;
    $('#nc-h').textContent = t.ncH; $('#nc-all').textContent = t.markAll; $('#nc-x').setAttribute('aria-label', t.close);
    document.querySelector('[data-f="all"]').textContent = t.all; document.querySelector('[data-f="unread"]').textContent = t.unread;
    $('#nc-foot').textContent = t.foot;
  }

  // ----- quick search -----
  function row(it, i) {
    const b = el('button', 'it' + (i === sel ? ' sel' : '')); b.type = 'button'; b.setAttribute('role', 'option');
    const ic = el('span', 'ico' + (it.letter ? '' : ' sq'));
    if (it.letter) ic.textContent = it.letter; else ic.appendChild(svg(ICON[it.icon] || ICON.page));
    const tx = el('span', 'tx'); tx.appendChild(el('b', '', it.title)); if (it.sub) tx.appendChild(el('small', '', it.sub));
    b.append(ic, tx);
    if (it.pill) b.appendChild(el('span', 'pill ' + it.pill[1], it.pill[0]));
    if (it.side) b.appendChild(el('span', 'side', it.side));
    b.addEventListener('mousemove', () => { if (sel !== i) { sel = i; paint(); } });
    b.addEventListener('click', () => run(it));
    return b;
  }
  function paint() {
    const list = $('#pal-list'); list.textContent = '';
    if (!items.length) { list.appendChild(el('div', 'empty', $('#pal-q').value.trim().length >= 2 ? T().none : T().type)); return; }
    let g = '';
    items.forEach((it, i) => { if (it.group !== g) { g = it.group; list.appendChild(el('span', 'grp', g)); } list.appendChild(row(it, i)); });
    const s = list.querySelector('.it.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
  }
  async function search() {
    const q = $('#pal-q').value; const my = ++seq; const t = T();
    let r = null; try { r = await api.search(q); } catch (e) { r = null; }
    if (my !== seq) return;
    r = r || { players: [], pages: [] };
    items = [];
    (r.players || []).forEach((p) => {
      items.push({ group: t.players, letter: String(p.name || '?').trim().charAt(0), title: p.name, sub: [p.group, p.barcode ? '#' + p.barcode : ''].filter(Boolean).join(' · '), pill: p.active ? [t.active, 'ok'] : [t.inactive, 'off'], act: { kind: 'player', id: p.id, how: 'open', name: p.name } });
    });
    const p0 = (r.players || [])[0];
    if (p0) {
      if (p0.barcode && r.canAttend !== false) items.push({ group: t.actions, icon: 'attend', title: t.attend(p0.name), act: { kind: 'player', id: p0.id, how: 'attend', barcode: p0.barcode, name: p0.name } });
      if (r.canPay !== false) items.push({ group: t.actions, icon: 'pay', title: t.pay(p0.name), act: { kind: 'player', id: p0.id, how: 'pay', name: p0.name } });
    }
    (r.pages || []).forEach((pg) => items.push({ group: t.pages, icon: 'page', title: pg.title, side: pg.group, act: { kind: 'page', href: pg.href } }));
    sel = 0; paint();
  }
  let timer = null;
  $('#pal-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 160); });
  function run(it) { if (it && it.act) api.send('ov-run', it.act); }

  // ----- notification centre -----
  const ago = (iso) => { const t = T(); const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)); if (!iso || isNaN(m)) return ''; if (m < 1) return t.now; if (m < 60) return t.min(m); if (m < 1440) return t.hr(Math.floor(m / 60)); return t.day(Math.floor(m / 1440)); };
  function paintNotes() {
    const t = T(); const list = $('#nc-list'); list.textContent = '';
    document.querySelectorAll('.nc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
    document.querySelector('[data-f="unread"]').textContent = t.unread + (notes.unread ? ' ' + notes.unread : '');
    $('#nc-all').disabled = !notes.unread;
    const rows = (notes.items || []).filter((n) => filter === 'all' || !n.read);
    if (!rows.length) { list.appendChild(el('div', 'empty', filter === 'all' ? t.empty : t.emptyU)); return; }
    rows.forEach((n) => {
      const b = el('button', 'n' + (n.read ? '' : ' new')); b.type = 'button';
      const bub = el('span', 'bub'); bub.appendChild(svg(ICON.bell));
      const tx = el('span', 'tx'); tx.appendChild(el('b', '', n.title)); if (n.body) tx.appendChild(el('p', '', n.body));
      b.append(bub, tx, el('time', '', ago(n.at)));
      if (!n.read) b.appendChild(el('span', 'dot'));
      b.addEventListener('click', () => api.send('ov-run', { kind: 'note', id: n.id }));
      list.appendChild(b);
    });
  }
  document.querySelectorAll('.nc-tabs button').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; paintNotes(); }));
  $('#nc-all').addEventListener('click', () => api.send('ov-read', 'all'));
  $('#nc-x').addEventListener('click', () => api.send('ov-close'));
  $('#scrim').addEventListener('click', () => api.send('ov-close'));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); api.send('ov-close'); return; }
    if (mode !== 'palette') return;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { sel = (sel + 1) % items.length; paint(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { sel = (sel - 1 + items.length) % items.length; paint(); } }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[sel]); }
  });

  api.on('overlay', (o) => {
    const nl = o.lang === 'en' ? 'en' : 'ar'; if (nl !== lang) { lang = nl; applyLang(); }
    if (o.notes) notes = o.notes;
    const opening = o.mode !== mode; mode = o.mode;
    document.body.className = 'ov ' + mode;
    $('#palette').hidden = mode !== 'palette'; $('#notes').hidden = mode !== 'notes';
    if (mode === 'palette' && opening) { $('#pal-q').value = ''; items = []; search(); setTimeout(() => $('#pal-q').focus(), 0); }
    if (mode === 'notes') { if (opening) filter = notes.unread ? 'unread' : 'all'; paintNotes(); }
  });
  applyLang();
})();
