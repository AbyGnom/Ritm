/* main.js — запуск страницы: сценарий появления, числа, полоски, интерактив.
   Сценарий (anime.js timeline): элементы шапки опускаются каскадом → блоки страницы
   поднимаются по очереди → пилюля меню выезжает → числа и полоски набираются.
   Блоки ниже экрана появляются при прокрутке. */
(function (g) {
  var Ritm = g.Ritm, fx = Ritm.fx, A = g.anime;
  var root = document.documentElement;
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ready = function () { root.classList.remove('fx-pending'); };

  function interactive(view) {
    Ritm.transitions.init();

    // галочки: конфетти
    $$('input[type=checkbox]', view).forEach(function (c) {
      c.addEventListener('change', function () {
        if (c.checked) { var r = c.getBoundingClientRect(); fx.burst(r.left + r.width / 2, r.top + r.height / 2); }
      });
    });
    // кнопки-заглушки: конфетти, а переход на другую страницу ждёт, пока оно разлетится
    $$('a[href]', view).forEach(function (a) {
      var t = (a.textContent || '').trim();
      if (!/^(принять|скопировать|поддержать|подбодрить)$/.test(t)) return;
      a.setAttribute('data-fx-wait', '');
      a.addEventListener('click', function () { var r = a.getBoundingClientRect(); fx.burst(r.left + r.width / 2, r.top); });
    });
  }

  function boot() {
    if (Ritm.menu) Ritm.menu.mount();         // бургер в мобильной шапке
    var view = fx.view();
    if (!view) { ready(); return; }
    interactive(view);

    /* без anime.js или при «уменьшить движение» — просто показываем страницу */
    if (!fx.CAN) { ready(); Ritm.nav.init(); return; }
    if (!A) {                                  // без anime.js: каскадное появление на Web Animations API
      var plain = fx.pageBlocks(view); fx.hide(plain); ready();
      fx.reveal(plain, { y: 24, step: Math.max(35, Math.min(85, 640 / Math.max(1, plain.length))) });
      Ritm.nav.init(); return;
    }

    /* Шапка (с меню и пилюлей) стоит на месте и не анимируется — так переход между страницами выглядит
       непрерывным. Только при первом заходе в сессии она плавно опускается. */
    var bar = view.querySelector('header'), seen = false;
    try { seen = !!sessionStorage.getItem('ritm:seen'); sessionStorage.setItem('ritm:seen', '1'); } catch (e) {}
    if (Ritm.freshHeader) { seen = false; Ritm.freshHeader = false; }   // pjax заменил шапку целиком
    var barItems = (!seen && bar) ? Array.prototype.slice.call(bar.children) : [];
    var counts = $$('[data-count]', view);
    var blocks = fx.pageBlocks(view);
    var top = [], below = [];
    blocks.forEach(function (e) { (e.getBoundingClientRect().top < g.innerHeight * 0.95 ? top : below).push(e); });
    var step = Math.max(35, Math.min(85, 640 / Math.max(1, top.length)));   // вся лесенка укладывается в ~0,6 с

    var first = barItems.concat(top);
    fx.hide(first);
    fx.revealOnScroll(below, { y: 26, step: 80 });
    fx.grow($$('.fx-grow, .fx-slide', view), { delay: 450 });
    ready();                                   // страница видна: всё, что должно появляться, уже спрятано

    var tl;
    try { tl = A.timeline({ complete: function () { fx.clear(first); } }); }
    catch (err) { fx.clear(first); Ritm.nav.init(); return; }
    setTimeout(function () { fx.clear(first); }, 5000);     // страховка: ничего не должно остаться спрятанным
    if (barItems.length) {
      tl.add({
        targets: barItems,
        opacity: { value: [0, 1], duration: 560, easing: 'easeOutQuad' },
        translateY: { value: [fx.reduced ? 0 : -16, 0], duration: 1000, easing: 'easeOutExpo' },
        delay: A.stagger(70)
      }, 0);
    }
    if (top.length) {
      tl.add({
        targets: top,
        opacity: { value: [0, 1], duration: 620, easing: 'easeOutQuad' },
        translateY: { value: [fx.reduced ? 0 : 24, 0], duration: 1100, easing: 'easeOutExpo' },
        delay: A.stagger(step)
      }, 80);
    }

    // числа: что на первом экране — сразу (после шапки), остальные — когда доскроллят
    var inView = [], later = [];
    counts.forEach(function (e) { (e.getBoundingClientRect().top < g.innerHeight ? inView : later).push(e); });
    inView.forEach(function (e, i) { fx.countUp(e, 450 + i * 120); });
    fx.onView(later, function (batch) { batch.forEach(function (e, i) { fx.countUp(e, i * 120); }); });

    Ritm.nav.init();
  }

  Ritm.boot = boot;                          // pjax запускает его после каждой замены страницы
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  g.addEventListener('resize', (function () {
    var t; return function () { clearTimeout(t); t = setTimeout(function () { Ritm.nav.init(); }, 150); };
  })());
})(window);
