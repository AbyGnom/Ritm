/* pjax.js — переходы между страницами без перезагрузки.
   Как работает:
   1. Клик по внутренней ссылке: следующая страница скачивается fetch-ом (при наведении — заранее).
   2. Шапка с меню остаётся в документе. Если у новой страницы такая же шапка, обновляется только
      подсветка пунктов — пилюля уже доехала (nav.glide), шрифты, анимации и скрипты не сбрасываются.
   3. Содержимое под шапкой, мобильная раскладка и стили страницы заменяются, затем запускается
      Ritm.boot() — тот же сценарий появления, что и при обычной загрузке.
   4. Любая ошибка (нет сети, не HTML, file://) — обычный переход по ссылке, ничего не ломается.
   Работает по http(s). При открытии файла двойным кликом (file://) браузер запрещает fetch,
   там остаётся обычная навигация: запускайте сайт через `npx serve .` или `python -m http.server`. */
(function (g) {
  var Ritm = g.Ritm = g.Ritm || {};
  var fileMode = location.protocol === 'file:';
  var base = !!g.DOMParser && !!(g.history && history.pushState);
  var ok = base && (fileMode ? !!(Ritm.pages) : (/^https?:$/.test(location.protocol) && !!g.fetch));
  var texts = {}, inflight = {}, current = null;
  var START = (location.pathname.split('/').pop() || 'index.html');
  function nameOf(u) { return new URL(u, location.href).pathname.split('/').pop() || 'index.html'; }

  function key(u) { var x = new URL(u, location.href); x.hash = ''; return x.href; }
  function q(root, sel) { return root.querySelector(sel); }
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function noQuery(h) { return h.split('?')[0]; }

  /* ---- загрузка ---- */
  function load(u) {
    var k = key(u);
    if (fileMode) {                                      // file://: fetch запрещён, берём страницы из js/pages.js
      var t0 = Ritm.pages && Ritm.pages[nameOf(u)];
      return t0 ? Promise.resolve(t0) : Promise.reject(new Error('pjax: нет страницы в pages.js'));
    }
    if (texts[k]) return Promise.resolve(texts[k]);
    if (inflight[k]) return inflight[k];
    return (inflight[k] = fetch(k, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) throw new Error('pjax: ' + r.status);
      return r.text();
    }).then(function (t) { delete inflight[k]; return (texts[k] = t); },
            function (e) { delete inflight[k]; throw e; }));
  }
  function parse(t) { return new DOMParser().parseFromString(t, 'text/html'); }

  /* ---- стили страницы: добавляем недостающие, лишние убираем после замены ---- */
  function sheets(d) { return all(d, 'link[rel=stylesheet]').filter(function (l) { return /(^|\/)css\//.test(l.getAttribute('href') || ''); }); }
  function syncCss(nd) {
    var have = {}, want = {}, pending = [];
    sheets(document).forEach(function (l) { have[noQuery(l.getAttribute('href'))] = l; });
    sheets(nd).forEach(function (l) {
      var href = l.getAttribute('href'), h = noQuery(href);
      want[h] = 1;
      if (have[h]) return;
      var n = document.createElement('link');
      n.rel = 'stylesheet'; n.href = href;
      pending.push(new Promise(function (res) { n.onload = n.onerror = res; setTimeout(res, 2500); }));
      var ref = q(document, 'link[href^="css/responsive.css"]');
      if (ref) ref.parentNode.insertBefore(n, ref); else document.head.appendChild(n);
    });
    var stale = Object.keys(have).filter(function (h) { return !want[h] && /css\/pages\//.test(h); }).map(function (h) { return have[h]; });
    return { ready: Promise.all(pending), drop: function () { stale.forEach(function (n) { n.remove(); }); } };
  }

  /* ---- можно ли оставить шапку: одинаковое меню (те же ссылки в том же порядке) ---- */
  function navLinks(h) { return h ? all(h, '[data-nav] a') : []; }
  function samePersist(oh, nh) {
    if (!oh || !nh) return false;
    var a = navLinks(oh), b = navLinks(nh);
    if (!a.length || a.length !== b.length) return false;
    return a.every(function (l, i) { return l.getAttribute('href') === b[i].getAttribute('href'); });
  }

  function swap(nd, url, push) {
    var css = syncCss(nd);
    return css.ready.then(function () {
      var oldD = q(document, '.view--desktop'), newD = q(nd, '.view--desktop');
      var oldM = q(document, '.view--mobile'), newM = q(nd, '.view--mobile');
      if (!oldD || !newD) throw new Error('pjax: нет .view');
      var oh = q(oldD, 'header'), nh = q(newD, 'header');
      var persist = samePersist(oh, nh) && oh.parentNode.tagName === nh.parentNode.tagName;

      if (persist) {
        navLinks(nh).forEach(function (l, i) { navLinks(oh)[i].className = l.className; });   // подсветка активного пункта
        var op = q(oldD, '.page'), np = q(newD, '.page'); if (op && np) op.className = np.className;
        var wrap = oh.parentNode, nwrap = nh.parentNode; wrap.className = nwrap.className;
        Array.prototype.slice.call(wrap.childNodes).forEach(function (n) { if (n !== oh) wrap.removeChild(n); });
        Array.prototype.slice.call(nwrap.childNodes).forEach(function (n) { if (n !== nh) wrap.appendChild(document.adoptNode(n)); });
      } else {
        oldD.parentNode.replaceChild(document.adoptNode(newD), oldD);
      }
      if (oldM) oldM.parentNode.removeChild(oldM);
      if (newM) {
        var host = q(document, '.view--desktop');
        host.parentNode.insertBefore(document.adoptNode(newM), host.nextSibling);
      }

      document.title = nd.title || document.title;
      var bp = nd.body && nd.body.getAttribute('data-page'); if (bp) document.body.setAttribute('data-page', bp);
      document.body.classList.remove('is-leaving');
      if (push) history.pushState({ pjax: 1 }, '', fileMode ? location.pathname + '#page=' + nameOf(url) : url);
      current = fileMode ? nameOf(url) : key(location.href);

      var hash = new URL(url, location.href).hash;
      var root = document.documentElement, sb = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto'; g.scrollTo(0, 0); root.style.scrollBehavior = sb;

      css.drop();
      Ritm.freshHeader = !persist;            // шапка заменена целиком — пусть появится как при обычной загрузке
      Ritm.boot();
      if (hash.length > 1) {
        var el = document.getElementById(decodeURIComponent(hash.slice(1)));
        if (el && Ritm.fx.visible(el)) setTimeout(function () { Ritm.fx.scrollTo(el); }, 300);
      }
    });
  }

  function go(url, push) {
    return load(url).then(function (t) { return swap(parse(t), url, push !== false); });
  }
  function warm(url) { if (ok) load(url).catch(function () {}); }

  if (ok) {
    try { history.scrollRestoration = 'manual'; } catch (e) {}
    function hereName() {
      if (!fileMode) return key(location.href);
      var m = /#page=([\w.-]+\.html)/.exec(location.hash); return m ? m[1] : START;
    }
    current = hereName();
    g.addEventListener('popstate', function () {
      var now = hereName();
      if (now === current) return;                                // только якорь на этой же странице
      var target = fileMode ? now : location.href;
      Ritm.fx.leave(function () {
        go(target, false).catch(function () { location.reload(); });
      });
    });
    if (fileMode) g.addEventListener('load', function () {      // обновили страницу на #page=… — открываем нужную
      var n = hereName();
      if (n !== START) go(n, false).catch(function () {});
    });
  } else if (g.console && fileMode) {
    console.warn('[ритм] pjax выключен: нет js/pages.js (python tools/build-pages.py) или запустите сайт через сервер.');
  }

  Ritm.pjax = { ok: ok, load: load, go: go, warm: warm };
})(window);
