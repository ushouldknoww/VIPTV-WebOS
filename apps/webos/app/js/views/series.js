/* Series detail: header (poster, title, plot), season tabs, a row of episode cards. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, Mock = window.VIPTVMock, t = I18n.t, esc = Core.escapeHTML;
  var CARDS = 4, S = null;

  function $(id) { return document.getElementById(id); }
  function active() { return UI.current && UI.current.id === 'series-detail' && !UI.player.isOpen() && !!$('seriesRoot'); }

  /* Providers put the episode still in different fields; TMDB paths ("/abc.jpg") get the TMDB host. */
  function episodeImage(info, e) {
    var still = typeof info.still_path === 'string' && info.still_path.charAt(0) === '/' ? 'https://image.tmdb.org/t/p/w300' + info.still_path : info.still_path;
    var list = [info.movie_image, info.cover_big, info.cover, info.thumbnail, info.image, still, e.stream_icon, e.cover];
    for (var i = 0; i < list.length; i++) if (typeof list[i] === 'string' && list[i].trim()) return list[i].trim();
    return '';
  }
  function normalize(item, data) {
    var rows = [], episodes = data && data.episodes || {};
    Object.keys(episodes).forEach(function (k) {
      (episodes[k] || []).forEach(function (e) {
        if (!e || e.id == null) return;
        var info = Core.isObject(e.info) ? e.info : {};
        rows.push(Object.assign({}, e, {
          stream_id: String(e.id), parent_series_id: Core.idOf(item), season: Number(e.season || k) || 1,
          episode_num: Number(e.episode_num) || 0, name: e.title || e.name || t('series.episode', { n: e.episode_num || '' }),
          category_id: item.category_id || '', series_name: App.displayName(item, 'series'), series_cover: item.cover || item.stream_icon || '',
          plot: info.plot || '', duration_secs: Number(info.duration_secs) || 0, image: episodeImage(info, e),
          /* M3U episodes expose these through getters, which Object.assign does not copy. */
          url: e.url, stream_icon: e.stream_icon
        }));
      });
    });
    return Core.stableSort(rows, function (a, b) { return a.season - b.season || a.episode_num - b.episode_num; });
  }
  function seasons() {
    var seen = Object.create(null), out = [];
    S.rows.forEach(function (r) { if (!seen[r.season]) { seen[r.season] = true; out.push(r.season); } });
    return out;
  }
  function episodesOf(season) { return S.rows.filter(function (r) { return r.season === season; }); }

  function image(url) {
    var u = App.api ? Core.imageURL(url) : '';
    return u && App.api.acceptsContent(u) ? u : '';
  }
  function paintSeasons(focus) {
    var host = $('seasonList');
    if (!host) return;
    var list = seasons();
    host.innerHTML = list.map(function (s, i) {
      return '<button class="season-tab focusable' + (s === S.season ? ' active' : '') + '" data-si="' + i + '">' + esc(t('series.season', { n: s })) + '<small>' + episodesOf(s).length + '</small></button>';
    }).join('');
    Array.prototype.forEach.call(host.querySelectorAll('[data-si]'), function (b) {
      b.addEventListener('click', function () { S.season = list[Number(b.getAttribute('data-si'))]; S.idx = 0; paintSeasons(false); paintEpisodes(true); });
    });
    /* Many seasons: the row scrolls so the selected season stays in view. */
    var act = host.querySelector('.active');
    if (act) {
      var left = act.offsetLeft, right = left + act.offsetWidth, margin = 60;
      if (left - margin < host.scrollLeft) host.scrollLeft = Math.max(0, left - margin);
      else if (right + margin > host.scrollLeft + host.clientWidth) host.scrollLeft = right + margin - host.clientWidth;
    }
    host.classList.toggle('more-left', host.scrollLeft > 0);
    host.classList.toggle('more-right', host.scrollLeft + host.clientWidth < host.scrollWidth - 1);
    if (focus) Nav.focus(act || host.querySelector('[data-si]'));
    /* Magic Remote wheel: the season row scrolls sideways. */
    if (!host.wheelBound) {
      host.wheelBound = true;
      host.addEventListener('wheel', function (e) { e.preventDefault(); host.scrollLeft += (e.deltaY || e.deltaX) > 0 ? 300 : -300; paintSeasonsEdges(host); });
    }
  }
  function paintSeasonsEdges(host) {
    host.classList.toggle('more-left', host.scrollLeft > 0);
    host.classList.toggle('more-right', host.scrollLeft + host.clientWidth < host.scrollWidth - 1);
  }
  function card(e, i) {
    var restricted = App.isRestricted(e, 'episode'), resume = Store.getResume(App.resumeKey(e, 'episode'));
    var recent = Store.getState().recent.filter(function (r) { return r.kind === 'episode' && r.id === e.stream_id; })[0];
    var duration = recent && recent.duration || e.duration_secs, pct = resume && duration ? Core.clamp(resume / duration * 100, 2, 100) : 0;
    /* No still, or one that fails to load: the series backdrop or poster takes its place. */
    var alt = restricted ? '' : S.backdrop || S.cover || '', img = restricted ? '' : image(e.image || e.stream_icon) || alt, num = e.episode_num || i + 1;
    return '<button class="ep-card focusable' + (i === S.idx ? ' selected' : '') + '" data-ei="' + i + '"><span class="ep-inner">' +
      '<span class="ep-thumb"><b>' + esc(String(num)) + '</b>' + (img ? '<img class="img-fallback" src="' + esc(img) + '"' + (alt && alt !== img ? ' data-alt="' + esc(alt) + '"' : '') + ' alt="">' : '') +
        (pct ? '<span class="row-progress"><i style="width:' + pct.toFixed(0) + '%"></i></span>' : '') + '</span>' +
      '<span class="ep-meta"><span class="ep-num">' + esc(t('series.ep', { n: num })) + '</span>' + (duration ? '<span>' + Math.max(1, Math.round(duration / 60)) + ' min</span>' : '') +
        (resume ? '<span><i class="tri"></i>' + esc(Core.formatTime(resume)) + '</span>' : '') +
        (Store.isWatched(App.resumeKey(e, 'episode')) ? '<span class="watched">' + esc(t('item.watched')) + '</span>' : '') + '</span>' +
      '<span class="ep-title">' + esc(restricted ? t('item.protected') : e.name) + '</span>' +
      '<span class="ep-plot">' + esc(restricted ? '' : e.plot || '') + '</span></span></button>';
  }
  function paintEpisodes(focus) {
    var host = $('episodeList');
    if (!host) return;
    var eps = episodesOf(S.season);
    if (!eps.length) { host.innerHTML = '<div class="empty">' + esc(t('series.noEpisodes')) + '</div>'; return; }
    S.idx = Core.clamp(S.idx, 0, eps.length - 1);
    var start = Core.clamp(S.idx - 1, 0, Math.max(0, eps.length - CARDS)), html = '';
    for (var i = start; i < Math.min(eps.length, start + CARDS); i++) html += card(eps[i], i);
    host.innerHTML = '<div class="ep-row-cards">' + html + '</div>' +
      (start > 0 ? '<i class="ep-more ep-more-left"></i>' : '') + (start + CARDS < eps.length ? '<i class="ep-more ep-more-right"></i>' : '') +
      (eps.length > CARDS ? '<div class="list-pos">' + (S.idx + 1) + ' / ' + eps.length + '</div>' : '');
    Array.prototype.forEach.call(host.querySelectorAll('[data-ei]'), function (b) {
      b.addEventListener('click', function () { S.idx = Number(b.getAttribute('data-ei')); play(); });
      b.addEventListener('focus', function () { S.idx = Number(b.getAttribute('data-ei')); });
    });
    /* Magic Remote: the arrows at the sides show the previous/next episodes. */
    Array.prototype.forEach.call(host.querySelectorAll('.ep-more'), function (a) {
      a.addEventListener('click', function () { shiftEpisodes(a.classList.contains('ep-more-left') ? -CARDS : CARDS); });
    });
    if (focus) Nav.focus(host.querySelector('[data-ei="' + S.idx + '"]'));
  }
  function shiftEpisodes(n) {
    var eps = episodesOf(S.season);
    if (!eps.length) return;
    S.idx = Core.clamp(S.idx + n, 0, eps.length - 1);
    paintEpisodes(true);
  }
  function paintPlot() {
    var el = $('seriesPlot');
    if (el) el.textContent = S.plot || '';
  }
  function play() {
    var e = episodesOf(S.season)[S.idx];
    if (!e) return;
    App.play(e, 'episode', { queue: { scope: Store.scopeKey(), rows: S.rows } });
  }
  function where() { var a = document.activeElement; return a && a.closest ? (a.closest('#episodeList') ? 'ep' : a.closest('#seasonList') ? 'season' : '') : ''; }
  function showBackdrop() {
    var el = $('seriesBackdrop');
    if (!el || !S.backdrop) return;
    el.style.backgroundImage = 'url("' + S.backdrop.replace(/"/g, '%22') + '")';
    el.className = 'series-backdrop has-image';
  }
  function favLabel() { var b = $('seriesFav'); if (b) b.textContent = Store.isFavorite('series', S.id) ? t('player.unfavorite') : t('player.favorite'); }

  var View = {
    render: function (view, params) {
      var item = params.item;
      if (!S || S.id !== Core.idOf(item)) S = { id: Core.idOf(item), item: item, rows: [], season: 0, idx: 0, plot: '', loaded: false };
      var cover = App.api ? Core.imageURL(item.cover || item.stream_icon || '') : '';
      if (cover && !App.api.acceptsContent(cover)) cover = '';
      S.cover = cover;
      var name = App.displayName(item, 'series'), meta = [item.year || item.releaseDate || '', item.genre || '', item.rating ? '★ ' + item.rating : ''].filter(Boolean);
      view.innerHTML = '<div id="seriesRoot" class="series">' +
        '<div id="seriesBackdrop" class="series-backdrop"></div>' +
        '<header class="series-head"><span class="poster-art art-series">' + (cover ? '<img class="img-fallback" src="' + esc(cover) + '" alt="">' : '') + '<b>' + esc(name.charAt(0)) + '</b></span>' +
        '<div class="series-info"><h1>' + esc(name) + '</h1><div id="seriesMeta" class="series-meta">' + esc(meta.join('  ·  ')) + '</div><p id="seriesPlot" class="series-plot"></p>' +
        '<button id="seriesFav" class="btn focusable"></button></div></header>' +
        '<nav id="seasonList" class="season-tabs" data-nav-group="seasons"></nav>' +
        '<section id="episodeList" class="ep-strip"><div class="empty">' + esc(t('series.loading')) + '</div></section></div>';
      favLabel();
      $('seriesFav').addEventListener('click', function () { App.toggleFavorite(item, 'series'); favLabel(); });
      if (S.backdrop) showBackdrop();
      if (S.meta) $('seriesMeta').textContent = S.meta;
      if (S.loaded) { paintPlot(); paintSeasons(false); paintEpisodes(true); return; }
      var source = App.demo ? Promise.resolve(Mock.series(S.id)) : App.api.getSeriesInfo(item.series_id || item.id, 'detail');
      var my = S;
      source.then(function (data) {
        if (S !== my || !active()) return;
        S.rows = normalize(item, data); S.loaded = true;
        var info = data && Core.isObject(data.info) ? data.info : {};
        S.plot = info.plot || info.description || item.plot || '';
        var backdrop = Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path;
        S.backdrop = image(backdrop || '');
        S.meta = [String(info.releaseDate || info.releasedate || item.year || '').slice(0, 4), info.genre || item.genre || '', (info.rating || item.rating) ? '★ ' + (info.rating || item.rating) : ''].filter(Boolean).join('  ·  ');
        if (S.backdrop) showBackdrop();
        if (S.meta) $('seriesMeta').textContent = S.meta;
        paintPlot();
        var list = seasons();
        if (!S.rows.length) { $('episodeList').innerHTML = '<div class="empty">' + esc(t('series.noEpisodes')) + '</div>'; Nav.ensure(); return; }
        /* Start from the last episode watched, if any. */
        var last = Store.getState().recent.filter(function (r) { return r.kind === 'episode' && r.series_id === S.id; })[0];
        var found = last && S.rows.filter(function (r) { return r.stream_id === last.id; })[0];
        S.season = found ? found.season : list[0];
        S.idx = found ? episodesOf(found.season).indexOf(found) : 0;
        paintSeasons(false); paintEpisodes(true);
      }, function (e) {
        if (S !== my || !active()) return;
        var k = Core.errorKey(e);
        $('episodeList').innerHTML = '<div class="empty">' + esc(t('series.error') + ' ' + t(k.key, k.vars)) + '</div>';
        Nav.ensure('#seriesFav');
      });
    },
    hints: function () { return [{ key: 'green', text: t('hint.favoriteSeries') }]; },
    onKey: function (name) {
      var w = where();
      if (name === 'green') { App.toggleFavorite(S.item, 'series'); favLabel(); return true; }
      if (w === 'ep') {
        var eps = episodesOf(S.season);
        if (name === 'left') { if (S.idx > 0) { S.idx--; paintEpisodes(true); } return true; }
        if (name === 'right') { if (S.idx < eps.length - 1) { S.idx++; paintEpisodes(true); } return true; }
        if (name === 'chup' || name === 'chdown') { S.idx = Core.clamp(S.idx + (name === 'chup' ? -CARDS : CARDS), 0, eps.length - 1); paintEpisodes(true); return true; }
        if (name === 'up') { paintSeasons(true); return true; }
        if (name === 'down') return true;
        if (name === 'enter') { play(); return true; }
        return false;
      }
      /* Season tabs: Left/Right change the season at once, Down goes to its episodes. */
      if (w === 'season') {
        var list = seasons(), i = list.indexOf(S.season);
        if ((name === 'left' && i > 0) || (name === 'right' && i < list.length - 1)) { S.season = list[i + (name === 'left' ? -1 : 1)]; S.idx = 0; paintSeasons(true); paintEpisodes(false); return true; }
        if (name === 'left' || name === 'right') return true;
        if (name === 'down' || name === 'enter') { paintEpisodes(true); return true; }
        if (name === 'up') { Nav.focus($('seriesFav')); return true; }
        return false;
      }
      if (document.activeElement && document.activeElement.id === 'seriesFav' && name === 'down') { if (S.rows.length) paintSeasons(true); return true; }
      return false;
    },
    onPlayerClosed: function () { if (active()) paintEpisodes(true); }
  };
  UI.register('series-detail', View);
}(window, document));
