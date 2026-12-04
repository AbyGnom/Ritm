/* transitions.js — переходы между страницами и плавная прокрутка к якорям.
   Уход: страница плавно уходит вверх и гаснет (anime.js), затем открывается следующая.
   Подгрузка: при наведении на ссылку следующая страница подгружается заранее, переход мгновенный. */
(function (g) {
  var Ritm = g.Ritm = g.Ritm || {};
  var leaving = false, prefetched = {}, inited = false;

  function here() { var d = document.body && document.body.getAttribute('data-page'); return d ? d + '.html' : (location.pathname.split('/').pop() || 'index.html'); }
  function internalHtml(a) {
    var h = a.getAttribute('href');
    if (!h || h.charAt(0) === '#') return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.indexOf('//') === 0 || !/\.html(#.*)?$/.test(h)) return null;
    return h;
  }
  function prefetch(page) {
    if (Ritm.pjax && Ritm.pjax.ok) { if (page !== here()) Ritm.pjax.warm(page); return; }
    if (prefetched[page] || page === here()) return;
    prefetched[page] = 1;
    var l = document.createElement('link'); l.rel = 'prefetch'; l.href = page;
    document.head.appendChild(l);
  }
  function anchor(hash) {
    if (hash.length < 2) return null;
    var el = null;
    try { el = document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) {}
    return el && Ritm.fx.visible(el) ? el : null;
  }

  function init() {
    if (inited) return; inited = true;
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
          a.target === '_blank' || a.hasAttribute('download')) return;
      var h = a.getAttribute('href');
      if (!h) return;

      /* якорь на этой странице */
      if (h.charAt(0) === '#') {
        if (h === '#') { e.preventDefault(); Ritm.fx.scrollTo(0); return; }
        var t = anchor(h);
        if (t) { e.preventDefault(); Ritm.fx.scrollTo(t); try { history.pushState(null, '', h); } catch (x) {} }
        return;
      }

      var target = internalHtml(a);
      if (!target) return;
      e.preventDefault();
      if (leaving) return;

      var parts = target.split('#'), page = parts[0], hash = parts[1] ? '#' + parts[1] : '';
      if (page === here()) {                                   // ссылка на текущую страницу — не перезагружаем
        var t2 = hash && anchor(hash);
        Ritm.fx.scrollTo(t2 || 0);
        return;
      }
      leaving = true;
      var go = function () { location.href = target; };
      if (Ritm.pjax && Ritm.pjax.ok) {                       // pjax: страница не перезагружается, меняется только содержимое
        Ritm.pjax.warm(page);
        go = function () {
          Ritm.pjax.go(target).then(function () { leaving = false; },
                                    function () { location.href = target; });
        };
      }
      var glide = Ritm.nav ? Ritm.nav.glide(a) : 0;            // пункт меню: пилюля плывёт к нему, пока страница гаснет
      if (glide) { Ritm.fx.leave(go, glide); return; }
      var wait = a.hasAttribute('data-fx-wait') ? 480 : 0;     // дать доиграть конфетти
      setTimeout(function () { Ritm.fx.leave(go); }, wait);
    });

    function warm(e) {
      var a = e.target.closest && e.target.closest('a[href]');
      var t = a && internalHtml(a);
      if (t) prefetch(t.split('#')[0]);
    }
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('touchstart', warm, { passive: true });

    g.addEventListener('pageshow', function (e) {
      if (e.persisted) { leaving = false; Ritm.fx.restore(); }
    });
  }
  Ritm.transitions = { init: init };
})(window);
