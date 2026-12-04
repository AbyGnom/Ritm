/* ============================================================
   fx.js — анимационный движок сайта. Только anime.js v3.
   Принципы плавности:
   • анимируем только transform и opacity (GPU, без перерасчёта вёрстки);
   • появление — «вылет» с долгим замедлением (easeOutExpo), прозрачность быстрее сдвига;
   • всё, что появляется при прокрутке, запускается одной «пачкой» со ступенчатой задержкой;
   • после анимации inline-стили снимаются, чтобы не ломать CSS-hover;
   • нет anime.js или включено «уменьшить движение» — контент просто показывается.
   ============================================================ */
(function (g) {
  var Ritm = g.Ritm = g.Ritm || {};
  var A = g.anime || null;
  var RM = !!(g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var ON = !!A && !RM;                       // anime.js доступен и движение не отключено
  var CAN = !!A || !!(g.document && g.document.documentElement.animate);   // хоть какие-то анимации возможны
  /* RM («уменьшить движение» в системе) не выключает анимации, а делает их мягче: только плавные появления и
     подсветки, без сдвигов, масштаба, конфетти, набора чисел и анимированной прокрутки. */
  if (g.console) console.info('[ритм] анимации: anime.js ' + (A ? 'загружен' : 'НЕ загружен') + ', «уменьшить движение» в системе: ' + (RM ? 'ВКЛЮЧЕНО (анимации упрощены)' : 'выключено'));
  if (!A && g.console) console.warn('[ритм] anime.js не загрузился (нет интернета или CDN заблокирован) — включён упрощённый режим анимаций.');
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }
  function view() { return $$('.view').filter(visible)[0] || null; }

  /* ---------- служебное ---------- */
  /* На время анимации CSS-transition у элемента выключаем: иначе браузер «сглаживает» каждый кадр
     anime.js собственным переходом (у кнопок и карточек он есть для ховера) — отсюда лаги и рывки. */
  function hide(els) {
    els.forEach(function (e) { e.style.transition = 'none'; e.style.opacity = 0; e.style.willChange = 'transform, opacity'; });
  }
  function clear(els) {
    els.forEach(function (e) { e.style.opacity = ''; e.style.transform = ''; e.style.willChange = ''; e.style.transition = ''; });
  }
  function byPosition(a, b) {
    var ra = a.boundingClientRect, rb = b.boundingClientRect;
    return (ra.top - rb.top) || (ra.left - rb.left);
  }
  /* Вызывает cb(пачка элементов), когда они появляются в окне. Одновременно вошедшие — одной пачкой. */
  function onView(els, cb, margin) {
    if (!els.length) return;
    if (!('IntersectionObserver' in g)) { cb(els); return; }
    var io = new IntersectionObserver(function (entries) {
      var hits = entries.filter(function (x) { return x.isIntersecting; }).sort(byPosition)
        .map(function (x) { return x.target; });
      hits.forEach(function (t) { io.unobserve(t); });
      if (hits.length) cb(hits);
    }, { rootMargin: margin || '0px 0px -6% 0px', threshold: 0 });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- из чего состоит страница ----------
   Всё, что идёт после шапки, режем на «плитки»: обёртки-раскладки (.layout, aside, обёртки с карточками)
   раскрываем до карточек, остальное — одна плитка. Шапка в список не попадает: она остаётся на месте. */
  function split(el, depth) {
    var kids = Array.prototype.slice.call(el.children).filter(function (k) {
      return k.tagName !== 'SCRIPT' && k.tagName !== 'STYLE' && visible(k);
    });
    if (depth < 3 && kids.length === 1) return split(kids[0], depth + 1);
    var container = depth < 3 && kids.length > 1 && (
      el.classList.contains('layout') || el.tagName === 'ASIDE' || el.tagName === 'MAIN' ||
      kids.some(function (k) { return k.matches('section, aside, .card, .fx-card'); }));
    if (!container) return [el];
    return kids.reduce(function (acc, k) { return acc.concat(split(k, depth + 1)); }, []);
  }
  function pageBlocks(v) {
    if (!v) return [];
    var hdr = v.querySelector('header');
    if (!hdr) return split(v, 0);
    var out = [];
    for (var n = hdr.nextElementSibling; n; n = n.nextElementSibling) {
      if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || !visible(n)) continue;
      out = out.concat(split(n, 0));
    }
    return out;
  }

  /* ---------- появление блоков ---------- */
  function reveal(els, o) {
    o = o || {};
    els = els.filter(Boolean);
    if (!els.length) return null;
    if (!CAN) { clear(els); return null; }
    hide(els);
    if (!A) {                                   // без anime.js: то же появление на встроенном Web Animations API
      els.forEach(function (e, i) {
        var a = e.animate([{ opacity: 0, transform: 'translateY(' + (RM ? 0 : (o.y == null ? 28 : o.y)) + 'px)' }, { opacity: 1, transform: 'none' }],
          { duration: o.dur || 900, delay: (o.delay || 0) + i * (o.step == null ? 80 : o.step), easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' });
        a.onfinish = a.oncancel = function () { clear([e]); };
      });
      return null;
    }
    var p = {
      targets: els,
      opacity: { value: [0, 1], duration: 560, easing: 'easeOutQuad' },
      translateY: { value: [RM ? 0 : (o.y == null ? 28 : o.y), 0], duration: o.dur || 1000, easing: 'easeOutExpo' },
      delay: A.stagger(o.step == null ? 80 : o.step, { start: o.delay || 0 }),
      complete: function () { clear(els); }
    };
    if (o.scale && !RM) p.scale = { value: [o.scale, 1], duration: o.dur || 1000, easing: 'easeOutExpo' };
    return A(p);
  }

  function revealOnScroll(els, o) {
    els = els.filter(Boolean);
    if (!els.length) return;
    if (!CAN) { clear(els); return; }
    hide(els);
    onView(els, function (batch) { reveal(batch, o); });
  }

  /* ---------- числа: «7 ч 10 мин» — каждое число набирается с нуля ---------- */
  function countUp(el, delay) {
    var text = el.textContent, re = /\d+(?:[.,]\d+)?/g, nums = text.match(re);
    if (!nums || !ON) return;
    var parts = text.split(re);
    var targets = nums.map(function (n) { return parseFloat(n.replace(',', '.')); });
    var decs = nums.map(function (n) { var m = n.match(/[.,](\d+)/); return m ? m[1].length : 0; });
    var state = { k: 0 };
    function paint() {
      var out = parts[0];
      targets.forEach(function (t, i) { out += (t * state.k).toFixed(decs[i]).replace('.', ',') + parts[i + 1]; });
      el.textContent = out;
    }
    paint();
    A({ targets: state, k: 1, duration: 1700, delay: delay || 0, easing: 'easeOutExpo',
        update: paint, complete: function () { el.textContent = text; } });
  }

  /* ---------- полоски и окна «занят/свободен» растут слева, без «пружины» ---------- */
  function grow(els, o) {
    o = o || {};
    els = els.filter(Boolean);
    if (!els.length || !ON) return;
    els.forEach(function (e) { e.style.transform = 'scaleX(0)'; });
    onView(els, function (batch) {
      A({
        targets: batch, scaleX: [0, 1], duration: 1300, easing: 'easeOutExpo',
        delay: A.stagger(70, { start: o.delay || 60 }),
        complete: function () { batch.forEach(function (e) { e.style.transform = ''; }); }
      });
    }, '0px 0px -4% 0px');
  }

  /* ---------- плавная прокрутка к якорю (вместо CSS scroll-behavior) ---------- */
  function scrollOffset() {
    var v = view(), h = v && v.querySelector('header, .topbar');
    if (h && /sticky|fixed/.test(g.getComputedStyle(h).position)) return h.offsetHeight + 12;
    return 12;
  }
  function scrollTo(target) {
    var s = document.scrollingElement || document.documentElement;
    var max = Math.max(0, s.scrollHeight - g.innerHeight);
    var y = typeof target === 'number' ? target : target.getBoundingClientRect().top + g.pageYOffset - scrollOffset();
    y = Math.max(0, Math.min(y, max));
    if (!ON) { g.scrollTo(0, y); return; }
    A.remove(s);
    var evs = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    function stop() { A.remove(s); evs.forEach(function (n) { g.removeEventListener(n, stop); }); }
    evs.forEach(function (n) { g.addEventListener(n, stop, { passive: true }); });
    A({ targets: s, scrollTop: y, easing: 'easeInOutCubic',
        duration: Math.min(1100, 450 + Math.abs(y - s.scrollTop) * 0.35),
        complete: stop });
  }

  /* ---------- уход со страницы ----------
     Шапка остаётся на месте, уходит только содержимое. hold — сколько мс держать страницу
     (пока едет пилюля меню), чтобы переход случился уже после её остановки. */
  function leave(cb, hold) {
    var done = false, exited = false, held = !hold;
    function go() { if (!done) { done = true; cb(); } }
    function tryGo() { if (exited && held) go(); }
    var v = view();
    if (!v) { go(); return; }
    if (!A) { document.body.classList.add('is-leaving'); setTimeout(go, Math.max(200, hold || 0)); return; }
    setTimeout(go, 1500);                                  // страховка
    if (hold) setTimeout(function () { held = true; tryGo(); }, hold);
    var blocks = pageBlocks(v), targets = blocks.length ? blocks : [v];
    targets.forEach(function (e) { e.style.transition = 'none'; e.style.willChange = 'transform, opacity'; });
    A({ targets: targets, opacity: [1, 0], translateY: [0, RM ? 0 : -10], duration: 260, easing: 'easeInCubic',
        complete: function () { exited = true; tryGo(); } });
  }
  /* возврат из bfcache (кнопка «назад»): страница осталась в состоянии «ушли» */
  function restore() {
    var v = view();
    document.body.classList.remove('is-leaving');
    if (!v) return;
    var blocks = pageBlocks(v), targets = blocks.length ? blocks : [v];
    if (A) A.remove(targets);
    clear(targets);
    reveal(targets, { y: 12, step: 50, dur: 800 });
    if (Ritm.nav) Ritm.nav.init();
  }

  /* ---------- конфетти ---------- */
  function burst(x, y) {
    if (!ON) return;
    var cols = ['#FFC93C', '#2F4BFF', '#FF9EB5', '#3FBF8A', '#1B1B3A'], parts = [];
    for (var i = 0; i < 22; i++) {
      var d = document.createElement('div');
      d.className = 'fx-burst';
      d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.background = cols[i % cols.length];
      document.body.appendChild(d); parts.push(d);
    }
    A({
      targets: parts,
      translateX: function () { return A.random(-130, 130); },
      translateY: [
        { value: function () { return A.random(-170, -50); }, duration: 380, easing: 'easeOutCubic' },
        { value: function () { return A.random(50, 170); }, duration: 700, easing: 'easeInQuad' }
      ],
      rotate: function () { return A.random(-540, 540); },
      scale: { value: [1, 0.3], duration: 1080, easing: 'easeInQuad' },
      opacity: [{ value: 1, duration: 650 }, { value: 0, duration: 430, easing: 'linear' }],
      easing: 'easeOutQuad',
      complete: function () { parts.forEach(function (p) { p.remove(); }); }
    });
  }

  /* ---------- уведомление ---------- */
  function toast(text) {
    var e = document.createElement('div');
    e.className = 'fx-toast'; e.textContent = text; e.setAttribute('role', 'status');
    document.body.appendChild(e);
    function remove() { if (e.parentNode) e.parentNode.removeChild(e); }
    if (!ON) { setTimeout(remove, 2200); return; }
    A({ targets: e, translateX: ['-50%', '-50%'],
        translateY: { value: [28, 0], duration: 900, easing: 'spring(1, 80, 13, 0)' },
        opacity: { value: [0, 1], duration: 300, easing: 'linear' } });
    setTimeout(function () {
      A({ targets: e, translateX: ['-50%', '-50%'], translateY: 14, opacity: 0, duration: 320, easing: 'easeInQuad', complete: remove });
    }, 2400);
  }

  /* ---------- кнопки чуть тянутся к курсору (сглаживание по кадрам) ---------- */
  function magnet(root) {
    if (RM || (g.matchMedia && g.matchMedia('(pointer: coarse)').matches)) return;
    $$('.fx-btn', root).forEach(function (b) {
      var sh = g.getComputedStyle(b).boxShadow;
      if (!sh || sh === 'none') return;
      var tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
      function tick() {
        cx += (tx - cx) * 0.16; cy += (ty - cy) * 0.16;
        if (Math.abs(tx - cx) < 0.05 && Math.abs(ty - cy) < 0.05) {
          cx = tx; cy = ty; raf = 0;
          b.style.translate = (tx || ty) ? cx.toFixed(2) + 'px ' + cy.toFixed(2) + 'px' : '';
          return;
        }
        b.style.translate = cx.toFixed(2) + 'px ' + cy.toFixed(2) + 'px';
        raf = requestAnimationFrame(tick);
      }
      function kick() { if (!raf) raf = requestAnimationFrame(tick); }
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();           // центр без учёта текущего смещения
        tx = (e.clientX - (r.left + r.width / 2 - cx)) * 0.12;
        ty = (e.clientY - (r.top + r.height / 2 - cy)) * 0.2;
        kick();
      });
      b.addEventListener('pointerleave', function () { tx = 0; ty = 0; kick(); });
    });
  }

  Ritm.fx = {
    ON: ON, CAN: CAN, reduced: RM, hasAnime: !!A,
    visible: visible, view: view, pageBlocks: pageBlocks, hide: hide, clear: clear, onView: onView,
    reveal: reveal, revealOnScroll: revealOnScroll, countUp: countUp, grow: grow,
    scrollTo: scrollTo, leave: leave, restore: restore, burst: burst, toast: toast, magnet: magnet
  };
})(window);
