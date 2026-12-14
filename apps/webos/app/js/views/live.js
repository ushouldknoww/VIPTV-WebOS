/* Live TV: categories | channels | preview and programme guide. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, Guide = window.VIPTVGuide, t = I18n.t, esc = Core.escapeHTML;
  var CAT_ROWS = 9, CH_ROWS = 8, PREVIEW_DELAY = 1200;
  var S = null, previewEngine = null, previewTimer = 0, epgTimer = 0, token = 0, numBuffer = '', numTimer = 0;
  var M = null; /* move mode: { type: 'cat' | 'ch', snapshot, index } */
  var drawn = null; /* last channel window drawn: lets a focus move only switch the highlighted row */

  function state() { return App.viewState.live || (App.viewState.live = { cat: '', catIdx: 0, idx: 0, items: [], cats: [] }); }
  function $(id) { return document.getElementById(id); }
  function active() { return UI.current && UI.current.id === 'live' && !UI.player.isOpen() && !!$('liveRoot'); }

  /* ---------- Preview ---------- */
  function stopPreview() {
    clearTimeout(previewTimer);
    if (previewEngine) { previewEngine.stop(); previewEngine = null; }
    var note = $('liveNote');
    if (note) note.hidden = true;
  }
  /* The running preview of `item`, detached from this view so the player can take it over. */
  function takePreview(item) {
    clearTimeout(previewTimer);
    var e = previewEngine;
    previewEngine = null;
    note('');
    if (e && e.item === item && !e.finished && e.state !== 'failed') return e;
    if (e) e.stop();
    return null;
  }
  function note(key) { var n = $('liveNote'); if (n) { n.textContent = key ? t(key) : ''; n.hidden = !key; } }
  function startPreview(item) {
    if (!active() || document.hidden || M) return;
    if (App.demo || !App.api) { note('live.previewDemo'); return; }
    if (!Store.getSettings().preview) { note('live.previewOff'); return; }
    if (App.isRestricted(item, 'live')) { note('item.protected'); return; }
    var box = $('livePreview');
    var candidates = App.liveCandidates(item, S.items);
    previewEngine = new window.VIPTVPlayer(box, { preview: true, live: true, accept: App.api.acceptsStream, worked: App.liveWorked, unsupported: function () { App.mseRefused(item); },
      message: function (k) { note(k === 'connecting' ? 'live.previewLoading' : k === 'codec' || k === 'decoder' ? 'player.msg.unavailable' : k ? 'player.msg.' + k : ''); } });
    previewEngine.item = item;
    previewEngine.start(candidates);
  }
  function schedule() {
    stopPreview();
    clearTimeout(epgTimer);
    var item = S.items[S.idx];
    paintEpgLoading(item);
    if (!item || M) return;
    var my = ++token;
    /* Short debounce while scrolling quickly; preview after a longer pause. */
    epgTimer = setTimeout(function () {
      if (my !== token || !active()) return;
      if (App.isRestricted(item, 'live')) { paintEpg(item, []); return; }
      if (!App.epg) { paintEpg(item, []); return; }
      App.epg.now(item, 'epg').then(function (rows) { if (my === token && active()) paintEpg(item, rows); }, function () { if (my === token && active()) paintEpg(item, []); });
    }, 250);
    previewTimer = setTimeout(function () { if (my === token && active()) startPreview(item); }, PREVIEW_DELAY);
  }
  function paintEpgLoading(item) {
    var host = $('liveEpg');
    if (!host) return;
    host.innerHTML = item ? '<div class="epg-channel">' + esc(App.displayName(item, 'live')) + '</div><div class="epg-empty">' + esc(t('live.loadingGuide')) + '</div>' : '';
  }
  function paintEpg(item, rows) {
    var host = $('liveEpg');
    if (!host) return;
    var s = Guide.Service.split(rows || []), html = '<div class="epg-channel">' + esc(App.displayName(item, 'live')) + '</div>';
    html += '<div class="epg-label">' + esc(t('live.now')) + '</div>';
    if (s.current) {
      var pct = Core.clamp((Date.now() - s.current.start) / (s.current.end - s.current.start) * 100, 0, 100);
      html += '<div class="epg-now"><strong>' + esc(s.current.title || '—') + '</strong><span>' + Core.clock(s.current.start) + ' – ' + Core.clock(s.current.end) + '</span>' +
        '<div class="progress"><i style="width:' + pct.toFixed(1) + '%"></i></div>' + (s.current.description ? '<p>' + esc(s.current.description) + '</p>' : '') + '</div>';
    } else {
      var reason = App.epg && App.epg.xmlState === 'compressed' ? 'live.guideCompressed' : App.epg && App.epg.xmlState === 'loading' ? 'live.loadingGuide' : 'live.noGuide';
      html += '<div class="epg-empty">' + esc(t(reason)) + '</div>';
    }
    if (s.next.length) html += '<div class="epg-label">' + esc(t('live.next')) + '</div><ul class="epg-next">' + s.next.slice(0, 3).map(function (e) {
      return '<li><time>' + Core.clock(e.start) + '</time><span>' + esc(e.title || '—') + '</span></li>';
    }).join('') + '</ul>';
    host.innerHTML = html;
  }

  /* ---------- Columns ---------- */
  function windowStart(index, total, rows) { return Core.clamp(index - Math.floor(rows / 2) + 1, 0, Math.max(0, total - rows)); }
  function paintCats(focus) {
    var host = $('liveCats');
    if (!host) return;
    var cats = S.cats;
    if (!cats.length) { host.innerHTML = '<div class="empty">' + esc(t(App.demo || App.api ? 'live.noCats' : 'live.noSource')) + '</div>'; return; }
    S.catIdx = Core.clamp(S.catIdx, 0, cats.length - 1);
    var start = windowStart(S.catIdx, cats.length, CAT_ROWS), html = '';
    for (var i = start; i < Math.min(cats.length, start + CAT_ROWS); i++) {
      var c = cats[i], cached = c.virtual ? Store.favorites('live').length : (App.cache.live[c.category_id] || null);
      var count = c.virtual ? cached : (cached ? cached.length : null), moving = M && M.type === 'cat' && i === S.catIdx;
      html += '<button class="list-row cat-row focusable' + (c.category_id === S.cat ? ' active' : '') + (c.virtual ? ' is-virtual' : '') + (moving ? ' moving' : '') + '" data-ci="' + i + '">' +
        (moving ? '<span class="move-mark">↕</span>' : '') + '<span class="row-main">' + esc(c.category_name) + '</span>' +
        (count != null ? '<small>' + esc(I18n.plural('unit.channels', count)) + '</small>' : '') + '</button>';
    }
    host.innerHTML = html + (cats.length > CAT_ROWS ? '<div class="list-pos">' + (S.catIdx + 1) + ' / ' + cats.length + '</div>' : '');
    Array.prototype.forEach.call(host.querySelectorAll('[data-ci]'), function (b) {
      b.addEventListener('click', function () { if (M) return; S.catIdx = Number(b.getAttribute('data-ci')); selectCategory(true); });
      b.addEventListener('focus', function () { if (!M) S.catIdx = Number(b.getAttribute('data-ci')); });
    });
    if (focus) Nav.focus(host.querySelector('[data-ci="' + S.catIdx + '"]'));
  }
  function channelRow(it, i) {
    var restricted = App.isRestricted(it, 'live'), moving = M && M.type === 'ch' && i === S.idx;
    var logo = !restricted && App.api ? Core.safeURL(it.stream_icon) : '';
    if (logo && !App.api.acceptsContent(logo)) logo = '';
    return '<button class="list-row ch-row focusable' + (i === S.idx ? ' selected' : '') + (moving ? ' moving' : '') + '" data-i="' + i + '">' +
      '<span class="ch-logo">' + (logo ? '<img class="img-fallback" src="' + esc(logo) + '" alt="">' : '<b>' + esc((App.displayName(it, 'live') || '?').charAt(0)) + '</b>') + '</span>' +
      '<span class="ch-num">' + (moving ? '↕' : esc(it.num || '')) + '</span><span class="row-main">' + esc(App.displayName(it, 'live')) + '</span>' +
      (App.api && App.api.hasArchive(it) ? '<span class="rec">' + esc(t('replay.badge')) + '</span>' : '') +
      (Store.isFavorite('live', Core.idOf(it)) ? '<span class="heart">♥</span>' : '') + '</button>';
  }
  /* force: the content changed (new list, favorite, move). Otherwise, when the visible window is
     unchanged, only the highlighted row moves: no logo is recreated on each key press. */
  function paintChannels(focus, force) {
    var host = $('liveChannels');
    if (!host) return;
    var items = S.items;
    if (!S.cat) { drawn = null; host.innerHTML = '<div class="empty">' + esc(t('live.pick')) + '</div>'; return; }
    if (!items.length) { drawn = null; host.innerHTML = '<div class="empty">' + esc(t(S.cat === App.FAV ? 'live.noFavorites' : 'live.noChannels')) + '</div>'; return; }
    S.idx = Core.clamp(S.idx, 0, items.length - 1);
    var start = windowStart(S.idx, items.length, CH_ROWS);
    if (!force && !M && drawn && drawn.host === host && drawn.items === items && drawn.start === start && drawn.length === items.length) {
      var prev = host.querySelector('.ch-row.selected'), cur = host.querySelector('[data-i="' + S.idx + '"]');
      if (prev && prev !== cur) prev.classList.remove('selected');
      if (cur) cur.classList.add('selected');
      var pos = host.querySelector('.list-pos');
      if (pos) pos.textContent = (S.idx + 1) + ' / ' + items.length;
      if (focus && cur && document.activeElement !== cur) Nav.focus(cur);
      return;
    }
    var html = '';
    for (var i = start; i < Math.min(items.length, start + CH_ROWS); i++) html += channelRow(items[i], i);
    host.innerHTML = html + (items.length > CH_ROWS ? '<div class="list-pos">' + (S.idx + 1) + ' / ' + items.length + '</div>' : '');
    drawn = { host: host, items: items, start: start, length: items.length };
    Array.prototype.forEach.call(host.querySelectorAll('[data-i]'), function (b) {
      b.addEventListener('click', function () { if (M) { commitMove(); return; } S.idx = Number(b.getAttribute('data-i')); play(); });
      b.addEventListener('focus', function () { if (M) return; var i = Number(b.getAttribute('data-i')); if (i !== S.idx) { S.idx = i; paintChannels(false); schedule(); } });
    });
    if (focus) Nav.focus(host.querySelector('[data-i="' + S.idx + '"]'));
  }
  function selectCategory(focusChannels, thenId) {
    var c = S.cats[S.catIdx];
    if (!c) return;
    stopPreview();
    var same = c.category_id === S.cat && S.items.length;
    S.cat = c.category_id;
    if (!same) { S.idx = 0; S.items = []; }
    paintCats(false);
    if (same) { pickId(thenId); paintChannels(focusChannels, true); schedule(); return; }
    var host = $('liveChannels'), wanted = S.cat, epoch = App.epoch;
    drawn = null;
    host.innerHTML = '<div class="empty">' + esc(t('live.loadingChannels')) + '</div>';
    App.loadCategory('live', wanted).then(function (items) {
      if (!active() || S.cat !== wanted || epoch !== App.epoch) return;
      S.items = items;
      pickId(thenId);
      paintCats(false);
      paintChannels(!!focusChannels, true);
      schedule();
    }, function (e) {
      if (!active() || S.cat !== wanted) return;
      var k = Core.errorKey(e);
      host.innerHTML = '<div class="empty">' + esc(t(k.key, k.vars)) + '</div>';
      paintCats(true);
    });
  }
  function pickId(id) {
    if (!id) return;
    var i = S.items.findIndex(function (x) { return Core.idOf(x) === id; });
    if (i >= 0) S.idx = i;
  }
  function play() {
    var item = S.items[S.idx];
    if (!item) return;
    App.play(item, 'live', { list: S.items, preview: takePreview(item) });
  }
  function focusIn() { var a = document.activeElement; return a && a.closest ? (a.closest('#liveChannels') ? 'ch' : a.closest('#liveCats') ? 'cat' : '') : ''; }

  /* ---------- Move mode (RED): arrows move the item, OK or RED confirms, BACK cancels ---------- */
  function startMove(type) {
    if (type === 'ch') {
      if (!S.items[S.idx]) return;
      M = { type: 'ch', snapshot: S.items.slice(), index: S.idx };
      stopPreview(); token++; clearTimeout(epgTimer);
      paintChannels(true, true);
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
  function moveBy(delta) {
    if (M.type === 'ch') {
      var to = Core.clamp(S.idx + delta, 0, S.items.length - 1);
      if (to === S.idx) return;
      var item = S.items.splice(S.idx, 1)[0];
      S.items.splice(to, 0, item); S.idx = to;
      paintChannels(true, true);
    } else {
      var first = S.cats[0] && S.cats[0].virtual ? 1 : 0, dest = Core.clamp(S.catIdx + delta, first, S.cats.length - 1);
      if (dest === S.catIdx) return;
      var cat = S.cats.splice(S.catIdx, 1)[0];
      S.cats.splice(dest, 0, cat); S.catIdx = dest;
      paintCats(true);
    }
  }
  function endMove() { var m = M; M = null; UI.moveHints(false); return m; }
  function commitMove() {
    var m = endMove(), ok;
    if (m.type === 'ch') {
      var ids = S.items.map(Core.idOf);
      ok = S.cat === App.FAV ? Store.reorderFavorites('live', ids) : App.saveOrder('live', null, S.cat, ids);
      paintChannels(true, true); schedule();
    } else {
      ok = App.saveOrder('live', S.cats.filter(function (x) { return !x.virtual; }).map(function (x) { return x.category_id; }));
      var id = S.cats[S.catIdx].category_id;
      S.cats = App.categoriesFor('live');
      S.catIdx = Math.max(0, S.cats.findIndex(function (x) { return x.category_id === id; }));
      paintCats(true);
    }
    UI.toast(ok ? t('move.saved') : t('err.storage'));
  }
  function cancelMove() {
    var m = endMove();
    if (m.type === 'ch') { S.items = m.snapshot; S.idx = m.index; paintChannels(true, true); schedule(); }
    else { S.cats = m.snapshot; S.catIdx = m.index; paintCats(true); }
    UI.toast(t('move.cancelled'));
  }
  function moveKey(name) {
    var rows = M.type === 'ch' ? CH_ROWS : CAT_ROWS;
    if (name === 'up') moveBy(-1);
    else if (name === 'down') moveBy(1);
    else if (name === 'chup') moveBy(-rows);
    else if (name === 'chdown') moveBy(rows);
    else if (name === 'enter' || name === 'red') commitMove();
    else if (name === 'back') cancelMove();
    return true; /* every other key is ignored while moving */
  }

  /* ---------- Replay (GREEN): past programmes of a channel with an archive ---------- */
  function replay() {
    var item = S.items[S.idx];
    if (!item) return;
    if (!App.api || !App.api.hasArchive(item) || !App.epg) { UI.toast(t('replay.unavailable')); return; }
    UI.busy(t('replay.loading'));
    App.epg.day(item, 'epg').then(function (rows) {
      UI.busy('');
      var now = Date.now(), past = rows.filter(function (p) { return App.api.canReplay(item, p, now); }).reverse().slice(0, 300);
      if (!past.length) { UI.toast(t('replay.none')); return; }
      UI.pick({ title: t('replay.title', { name: App.displayName(item, 'live') }), wide: true, options: past.map(function (p, i) {
        var day;
        try { day = new Date(p.start).toLocaleDateString(I18n.locale(), { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { day = ''; }
        return { value: i, label: Core.clock(p.start) + '  ' + (p.title || '—'), detail: Core.capitalize(day) };
      }) }).then(function (i) {
        if (i === null || i === undefined || !past[i]) return;
        stopPreview();
        App.playReplay(item, past[i]);
      });
    }, function () { UI.busy(''); UI.toast(t('replay.none')); });
  }

  /* ---------- Channel number: by the channel's own number, never by position ---------- */
  function jumpToNumber(d) {
    numBuffer = (numBuffer + d).slice(-4);
    UI.toast(t('live.goTo', { n: numBuffer }));
    clearTimeout(numTimer);
    numTimer = setTimeout(function () {
      var n = numBuffer; numBuffer = '';
      var i = S.items.findIndex(function (x) { return String(x.num) === n; });
      if (i >= 0) { S.idx = i; paintChannels(true); schedule(); return; }
      var f = App.findNumber(n), ci = f && f.catId ? S.cats.findIndex(function (c) { return c.category_id === f.catId; }) : -1;
      if (ci < 0) { UI.toast(t('player.noChannelNumber')); return; }
      S.catIdx = ci;
      selectCategory(true, Core.idOf(f.item));
    }, 1200);
  }

  function toggleFavorite() {
    var item = S.items[S.idx];
    if (!item) return;
    if (App.toggleFavorite(item, 'live') === null) return;
    if (S.cat === App.FAV) { S.items = App.favoriteItems('live'); S.idx = Math.min(S.idx, S.items.length - 1); }
    paintCats(false);
    paintChannels(true, true);
    if (!S.items.length) paintCats(true);
  }

  var Live = {
    render: function (view) {
      S = state(); M = null; drawn = null;
      view.innerHTML = '<div id="liveRoot" class="live">' +
        '<aside id="liveCats" class="col col-cats"></aside>' +
        '<section id="liveChannels" class="col col-channels"></section>' +
        '<aside class="col col-side"><div class="preview"><div id="livePreview" class="preview-box"></div><div id="liveNote" class="preview-note" hidden></div></div><div id="liveEpg" class="epg-panel"></div></aside>' +
      '</div>';
      S.cats = App.categoriesFor('live');
      paintCats(!S.cat);
      if (S.cat) {
        var i = S.cats.findIndex(function (c) { return c.category_id === S.cat; });
        if (i >= 0) { S.catIdx = i; selectCategory(true); } else { S.cat = ''; S.items = []; paintCats(true); }
      } else paintChannels(false);
      if (App.demo || App.api) {
        var epoch = App.epoch;
        App.categories('live').then(function () {
          if (!active() || epoch !== App.epoch || M) return;
          var focusCats = focusIn() !== 'ch';
          S.cats = App.categoriesFor('live');
          paintCats(focusCats && !S.cat);
          if (!document.activeElement || document.activeElement === document.body) Nav.ensure();
        }, function (e) { if (active()) UI.error(e); });
        if (App.api && App.epg && App.epg.useXMLTV()) App.epg.loadXMLTV().then(function () { if (active() && !M && S.items[S.idx]) schedule(); });
      }
    },
    hints: function () {
      var h = [{ key: 'red', text: t('hint.moveUp') }, { key: 'green', text: t('hint.favorite') }];
      if (App.api && App.api.type === 'xtream') h.push({ key: 'yellow', text: t('hint.replay') });
      h.push({ key: 'num', text: t('hint.number') });
      return h;
    },
    onKey: function (name, e) {
      if (M) return moveKey(name);
      var where = focusIn();
      if (!where) return false;
      if (where === 'cat') {
        if (name === 'up') { if (S.catIdx > 0) { S.catIdx--; paintCats(true); return true; } return false; }
        if (name === 'down') { if (S.catIdx < S.cats.length - 1) { S.catIdx++; paintCats(true); } return true; }
        if (name === 'chup') { S.catIdx = Math.max(0, S.catIdx - CAT_ROWS); paintCats(true); return true; }
        if (name === 'chdown') { S.catIdx = Math.min(S.cats.length - 1, S.catIdx + CAT_ROWS); paintCats(true); return true; }
        if (name === 'right') {
          if (S.cats[S.catIdx] && S.cats[S.catIdx].category_id === S.cat && S.items.length) paintChannels(true, true); else selectCategory(true);
          return true;
        }
        if (name === 'left') return true;
        if (name === 'enter') { selectCategory(true); return true; }
        if (name === 'red') { startMove('cat'); return true; }
        return false;
      }
      if (name === 'up') { if (S.idx > 0) { S.idx--; paintChannels(true); schedule(); return true; } return false; }
      if (name === 'down') { if (S.idx < S.items.length - 1) { S.idx++; paintChannels(true); schedule(); } return true; }
      if (name === 'chup' || name === 'chdown') { S.idx = Core.clamp(S.idx + (name === 'chup' ? -CH_ROWS : CH_ROWS), 0, S.items.length - 1); paintChannels(true); schedule(); return true; }
      if (name === 'left') { paintCats(true); return true; }
      if (name === 'right') return true;
      if (name === 'enter') { play(); return true; }
      if (name === 'red') { startMove('ch'); return true; }
      if (name === 'green') { toggleFavorite(); return true; }
      if (name === 'yellow') { replay(); return true; }
      if (name === 'digit') { jumpToNumber(Core.digitOf(e)); return true; }
      return false;
    },
    onPlayerClosed: function () { if (active()) { paintChannels(true, true); schedule(); } },
    leave: function () {
      /* Leaving during a move (e.g. with the pointer) discards it, like BACK. */
      if (M) { var m = M; M = null; if (m.type === 'ch') { S.items = m.snapshot; S.idx = m.index; } else { S.cats = m.snapshot; S.catIdx = m.index; } }
      token++; stopPreview(); clearTimeout(epgTimer); clearTimeout(numTimer);
    }
  };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopPreview();
    else if (active() && S && !M && S.items[S.idx]) schedule();
  });
  UI.register('live', Live);
  window.VIPTVLive = { stopPreview: stopPreview };
}(window, document));
