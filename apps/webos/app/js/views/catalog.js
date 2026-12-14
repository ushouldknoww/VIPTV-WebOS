/* Movies and Series: categories | poster grid (6 × 2 per page). The search field looks through the
   whole section (all categories) from the third letter, while the TV keyboard stays open. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, t = I18n.t, esc = Core.escapeHTML;
  var CAT_ROWS = 8, COLS = 6, ROWS = 2, PAGE = COLS * ROWS;

  function $(id) { return document.getElementById(id); }
  function art(item, kind, restricted) {
    var url = restricted || !App.api ? '' : Core.imageURL(item.stream_icon || item.cover || item.movie_image || '');
    if (url && !App.api.acceptsContent(url)) url = '';
    var name = App.displayName(item, kind), initials = name.replace(/[^A-Za-z0-9À-ÿ ]/g, '').split(/\s+/).filter(function (w) { return /^[A-Za-zÀ-ÿ]/.test(w); }).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase();
    return '<span class="poster-art art-' + kind + '">' + (url ? '<img class="img-fallback" src="' + esc(url) + '" alt="">' : '') + '<b>' + esc(initials || 'TV') + '</b></span>';
  }

  function Catalog(kind) {
    var S = null, searchTimer = 0, M = null, drawn = null, index = null, searchSeq = 0, MIN_SEARCH = 3;
    function st() { return App.viewState[kind] || (App.viewState[kind] = { cat: '', catIdx: 0, idx: 0, all: [], items: [], cats: [], search: '', global: false }); }
    function active() { return UI.current && UI.current.id === kind && !UI.player.isOpen() && !!$('catRoot'); }
    function filter() {
      S.items = S.global ? (index ? App.searchMatches(index, S.search) : []) : S.all.slice();
      S.idx = Core.clamp(S.idx, 0, Math.max(0, S.items.length - 1));
    }
    /* Called while typing (and on OK): never moves the focus, so the TV keyboard stays open. */
    function search(value, then) {
      var q = String(value || '').trim(), seq = ++searchSeq, epoch = App.epoch;
      S.search = q; S.idx = 0;
      if (q.length < MIN_SEARCH) {
        if (S.global) { S.global = false; filter(); paintGrid(false, true); }
        if (then) then();
        return;
      }
      S.global = true;
      if (index) { filter(); paintGrid(false, true); if (then) then(); return; }
      drawn = null;
      $('catGrid').innerHTML = '<div class="empty">' + esc(t('catalog.searching')) + '</div>';
      $('catCount').textContent = '';
      App.searchIndex(kind).then(function (x) {
        if (!active() || seq !== searchSeq || epoch !== App.epoch) return;
        index = x; filter(); paintGrid(false, true);
        if (then) then();
      }, function (e) {
        if (!active() || seq !== searchSeq) return;
        var k = Core.errorKey(e);
        $('catGrid').innerHTML = '<div class="empty">' + esc(t(k.key, k.vars)) + '</div>';
      });
    }
    /* Back from a title opened from the results: same results, same highlighted poster. */
    function restoreSearch() {
      var seq = ++searchSeq, epoch = App.epoch;
      paintCats(false);
      $('catGrid').innerHTML = '<div class="empty">' + esc(t('catalog.searching')) + '</div>';
      App.searchIndex(kind).then(function (x) {
        if (!active() || seq !== searchSeq || epoch !== App.epoch) return;
        index = x; filter();
        if (S.items.length) paintGrid(true, true); else { paintGrid(false, true); Nav.focus($('catSearch')); }
      }, function (e) {
        if (!active() || seq !== searchSeq) return;
        var k = Core.errorKey(e);
        $('catGrid').innerHTML = '<div class="empty">' + esc(t(k.key, k.vars)) + '</div>';
      });
    }
    function paintCats(focus) {
      var host = $('catList');
      if (!host) return;
      if (!S.cats.length) { host.innerHTML = '<div class="empty">' + esc(t(App.demo || App.api ? 'catalog.noCats' : 'live.noSource')) + '</div>'; return; }
      S.catIdx = Core.clamp(S.catIdx, 0, S.cats.length - 1);
      var start = Core.clamp(S.catIdx - Math.floor(CAT_ROWS / 2) + 1, 0, Math.max(0, S.cats.length - CAT_ROWS)), html = '';
      for (var i = start; i < Math.min(S.cats.length, start + CAT_ROWS); i++) {
        var c = S.cats[i], cached = c.virtual ? Store.favorites(kind) : App.cache[kind][c.category_id], moving = M && M.type === 'cat' && i === S.catIdx;
        html += '<button class="list-row cat-row focusable' + (c.category_id === S.cat ? ' active' : '') + (c.virtual ? ' is-virtual' : '') + (moving ? ' moving' : '') + '" data-ci="' + i + '">' +
          (moving ? '<span class="move-mark">↕</span>' : '') + '<span class="row-main">' + esc(c.category_name) + '</span>' +
          (cached ? '<small>' + esc(I18n.plural(kind === 'movies' ? 'unit.movies' : 'unit.series', cached.length)) + '</small>' : '') + '</button>';
      }
      host.innerHTML = html + (S.cats.length > CAT_ROWS ? '<div class="list-pos">' + (S.catIdx + 1) + ' / ' + S.cats.length + '</div>' : '');
      Array.prototype.forEach.call(host.querySelectorAll('[data-ci]'), function (b) {
        b.addEventListener('click', function () { if (M) return; S.catIdx = Number(b.getAttribute('data-ci')); select(true); });
        b.addEventListener('focus', function () { if (!M) S.catIdx = Number(b.getAttribute('data-ci')); });
      });
      if (focus) Nav.focus(host.querySelector('[data-ci="' + S.catIdx + '"]'));
    }
    function poster(it, i) {
      var restricted = App.isRestricted(it, kind), moving = M && M.type === 'grid' && i === S.idx;
      return '<button class="poster focusable' + (i === S.idx ? ' current' : '') + (moving ? ' moving' : '') + '" data-i="' + i + '">' + art(it, kind, restricted) +
        '<span class="poster-title">' + (moving ? '↔ ' : '') + esc(App.displayName(it, kind)) + '</span><span class="poster-meta">' + esc(restricted ? '' : (it.year || it.releaseDate || '').toString().slice(0, 4)) + (it.rating && !restricted ? '  ★ ' + esc(String(it.rating).slice(0, 3)) : '') + '</span>' +
        (Store.isFavorite(kind, Core.idOf(it)) ? '<span class="heart">♥</span>' : '') + '</button>';
    }
    /* force: the content changed. Otherwise, within the same page, only the highlight moves:
       the 12 posters are not recreated (and decoded again) on each key press. */
    function paintGrid(focus, force) {
      var host = $('catGrid'), count = $('catCount');
      if (!host) return;
      if (!S.cat && !S.global) { drawn = null; host.innerHTML = '<div class="empty">' + esc(t('catalog.pick')) + '</div>'; count.textContent = ''; return; }
      if (!S.items.length) {
        drawn = null;
        host.innerHTML = '<div class="empty">' + esc(t(S.global ? 'catalog.noResults' : S.cat === App.FAV ? 'catalog.noFavorites' : 'catalog.empty')) + '</div>';
        count.textContent = S.global ? I18n.plural('unit.results', 0) : '';
        return;
      }
      var page = Math.floor(S.idx / PAGE), start = page * PAGE, pages = Math.ceil(S.items.length / PAGE), html = '';
      if (!force && !M && drawn && drawn.host === host && drawn.items === S.items && drawn.page === page && drawn.length === S.items.length) {
        var prev = host.querySelector('.poster.current'), cur = host.querySelector('[data-i="' + S.idx + '"]');
        if (prev && prev !== cur) prev.classList.remove('current');
        if (cur) cur.classList.add('current');
        if (focus && cur && document.activeElement !== cur) Nav.focus(cur);
        return;
      }
      for (var i = start; i < Math.min(S.items.length, start + PAGE); i++) html += poster(S.items[i], i);
      host.innerHTML = html;
      drawn = { host: host, items: S.items, page: page, length: S.items.length };
      count.textContent = (S.global ? I18n.plural('unit.results', S.items.length) : I18n.plural(kind === 'movies' ? 'unit.movies' : 'unit.series', S.items.length)) + (pages > 1 ? '  ·  ' + t('catalog.page', { n: page + 1, total: pages }) : '');
      Array.prototype.forEach.call(host.querySelectorAll('[data-i]'), function (b) {
        b.addEventListener('click', function () { if (M) { commitMove(); return; } S.idx = Number(b.getAttribute('data-i')); open(); });
        b.addEventListener('focus', function () { if (!M) S.idx = Number(b.getAttribute('data-i')); });
      });
      if (focus) Nav.focus(host.querySelector('[data-i="' + S.idx + '"]'));
    }
    function select(focusGrid) {
      var c = S.cats[S.catIdx];
      if (!c) return;
      if (c.category_id === S.cat && S.all.length && !S.global) { paintCats(false); if (focusGrid) paintGrid(true); return; }
      S.cat = c.category_id; S.idx = 0; S.all = []; S.items = []; S.search = ''; S.global = false; searchSeq++; drawn = null;
      var input = $('catSearch');
      if (input) input.value = '';
      paintCats(false);
      $('catGrid').innerHTML = '<div class="empty">' + esc(t('catalog.loading')) + '</div>';
      var wanted = S.cat, epoch = App.epoch;
      App.loadCategory(kind, wanted).then(function (rows) {
        if (!active() || S.cat !== wanted || epoch !== App.epoch) return;
        S.all = rows; filter();
        paintCats(false); paintGrid(!!focusGrid && S.items.length > 0, true);
        if (focusGrid && !S.items.length) paintCats(true);
      }, function (e) {
        if (!active() || S.cat !== wanted) return;
        var k = Core.errorKey(e);
        $('catGrid').innerHTML = '<div class="empty">' + esc(t(k.key, k.vars)) + '</div>';
        paintCats(true);
      });
    }
    function open() {
      var item = S.items[S.idx];
      if (!item) return;
      if (kind === 'series') { App.play(item, 'series'); return; }
      App.checkParental(item, 'movies').then(function (ok) { if (ok) detail(item); });
    }
    function detail(item) {
      var resume = Store.getResume(App.resumeKey(item, 'movies')), fav = Store.isFavorite('movies', Core.idOf(item));
      var buttons = [];
      if (resume > 15) buttons.push({ label: t('player.resumeFrom', { time: Core.formatTime(resume) }), value: 'resume', primary: true });
      buttons.push({ label: resume > 15 ? t('player.fromStart') : t('detail.play'), value: 'start', primary: resume <= 15 });
      buttons.push({ label: fav ? t('player.unfavorite') : t('player.favorite'), value: 'fav' });
      buttons.push({ label: t('common.close'), value: null });
      var meta = [String(item.year || item.releaseDate || '').slice(0, 4), item.rating ? '★ ' + String(item.rating).slice(0, 3) : '', App.categoryName('movies', item.category_id)].filter(Boolean).join('  ·  ');
      var html = '<div class="detail">' + art(item, 'movies', false) + '<div class="detail-body"><div class="detail-meta">' + esc(meta) + '<span id="detailDuration"></span>' + (Store.isWatched(App.resumeKey(item, 'movies')) ? '<span class="watched">' + esc(t('item.watched')) + '</span>' : '') + '</div><p id="detailPlot" class="detail-plot">' + esc(item.plot || (App.demo ? t('detail.demoPlot') : t('detail.loadingPlot'))) + '</p><div id="detailExtra" class="detail-extra"></div></div></div>';
      var d = UI.dialog({ title: App.displayName(item, 'movies'), html: html, wide: true, buttons: buttons });
      if (!App.demo && App.api && App.api.type === 'xtream' && !item.plot) {
        App.api.getVodInfo(item.stream_id, 'detail').then(function (info) {
          var p = $('detailPlot'), extra = $('detailExtra');
          if (!p) return;
          p.textContent = String(info.plot || info.description || t('detail.noPlot')).slice(0, 1200);
          var rows = [];
          if (info.genre) rows.push(t('detail.genre') + ': ' + info.genre);
          if (info.director) rows.push(t('detail.director') + ': ' + info.director);
          if (info.cast || info.actors) rows.push(t('detail.cast') + ': ' + String(info.cast || info.actors).slice(0, 300));
          var dur = $('detailDuration');
          if (info.duration && dur) dur.textContent = (meta ? '  ·  ' : '') + info.duration; // the WATCHED mark follows it
          if (extra) extra.textContent = rows.join('\n');
        }, function () { var p = $('detailPlot'); if (p) p.textContent = t('detail.noPlot'); });
      } else if (!item.plot && !App.demo) { var p0 = $('detailPlot'); if (p0) p0.textContent = ''; }
      d.then(function (choice) {
        if (choice === 'fav') { App.toggleFavorite(item, 'movies'); if (S.cat === App.FAV) { S.all = App.favoriteItems('movies'); filter(); } paintGrid(true, true); paintCats(false); return; }
        if (choice === 'resume') App.play(item, 'movies', {});
        else if (choice === 'start') App.play(item, 'movies', { fromStart: true });
      });
    }

    /* ---------- Move mode (RED): arrows move the title (or category), OK/RED confirms, BACK cancels ---------- */
    function startMove(type) {
      if (type === 'grid') {
        if (!S.items[S.idx]) return;
        if (S.global) { UI.toast(t('order.closeSearch')); return; }
        M = { type: 'grid', snapshot: S.all.slice(), index: S.idx };
        paintGrid(true, true);
      } else {
        var c = S.cats[S.catIdx];
        if (!c) return;
        if (c.virtual) { UI.toast(t('order.fixed')); return; }
        M = { type: 'cat', snapshot: S.cats.slice(), index: S.catIdx };
        paintCats(true);
      }
      UI.moveHints(true);
      UI.toast(t('move.started'));
    }
    function moveTo(to) {
      if (M.type === 'grid') {
        to = Core.clamp(to, 0, S.all.length - 1);
        if (to === S.idx) return;
        var item = S.all.splice(S.idx, 1)[0];
        S.all.splice(to, 0, item); S.idx = to; S.items = S.all.slice();
        paintGrid(true, true);
      } else {
        var first = S.cats[0] && S.cats[0].virtual ? 1 : 0;
        to = Core.clamp(to, first, S.cats.length - 1);
        if (to === S.catIdx) return;
        var cat = S.cats.splice(S.catIdx, 1)[0];
        S.cats.splice(to, 0, cat); S.catIdx = to;
        paintCats(true);
      }
    }
    function endMove() { var m = M; M = null; UI.moveHints(false); return m; }
    function commitMove() {
      var m = endMove(), ok;
      if (m.type === 'grid') {
        var ids = S.all.map(Core.idOf);
        ok = S.cat === App.FAV ? Store.reorderFavorites(kind, ids) : App.saveOrder(kind, null, S.cat, ids);
        paintGrid(true, true);
      } else {
        ok = App.saveOrder(kind, S.cats.filter(function (x) { return !x.virtual; }).map(function (x) { return x.category_id; }));
        var id = S.cats[S.catIdx].category_id;
        S.cats = App.categoriesFor(kind);
        S.catIdx = Math.max(0, S.cats.findIndex(function (x) { return x.category_id === id; }));
        paintCats(true);
      }
      UI.toast(ok ? t('move.saved') : t('err.storage'));
    }
    function restore(m) {
      if (m.type === 'grid') { S.all = m.snapshot; S.idx = m.index; filter(); }
      else { S.cats = m.snapshot; S.catIdx = m.index; }
    }
    function cancelMove() {
      var m = endMove();
      restore(m);
      if (m.type === 'grid') paintGrid(true, true); else paintCats(true);
      UI.toast(t('move.cancelled'));
    }
    function moveKey(name) {
      var cur = M.type === 'grid' ? S.idx : S.catIdx, grid = M.type === 'grid';
      if (name === 'enter' || name === 'red') commitMove();
      else if (name === 'back') cancelMove();
      else if (name === 'up') moveTo(cur - (grid ? COLS : 1));
      else if (name === 'down') moveTo(cur + (grid ? COLS : 1));
      else if (grid && name === 'left') moveTo(cur - 1);
      else if (grid && name === 'right') moveTo(cur + 1);
      else if (name === 'chup') moveTo(cur - (grid ? PAGE : CAT_ROWS));
      else if (name === 'chdown') moveTo(cur + (grid ? PAGE : CAT_ROWS));
      return true;
    }
    function toggleFav() {
      var item = S.items[S.idx];
      if (!item || App.toggleFavorite(item, kind) === null) return;
      if (S.cat === App.FAV) { S.all = App.favoriteItems(kind); filter(); }
      paintCats(false);
      if (S.items.length) paintGrid(true, true); else { paintGrid(false, true); paintCats(true); }
    }
    function where() { var a = document.activeElement; if (!a || !a.closest) return ''; return a.closest('#catGrid') ? 'grid' : a.closest('#catList') ? 'cat' : a.id === 'catSearch' ? 'search' : ''; }

    return {
      render: function (view) {
        S = st(); M = null; drawn = null; index = null;
        view.innerHTML = '<div id="catRoot" class="catalog">' +
          '<aside class="col col-cats"><input id="catSearch" class="search cat-search" type="search" autocomplete="off" enterkeyhint="search" placeholder="' + esc(t(kind === 'movies' ? 'catalog.searchMovies' : 'catalog.searchSeries')) + '" value="' + esc(S.search || '') + '">' +
          '<div id="catList" class="cat-list"></div></aside>' +
          '<section class="col col-grid"><div class="grid-head"><h1>' + esc(t('nav.' + kind)) + '</h1><span id="catCount" class="grid-count"></span></div>' +
          '<div id="catGrid" class="grid"></div></section></div>';
        var input = $('catSearch');
        input.addEventListener('input', function () {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(function () { search(input.value); }, 300);
        });
        /* OK / Enter of the TV keyboard: search now, then go to the first result (the keyboard closes). */
        input.addEventListener('keydown', function (e) {
          if (Core.keyName(e) !== 'enter') return;
          e.preventDefault();
          clearTimeout(searchTimer);
          search(input.value, function () { if (active() && document.activeElement === input && S.items.length) { input.blur(); paintGrid(true, true); } });
        });
        S.cats = App.categoriesFor(kind);
        if (S.global) restoreSearch();
        else if (S.cat && S.cats.some(function (c) { return c.category_id === S.cat; })) {
          S.catIdx = S.cats.findIndex(function (c) { return c.category_id === S.cat; });
          paintCats(false);
          if (S.all.length && S.cat !== App.FAV) { filter(); paintGrid(true, true); }
          else { S.cat = ''; S.all = []; select(true); }
        } else { S.cat = ''; paintCats(true); paintGrid(false); }
        if (App.demo || App.api) {
          var epoch = App.epoch;
          App.categories(kind).then(function () {
            if (!active() || epoch !== App.epoch || M) return;
            S.cats = App.categoriesFor(kind);
            paintCats(!S.cat && !S.global && where() !== 'search');
          }, function (e) { if (active()) UI.error(e); });
        }
      },
      hints: function () { return [{ key: 'red', text: t('hint.moveUp') }, { key: 'green', text: t('hint.favorite') }]; },
      onKey: function (name) {
        if (M) return moveKey(name);
        var w = where();
        if (w === 'cat') {
          if (name === 'up') { if (S.catIdx > 0) { S.catIdx--; paintCats(true); } else Nav.focus($('catSearch')); return true; }
          if (name === 'down') { if (S.catIdx < S.cats.length - 1) { S.catIdx++; paintCats(true); } return true; }
          if (name === 'chup' || name === 'chdown') { S.catIdx = Core.clamp(S.catIdx + (name === 'chup' ? -CAT_ROWS : CAT_ROWS), 0, S.cats.length - 1); paintCats(true); return true; }
          if (name === 'right' || name === 'enter') { select(true); return true; }
          if (name === 'left') return true;
          if (name === 'red') { startMove('cat'); return true; }
          return false;
        }
        /* Search field, at the top of the category column: Down to the categories, Right to the results. */
        if (w === 'search') {
          if (name === 'down') { paintCats(true); return true; }
          if (name === 'right') { if (S.items.length) paintGrid(true); return true; }
          return false;
        }
        if (w !== 'grid') return false;
        var col = S.idx % COLS, row = Math.floor((S.idx % PAGE) / COLS), next = S.idx;
        if (name === 'left') { if (col === 0) { paintCats(true); return true; } next--; }
        else if (name === 'right') { if (S.idx + 1 >= S.items.length) return true; next++; }
        else if (name === 'up') { if (row === 0 && Math.floor(S.idx / PAGE) === 0) { Nav.focus($('catSearch')); return true; } next -= COLS; }
        else if (name === 'down') { next += COLS; if (next >= S.items.length) { next = S.items.length - 1; if (Math.floor(next / PAGE) === Math.floor(S.idx / PAGE) && Math.floor((next % PAGE) / COLS) === row) return true; } }
        else if (name === 'chup') next -= PAGE;
        else if (name === 'chdown') next += PAGE;
        else if (name === 'enter') { open(); return true; }
        else if (name === 'red') { startMove('grid'); return true; }
        else if (name === 'green') { toggleFav(); return true; }
        else return false;
        next = Core.clamp(next, 0, S.items.length - 1);
        if (next !== S.idx) { S.idx = next; paintGrid(true); }
        return true;
      },
      onPlayerClosed: function () { if (active()) paintGrid(true, true); },
      leave: function () { clearTimeout(searchTimer); if (M) { var m = M; M = null; restore(m); } }
    };
  }
  UI.register('movies', Catalog('movies'));
  UI.register('series', Catalog('series'));
}(window, document));
