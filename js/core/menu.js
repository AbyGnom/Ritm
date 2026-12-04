/* menu.js — мобильное меню-бургер: все разделы сайта, которые не влезают в нижнюю панель.
   Кнопка добавляется в шапку мобильной раскладки (рядом с колокольчиком), панель живёт в <body>,
   поэтому не пропадает при переходах pjax. Ссылки идут через общий обработчик (transitions.js). */
(function (g) {
  var Ritm = g.Ritm = g.Ritm || {};
  var A = g.anime || null;
  var ITEMS = [
    { h: 'main', t: 'разделы' },
    { p: 'day', href: 'day.html', t: 'мой день', i: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z' },
    { p: 'schedule', href: 'schedule.html', t: 'расписание', i: 'M4 6h16M4 12h16M4 18h10' },
    { p: 'habits', href: 'habits.html', t: 'привычки', i: 'M5 13l4 4L19 7' },
    { p: 'goals', href: 'goals.html', t: 'цели', i: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.5a.5.5 0 1 0 0 1' },
    { p: 'stats', href: 'stats.html', t: 'статистика', i: 'M6 20V12M12 20V5M18 20v-5' },
    { p: 'compat', href: 'compat.html', t: 'совместимость', soon: 1, i: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' },
    { h: 'more', t: 'ещё' },
    { p: 'tips', href: 'tips.html', t: 'подсказки', i: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z' },
    { p: 'notifications', href: 'notifications.html', t: 'уведомления', badge: '3', i: 'M6 17h12l-1.5-2V11a4.5 4.5 0 0 0-9 0v4L6 17zM10 20h4' },
    { p: 'profile', href: 'profile.html', t: 'профиль и друзья', i: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
    { p: 'settings', href: 'settings.html', t: 'настройки', i: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6' }
  ];
  var panel, overlay, btn, lastFocus, open = false;

  function page() { return (document.body.getAttribute('data-page') || ''); }
  function isActive(it) { var d = page(); return d === it.p || (it.p === 'settings' && d.indexOf('settings') === 0) || (it.p === 'profile' && /^(friend-profile|add-friend|invite|propose-meeting)$/.test(d) && false); }
  function svg(path) { return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>'; }

  function build() {
    if (panel) return;
    overlay = document.createElement('div'); overlay.className = 'mmenu-overlay'; overlay.hidden = true;
    panel = document.createElement('aside'); panel.className = 'mmenu'; panel.id = 'mmenu';
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', 'Меню'); panel.hidden = true;
    document.body.appendChild(overlay); document.body.appendChild(panel);
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (open && e.key === 'Escape') close(); });
    panel.addEventListener('click', function (e) { if (e.target.closest('a[href], [data-mclose]')) close(true); });
    g.matchMedia('(min-width: 821px)').addEventListener && g.matchMedia('(min-width: 821px)').addEventListener('change', function (e) { if (e.matches && open) close(true); });
  }
  function render() {
    var act = '';
    panel.innerHTML =
      '<div class="mmenu__top"><span class="mmenu__title">меню</span><button class="mmenu__x" type="button" data-mclose aria-label="Закрыть меню">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<nav class="mmenu__nav">' + ITEMS.map(function (it) {
        if (it.h) return '<div class="mmenu__h">' + it.t + '</div>';
        return '<a class="mmenu__a' + (isActive(it) ? ' is-on' : '') + '" href="' + it.href + '"' + (isActive(it) ? ' aria-current="page"' : '') + '>' +
          svg(it.i) + '<span>' + it.t + '</span>' +
          (it.soon ? '<em class="mmenu__soon">скоро</em>' : '') + (it.badge ? '<em class="mmenu__badge">' + it.badge + '</em>' : '') + '</a>';
      }).join('') + '</nav>' +
      '<div class="mmenu__foot"><a class="mmenu__out" href="index.html">выйти</a></div>';
  }

  function openMenu() {
    if (open) return; build(); render();
    open = true; lastFocus = document.activeElement;
    overlay.hidden = false; panel.hidden = false; document.documentElement.classList.add('mmenu-lock');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    var items = panel.querySelectorAll('.mmenu__a, .mmenu__h, .mmenu__foot');
    if (A) {
      A({ targets: overlay, opacity: [0, 1], duration: 260, easing: 'easeOutQuad' });
      A({ targets: panel, translateX: ['104%', '0%'], duration: 560, easing: 'easeOutExpo' });
      A({ targets: items, opacity: [0, 1], translateX: [24, 0], delay: A.stagger(30, { start: 140 }), duration: 520, easing: 'easeOutExpo' });
    } else {
      overlay.style.opacity = 1; panel.style.transform = 'none';
      panel.animate([{ transform: 'translateX(104%)' }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    setTimeout(function () { var x = panel.querySelector('.mmenu__x'); x && x.focus(); }, 50);
  }
  function close(instant) {
    if (!open) return; open = false;
    if (btn) { btn.setAttribute('aria-expanded', 'false'); }
    var done = function () { overlay.hidden = true; panel.hidden = true; overlay.style.opacity = ''; panel.style.transform = ''; document.documentElement.classList.remove('mmenu-lock'); if (lastFocus && !instant && lastFocus.focus) try { lastFocus.focus(); } catch (e) {} };
    if (instant === true) { if (A) { A.remove([overlay, panel]); } done(); return; }
    if (A) {
      A({ targets: overlay, opacity: 0, duration: 220, easing: 'easeInQuad' });
      A({ targets: panel, translateX: '104%', duration: 300, easing: 'easeInCubic', complete: done });
    } else done();
  }

  /* кнопка в шапке мобильной раскладки. Страницы-разделы (день, расписание, привычки, цели, статистика…):
     где есть колокольчик — бургер справа от аватарки, где шапка «назад — заголовок — действие» —
     бургер заменяет кнопку «назад» (раздел верхнего уровня, «мой день» есть в меню). */
  var SECTIONS = /^(day|schedule|habits|goals|stats|compat|tips|notifications|profile|empty-day|empty-habits|empty-schedule)$/;
  function mount() {
    build();
    var hdr = document.querySelector('.view--mobile header');
    if (!hdr || !SECTIONS.test(page())) { btn = null; return; }
    if (hdr.querySelector('.mburger')) { btn = hdr.querySelector('.mburger'); return; }
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'mburger'; btn.setAttribute('aria-label', 'Меню'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'mmenu');
    btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1B1B3A" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>';
    btn.addEventListener('click', openMenu);
    var bell = hdr.querySelector('a.bell');
    if (bell) { bell.parentNode.appendChild(btn); return; }
    var back = hdr.querySelector('a[href="day.html"][aria-label]');
    if (back) back.parentNode.replaceChild(btn, back); else hdr.insertBefore(btn, hdr.firstChild);
  }
  Ritm.menu = { mount: mount, open: openMenu, close: close };
})(window);
