/* nav.js — «пилюля» активного пункта меню.

   Как достигается плавность на многостраничном сайте:
   • Скольжение происходит НА ТЕКУЩЕЙ странице в момент клика: пилюля плывёт к нажатому пункту,
     пока содержимое страницы гаснет (glide). Новая страница открывается, когда пилюля уже доехала.
   • На новой странице у активного пункта и пилюли одинаковая геометрия (см. CSS), а шапка не прячется
     и не анимируется, поэтому пилюля стоит ровно там, где остановилась: ни скачка, ни «телепорта».
   • Пока пилюля едет, цвет текста пунктов переключается по тому, лежит ли пункт над ней. */
(function (g) {
  var Ritm = g.Ritm = g.Ritm || {};
  var A = g.anime || null;
  var EASE = 'cubicBezier(.55, 0, .15, 1)';          // мягкий разгон и торможение
  var DURATION = 520;

  /* Дробные координаты относительно меню (offsetLeft округляет до пикселя — на стыке страниц это 0,5–1 px рывка). */
  function measure(a, nav) {
    nav = nav || a.closest('[data-nav]');
    var nr = nav.getBoundingClientRect(), r = a.getBoundingClientRect();
    return { l: r.left - nr.left - nav.clientLeft, w: r.width };
  }
  function place(pill, p) { pill.style.left = p.l + 'px'; pill.style.width = p.w + 'px'; }
  function currentNav() {
    return Array.prototype.filter.call(document.querySelectorAll('[data-nav]'), function (n) {
      return Ritm.fx.visible(n) && n.querySelector('.nav-link');
    })[0] || null;
  }
  /* подсветка текста: пункт «над пилюлей» — светлый, остальные — тёмные */
  function tracker(nav) {
    var links = Array.prototype.map.call(nav.querySelectorAll('a'), function (a) {
      var m = measure(a, nav);
      return { a: a, l: m.l, r: m.l + m.w, on: false };
    });
    function mark(p) {
      links.forEach(function (k) {
        var now = Math.min(k.r, p.l + p.w) - Math.max(k.l, p.l) > (k.r - k.l) * 0.5;
        if (now !== k.on) { k.on = now; k.a.classList.toggle('on-pill', now); }
      });
    }
    mark.reset = function () { links.forEach(function (k) { k.on = false; k.a.classList.remove('on-pill'); }); };
    return mark;
  }

  /* Расстановка пилюли под активным пунктом (загрузка страницы, resize, шрифты, возврат «назад»). */
  function init() {
    var nav = currentNav();
    if (!nav) return;
    var pill = nav.querySelector('.nav-pill'), active = nav.querySelector('.is-active');
    if (!pill || !active) return;
    if (A) A.remove(pill);
    if (pill.getAnimations) pill.getAnimations().forEach(function (an) { an.cancel(); });
    nav.classList.remove('is-sliding');
    Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) { a.classList.remove('on-pill'); });
    pill.style.opacity = ''; pill.style.transform = '';
    place(pill, measure(active, nav));
    nav.classList.add('has-pill');
    if (!nav.dataset.fontsWatch && document.fonts && document.fonts.ready) {
      nav.dataset.fontsWatch = '1';                       // после загрузки шрифтов ширины пунктов меняются
      var refit = function () {
        var a = nav.querySelector('.is-active');
        if (a && !nav.classList.contains('is-sliding')) place(pill, measure(a, nav));
      };
      document.fonts.ready.then(refit);
      if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', refit);
    }
  }

  /* Плавно перевезти пилюлю к пункту link. Возвращает, сколько мс страницу нужно удержать (0 — не едем). */
  function glide(link) {
    if (!link.classList.contains('nav-link') || !(A || document.documentElement.animate)) return 0;
    var nav = link.closest('[data-nav]');
    if (!nav || !Ritm.fx.visible(nav)) return 0;
    var pill = nav.querySelector('.nav-pill'), active = nav.querySelector('.is-active');
    if (pill && link === active) return 0;
    var to = measure(link, nav), mark = tracker(nav);

    if (!pill) {                                          // на странице нет активного пункта: пилюля вырастает на нажатом
      pill = document.createElement('span');
      pill.className = 'nav-pill'; pill.setAttribute('aria-hidden', 'true');
      nav.insertBefore(pill, nav.firstChild);
      nav.classList.add('is-sliding', 'has-pill');
      place(pill, to); pill.style.opacity = 0; mark(to);
      if (A) A({ targets: pill, opacity: [0, 1], scale: Ritm.fx.reduced ? [1, 1] : [0.6, 1], duration: 360, easing: 'easeOutCubic' });
      else pill.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }), pill.style.opacity = '';
      return 380;
    }
    if (A) A.remove(pill);
    var from = { l: parseFloat(pill.style.left) || measure(active, nav).l, w: parseFloat(pill.style.width) || measure(active, nav).w };
    nav.classList.add('is-sliding');
    mark(from);
    if (!A) {                                             // без anime.js — Web Animations API
      pill.animate([{ left: from.l + 'px', width: from.w + 'px' }, { left: to.l + 'px', width: to.w + 'px' }],
        { duration: DURATION, easing: 'cubic-bezier(.55, 0, .15, 1)', fill: 'forwards' });
      setTimeout(function () { mark(to); }, DURATION * 0.45);
      return DURATION + 40;
    }
    A({
      targets: pill, duration: DURATION, easing: EASE,
      left: [from.l + 'px', to.l + 'px'], width: [from.w + 'px', to.w + 'px'],
      update: function () { mark({ l: parseFloat(pill.style.left), w: parseFloat(pill.style.width) }); }
    });
    return DURATION + 40;                                 // уходим только после полной остановки пилюли — иначе на новой странице она «довернёт» остаток скачком
  }

  Ritm.nav = { init: init, glide: glide };
})(window);
