/* Favorites and Continue watching. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, t = I18n.t, esc = Core.escapeHTML;
  var ROWS = 8;

  function $(id) { return document.getElementById(id); }
  function rowsWindow(idx, total) { return Core.clamp(idx - Math.floor(ROWS / 2), 0, Math.max(0, total - ROWS)); }

  /* ---------- Favorites ---------- */
  var KINDS = ['live', 'movies', 'series'], F = { kind: 'live', idx: 0 }, FM = null; /* FM: move mode {items, snapshot, index} */
  function favItems() { return FM ? FM.items : App.favoriteItems(F.kind); }
  function paintFavKinds(focus) {
    var host = $('favKinds');
    host.innerHTML = KINDS.map(function (k) {
      return '<button class="list-row focusable' + (k === F.kind ? ' active' : '') + '" data-kind="' + k + '"><span class="row-main">' + esc(t('nav.' + k)) + '</span><small>' + Store.favorites(k).length + '</small></button>';
    }).join('');
    Array.prototype.forEach.call(host.querySelectorAll('[data-kind]'), function (b) {
      b.addEventListener('click', function () { F.kind = b.getAttribute('data-kind'); F.idx = 0; paintFavKinds(false); paintFavs(true); });
    });
    if (focus) Nav.focus(host.querySelector('.active'));
  }
  function paintFavs(focus) {
    var host = $('favList'), items = favItems();
    if (!items.length) { host.innerHTML = '<div class="empty">' + esc(t('favorites.empty')) + '</div>'; if (focus) paintFavKinds(true); return; }
    F.idx = Core.clamp(F.idx, 0, items.length - 1);
    var start = rowsWindow(F.idx, items.length), html = '';
    for (var i = start; i < Math.min(items.length, start + ROWS); i++) {
      var it = items[i], cat = App.categoryName(F.kind, it.category_id), moving = FM && i === F.idx;
      html += '<button class="list-row focusable' + (i === F.idx ? ' selected' : '') + (moving ? ' moving' : '') + '" data-i="' + i + '">' + (moving ? '<span class="move-mark">↕</span>' : '') + (F.kind === 'live' && it.num ? '<span class="ch-num">' + esc(it.num) + '</span>' : '') +
        '<span class="row-main">' + esc(App.displayName(it, F.kind)) + '</span>' + (cat ? '<small>' + esc(cat) + '</small>' : '') + '</button>';
    }
    host.innerHTML = html + (items.length > ROWS ? '<div class="list-pos">' + (F.idx + 1) + ' / ' + items.length + '</div>' : '');
    Array.prototype.forEach.call(host.querySelectorAll('[data-i]'), function (b) {
      b.addEventListener('click', function () { if (FM) { commitFavMove(); return; } F.idx = Number(b.getAttribute('data-i')); openFav(); });
      b.addEventListener('focus', function () { if (!FM) F.idx = Number(b.getAttribute('data-i')); });
    });
    if (focus) Nav.focus(host.querySelector('[data-i="' + F.idx + '"]'));
  }
  function openFav() {
    var items = favItems(), item = items[F.idx];
    if (!item) return;
    App.play(item, F.kind, { list: F.kind === 'live' ? items : null });
  }
  /* Move mode (RED): arrows move the favorite, OK/RED confirms, BACK cancels. */
  function startFavMove() {
    var items = favItems();
    if (!items[F.idx]) return;
    FM = { items: items, snapshot: items.slice(), index: F.idx };
    paintFavs(true);
    UI.moveHints(true);
    UI.toast(t('move.started'));
  }
  function moveFav(delta) {
    var to = Core.clamp(F.idx + delta, 0, FM.items.length - 1);
    if (to === F.idx) return;
    var x = FM.items.splice(F.idx, 1)[0];
    FM.items.splice(to, 0, x); F.idx = to;
    paintFavs(true);
  }
  function commitFavMove() {
    var ids = FM.items.map(Core.idOf);
    FM = null; UI.moveHints(false);
    UI.toast(Store.reorderFavorites(F.kind, ids) ? t('move.saved') : t('err.storage'));
    paintFavs(true);
  }
  function cancelFavMove() { F.idx = FM.index; FM = null; UI.moveHints(false); UI.toast(t('move.cancelled')); paintFavs(true); }

  UI.register('favorites', {
    render: function (view) {
      FM = null;
      view.innerHTML = '<div class="lists"><aside id="favKinds" class="col col-kinds"></aside><section class="col col-list"><h1>' + esc(t('nav.favorites')) + '</h1><div id="favList" class="rows"></div></section></div>';
      paintFavKinds(false);
      paintFavs(true);
    },
    hints: function () { return [{ key: 'red', text: t('hint.moveUp') }, { key: 'green', text: t('hint.removeFavorite') }]; },
    onKey: function (name) {
      if (FM) {
        if (name === 'up' || name === 'down') moveFav(name === 'up' ? -1 : 1);
        else if (name === 'chup' || name === 'chdown') moveFav(name === 'chup' ? -ROWS : ROWS);
        else if (name === 'enter' || name === 'red') commitFavMove();
        else if (name === 'back') cancelFavMove();
        return true;
      }
      var a = document.activeElement, inList = a && a.closest && a.closest('#favList'), items = favItems();
      if (!inList) { if (name === 'right' && items.length) { paintFavs(true); return true; } return false; }
      if (name === 'up') { if (F.idx > 0) { F.idx--; paintFavs(true); return true; } return false; }
      if (name === 'down') { if (F.idx < items.length - 1) { F.idx++; paintFavs(true); } return true; }
      if (name === 'left') { paintFavKinds(true); return true; }
      if (name === 'enter') { openFav(); return true; }
      if (name === 'red') { startFavMove(); return true; }
      if (name === 'green') { App.toggleFavorite(items[F.idx], F.kind); paintFavKinds(false); paintFavs(true); return true; }
      return false;
    },
    onPlayerClosed: function () { if ($('favList')) paintFavs(true); },
    leave: function () { if (FM) { FM = null; } }
  });

  /* ---------- Continue watching: preview of the selected title on the left; films first, then
     series (one row per series: its latest episode), then channels when enabled. ---------- */
  var H = { idx: 0 }, SECTION = { movies: 'nav.movies', episode: 'nav.series', live: 'nav.live' }, ORDER = { movies: 0, episode: 1, live: 2 };
  function historyItems() {
    var live = Store.getSettings().liveHistory, seen = Object.create(null);
    var all = Store.getState().recent.filter(function (x) {
      if (x.kind === 'live') return live;
      if (x.kind === 'series' || !(Store.getResume(x.kind + ':' + x.id) > 0)) return false;
      if (x.kind === 'episode' && x.series_id) { if (seen[x.series_id]) return false; seen[x.series_id] = true; }
      return true;
    });
    return Core.stableSort(all, function (a, b) { return ORDER[a.kind] - ORDER[b.kind]; });
  }
  function historyTitle(r) { return r.kind === 'episode' ? r.series_name || r.name : App.displayName(r, r.kind); }
  function paintPreview(r) {
    var el = $('historyPreview');
    if (!el) return;
    if (!r) { el.innerHTML = ''; return; }
    var poster = r.kind === 'episode' ? r.series_cover || r.cover : r.cover, url = App.api ? Core.imageURL(poster) : '';
    if (url && !App.api.acceptsContent(url)) url = '';
    var title = historyTitle(r), html = '<span class="poster-art' + (r.kind === 'episode' ? ' art-series' : '') + '">' + (url ? '<img class="img-fallback" src="' + esc(url) + '" alt="">' : '') + '<b>' + esc(title.charAt(0)) + '</b></span>' +
      '<h2 class="preview-title">' + esc(title) + '</h2>';
    if (r.kind === 'episode') html += '<div class="preview-sub">' + esc(t('series.seasonEpisode', { s: r.season || '', e: r.episode_num || '' }) + (r.series_name ? '  ·  ' + r.name : '')) + '</div>';
    if (r.kind === 'live') html += '<div class="preview-sub">' + esc(t('history.liveAt', { time: Core.clock(r.at) })) + '</div>';
    else {
      var pos = Store.getResume(r.kind + ':' + r.id), pct = r.duration ? Core.clamp(pos / r.duration * 100, 2, 100) : 0;
      html += (pct ? '<div class="preview-progress"><i style="width:' + pct.toFixed(0) + '%"></i></div>' : '') +
        '<div class="preview-time">' + esc(Core.formatTime(pos) + (r.duration ? ' / ' + Core.formatTime(r.duration) : '')) + '</div>';
    }
    el.innerHTML = html;
  }
  function liveItem(r) {
    var item = { stream_id: r.id, name: r.name, category_id: r.category_id, stream_icon: r.cover };
    if (App.api && App.api.type === 'm3u') { var known = App.api.lookup('live', r.id); if (known) item = Object.assign({}, known); }
    return item;
  }
  function asItem(r) {
    var item = { stream_id: r.id, name: r.name, category_id: r.category_id, container_extension: r.container_extension, parent_series_id: r.series_id, season: r.season, episode_num: r.episode_num, cover: r.cover,
      series_name: r.series_name, series_cover: r.series_cover };
    if (App.api && App.api.type === 'm3u') { var known = App.api.lookup('media', r.id); if (known) item = Object.assign({}, known, item); }
    return item;
  }
  function paintHistory(focus) {
    var host = $('historyList'), items = historyItems();
    if (!items.length) { host.innerHTML = '<div class="empty">' + esc(t('history.empty')) + '</div>'; paintPreview(null); return; }
    H.idx = Core.clamp(H.idx, 0, items.length - 1);
    /* Rows and section titles share the window of ROWS lines. */
    var entries = [];
    items.forEach(function (r, i) { if (!i || items[i - 1].kind !== r.kind) entries.push({ head: SECTION[r.kind] }); entries.push({ i: i }); });
    var at = entries.findIndex(function (e) { return e.i === H.idx; });
    var start = Core.clamp(at - Math.floor(ROWS / 2), 0, Math.max(0, entries.length - ROWS)), html = '';
    entries.slice(start, start + ROWS).forEach(function (e) {
      if (e.head) { html += '<h2 class="list-head">' + esc(t(e.head)) + '</h2>'; return; }
      var i = e.i, r = items[i];
      if (r.kind === 'live') {
        html += '<button class="list-row focusable' + (i === H.idx ? ' selected' : '') + '" data-i="' + i + '"><span class="row-main">' + esc(App.displayName(r, 'live')) + '</span><small>' + esc(t('history.liveAt', { time: Core.clock(r.at) })) + '</small></button>';
        return;
      }
      var pos = Store.getResume(r.kind + ':' + r.id), pct = r.duration ? Core.clamp(pos / r.duration * 100, 2, 100) : 0;
      var label = historyTitle(r) + (r.kind === 'episode' && r.season ? '  ·  ' + t('series.seasonEpisode', { s: r.season, e: r.episode_num || '' }) : '');
      html += '<button class="list-row focusable' + (i === H.idx ? ' selected' : '') + '" data-i="' + i + '"><span class="row-main">' + esc(label) + '</span><small>' + esc(Core.formatTime(pos) + (r.duration ? ' / ' + Core.formatTime(r.duration) : '')) + '</small>' +
        (pct ? '<span class="row-progress"><i style="width:' + pct.toFixed(0) + '%"></i></span>' : '') + '</button>';
    });
    host.innerHTML = html + (items.length > ROWS ? '<div class="list-pos">' + (H.idx + 1) + ' / ' + items.length + '</div>' : '');
    Array.prototype.forEach.call(host.querySelectorAll('[data-i]'), function (b) {
      b.addEventListener('click', function () { H.idx = Number(b.getAttribute('data-i')); openHistory(); });
      b.addEventListener('focus', function () { H.idx = Number(b.getAttribute('data-i')); paintPreview(historyItems()[H.idx]); });
    });
    paintPreview(items[H.idx]);
    if (focus) Nav.focus(host.querySelector('[data-i="' + H.idx + '"]'));
  }
  function openHistory() {
    var all = historyItems(), r = all[H.idx];
    if (!r) return;
    if (r.kind === 'live') {
      var channels = all.filter(function (x) { return x.kind === 'live'; }).map(liveItem);
      App.play(liveItem(r), 'live', { list: channels });
      return;
    }
    var item = asItem(r);
    App.play(item, r.kind, {}).then(function (started) {
      /* Rebuild the episode queue in the background so "next episode" works. */
      if (!started || r.kind !== 'episode' || !r.series_id || App.demo || !App.api) return;
      App.api.getSeriesInfo(r.series_id, 'history').then(function (data) {
        var rows = [];
        Object.keys(data.episodes || {}).forEach(function (k) {
          (data.episodes[k] || []).forEach(function (e) {
            rows.push(Object.assign({}, e, { stream_id: String(e.id), name: e.title || e.name || '', parent_series_id: r.series_id, category_id: r.category_id, season: Number(e.season || k) || 1, episode_num: Number(e.episode_num) || 0 }));
          });
        });
        rows = Core.stableSort(rows, function (a, b) { return a.season - b.season || a.episode_num - b.episode_num; });
        if (UI.player.isOpen() && UI.player.item && Core.idOf(UI.player.item) === r.id) UI.player.queue = { scope: Store.scopeKey(), rows: rows };
      }, function () {});
    });
  }
  UI.register('history', {
    render: function (view) {
      view.innerHTML = '<div class="lists lists-history"><aside id="historyPreview" class="col col-preview"></aside><section class="col col-list"><h1>' + esc(t('nav.history')) + '</h1><div id="historyList" class="rows"></div></section></div>';
      paintHistory(true);
    },
    hints: function () { return [{ key: 'blue', text: t('hint.remove') }]; },
    onKey: function (name) {
      var items = historyItems(), a = document.activeElement;
      if (!a || !a.closest || !a.closest('#historyList')) return false;
      if (name === 'up') { if (H.idx > 0) { H.idx--; paintHistory(true); return true; } return false; }
      if (name === 'down') { if (H.idx < items.length - 1) { H.idx++; paintHistory(true); } return true; }
      if (name === 'enter') { openHistory(); return true; }
      /* BLUE: removal after a confirmation; for a series, all its episodes leave the list. */
      if (name === 'blue' && items[H.idx]) {
        var r = items[H.idx];
        UI.confirm({ title: t('history.removeTitle'), text: t('history.removeText', { name: historyTitle(r) }), ok: t('hint.remove'), danger: true }).then(function (yes) {
          if (!yes) return;
          if (r.kind === 'episode' && r.series_id) Store.getState().recent.filter(function (x) { return x.kind === 'episode' && x.series_id === r.series_id; }).forEach(function (x) { Store.removeRecent('episode', x.id); });
          else Store.removeRecent(r.kind, r.id);
          if (!$('historyList')) return;
          paintHistory(true);
          if (!historyItems().length) Nav.ensure();
        });
        return true;
      }
      return false;
    },
    onPlayerClosed: function () { if ($('historyList')) paintHistory(true); }
  });
}(window, document));
