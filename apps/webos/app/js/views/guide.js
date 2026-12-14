/* TV guide: 8 channels × 3 hours. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, UI = window.VIPTVUI, App = window.VIPTVApp, I18n = window.VIPTVI18n, Nav = window.VIPTVNav;
  var t = I18n.t, esc = Core.escapeHTML, ROWS = 8, SPAN = 3 * 3600000, SLOT = 1800000;
  var G = null, token = 0;

  function $(id) { return document.getElementById(id); }
  function st() { return App.viewState.guide || (App.viewState.guide = { cat: '', page: 0, begin: 0, seen: 0, rows: [], data: Object.create(null) }); }
  function active() { return UI.current && UI.current.id === 'guide' && !UI.player.isOpen() && !!$('guideRoot'); }
  function now() { return Math.floor(Date.now() / SLOT) * SLOT; }

  function paintHead() {
    var cat = App.categoriesFor('live').filter(function (c) { return c.category_id === G.cat; })[0];
    $('guideCat').textContent = cat ? cat.category_name : t('guide.pickCategory');
    var labels = '';
    for (var k = 0; k < 6; k++) labels += '<span style="left:' + (k * 100 / 6).toFixed(3) + '%">' + Core.clock(G.begin + k * SLOT) + '</span>';
    $('guideTimes').innerHTML = labels;
    var day;
    try { day = new Date(G.begin).toLocaleDateString(I18n.locale(), { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { day = ''; }
    $('guideDay').textContent = Core.capitalize(day);
  }
  function paint(focusRow, focusWhere) {
    var host = $('guideGrid');
    if (!host) return;
    paintHead();
    if (!G.cat) { host.innerHTML = '<div class="empty">' + esc(t('guide.pickCategory')) + '</div>'; return; }
    if (!G.rows.length) { host.innerHTML = '<div class="empty">' + esc(t('guide.noChannels')) + '</div>'; return; }
    G.page = Core.clamp(G.page, 0, Math.ceil(G.rows.length / ROWS) - 1);
    var end = G.begin + SPAN, channels = G.rows.slice(G.page * ROWS, G.page * ROWS + ROWS), html = '', nowX = (Date.now() - G.begin) / SPAN * 100;
    channels.forEach(function (ch, r) {
      var entries = G.data[ch.stream_id], lane = '';
      if (!entries) lane = '<span class="lane-note">' + esc(t('guide.loading')) + '</span>';
      else {
        var t0 = Date.now();
        entries.forEach(function (e, j) {
          if (!(e.start < end && e.end > G.begin)) return;
          var left = Math.max(G.begin, e.start), right = Math.min(end, e.end), rec = App.api && App.api.canReplay(ch, e, t0);
          lane += '<button class="prog focusable' + (e.start <= t0 && e.end > t0 ? ' now' : e.end <= t0 ? ' past' : '') + (rec ? ' archive' : '') + '" data-row="' + r + '" data-p="' + j + '" style="left:' + ((left - G.begin) / SPAN * 100).toFixed(3) + '%;width:' + ((right - left) / SPAN * 100).toFixed(3) + '%"><span>' + esc(e.title || '—') + '</span><small>' + Core.clock(e.start) + '</small>' + (rec ? '<i class="rec">' + esc(t('replay.badge')) + '</i>' : '') + '</button>';
        });
        if (!lane) lane = '<span class="lane-note">' + esc(t('guide.noData')) + '</span>';
      }
      html += '<div class="guide-row"><button class="guide-ch focusable" data-row="' + r + '" data-ch="1"><span class="ch-num">' + esc(ch.num || '') + '</span><span>' + esc(App.displayName(ch, 'live')) + '</span></button>' +
        '<div class="guide-lane">' + lane + (nowX > 0 && nowX < 100 ? '<i class="now-line" style="left:' + nowX.toFixed(2) + '%"></i>' : '') + '</div></div>';
    });
    host.innerHTML = html + '<div class="list-pos">' + (G.page * ROWS + 1) + '–' + Math.min(G.rows.length, (G.page + 1) * ROWS) + ' / ' + G.rows.length + '</div>';
    Array.prototype.forEach.call(host.querySelectorAll('[data-row]'), function (b) {
      b.addEventListener('click', function () {
        var ch = channels[Number(b.getAttribute('data-row'))];
        if (!ch) return;
        if (b.hasAttribute('data-p')) card(ch, (G.data[ch.stream_id] || [])[Number(b.getAttribute('data-p'))]);
        else App.play(ch, 'live', { list: G.rows });
      });
    });
    if (focusRow != null) {
      var target = focusWhere === 'ch' ? host.querySelector('.guide-ch[data-row="' + focusRow + '"]') : (host.querySelector('.prog.now[data-row="' + focusRow + '"]') || host.querySelector('.prog[data-row="' + focusRow + '"]') || host.querySelector('.guide-ch[data-row="' + focusRow + '"]'));
      Nav.focus(target);
    }
  }
  function load(focusRow, focusWhere) {
    var my = ++token, channels = G.rows.slice(G.page * ROWS, G.page * ROWS + ROWS);
    paint(focusRow, focusWhere);
    if (!App.epg) { channels.forEach(function (c) { G.data[c.stream_id] = []; }); paint(focusRow, focusWhere); return; }
    var i = 0;
    function next() {
      if (my !== token || !active()) return;
      if (i >= channels.length) return;
      var ch = channels[i++];
      if (G.data[ch.stream_id]) { next(); return; }
      App.epg.day(ch, 'epg').then(function (rows) { G.data[ch.stream_id] = rows; }, function () { G.data[ch.stream_id] = []; }).then(function () {
        if (my !== token || !active()) return;
        var a = document.activeElement, row = a && a.getAttribute ? a.getAttribute('data-row') : null, where = a && a.getAttribute && a.getAttribute('data-ch') ? 'ch' : 'prog';
        paint(row != null ? Number(row) : focusRow, row != null ? where : focusWhere);
        next();
      });
    }
    next();
  }
  /* Programme card: title, time, description; watch live (on now), Replay (past, with archive). */
  function card(ch, e) {
    if (!e) { App.play(ch, 'live', { list: G.rows }); return; }
    var now = Date.now(), live = e.start <= now && e.end > now, rec = App.api && App.api.canReplay(ch, e, now), buttons = [];
    if (live) buttons.push({ label: t('guide.watchLive'), value: 'live', primary: true });
    if (rec) buttons.push({ label: t('guide.replay'), value: 'replay', primary: !live });
    if (!live && !rec) buttons.push({ label: t('guide.watchChannel'), value: 'live' });
    buttons.push({ label: t('common.close'), value: null });
    var day;
    try { day = new Date(e.start).toLocaleDateString(I18n.locale(), { weekday: 'long', day: 'numeric', month: 'long' }); } catch (x) { day = ''; }
    var status = live ? t('live.now') : e.end <= now ? t('guide.past') : t('guide.future');
    UI.dialog({ title: e.title || '—', wide: true, buttons: buttons,
      html: '<div class="prog-card-time">' + esc(App.displayName(ch, 'live') + '  ·  ' + Core.capitalize(day) + '  ·  ' + Core.clock(e.start) + '–' + Core.clock(e.end) + '  ·  ' + status) + '</div>' +
        '<p class="prog-card-desc">' + esc(e.description || t('guide.noDescription')) + '</p>' }).then(function (v) {
      if (v === 'live') App.play(ch, 'live', { list: G.rows });
      else if (v === 'replay') App.playReplay(ch, e);
    });
  }
  function selectCategory(id) {
    G.cat = id; G.page = 0; G.rows = []; G.data = Object.create(null);
    paint();
    var my = ++token;
    App.loadCategory('live', id).then(function (rows) {
      if (my !== token || !active()) return;
      G.rows = rows.filter(function (r) { return !App.isRestricted(r, 'live'); });
      load(0, 'prog');
    }, function (e) { if (active()) { UI.error(e); paint(); } });
  }
  function chooseCategory() {
    var cats = App.categoriesFor('live');
    UI.pick({ title: t('guide.category'), options: cats.map(function (c) { return { value: c.category_id, label: c.category_name }; }), selected: G.cat }).then(function (id) {
      if (id !== null && id !== undefined) selectCategory(id);
    });
  }
  function shift(ms) { G.begin += ms; paint(); var a = document.activeElement; load(a && a.getAttribute ? Number(a.getAttribute('data-row')) || 0 : 0, 'prog'); }

  UI.register('guide', {
    render: function (view) {
      G = st();
      /* Returning after a while: the guide starts again from the current half hour. */
      if (!G.begin || Date.now() - G.seen > 10 * 60000) G.begin = now();
      G.seen = Date.now();
      view.innerHTML = '<div id="guideRoot" class="guide">' +
        '<div class="guide-head" data-nav-group="guide-head"><button id="guideCat" class="btn focusable"></button><button id="guidePrev" class="btn focusable">' + esc(t('guide.prev')) + '</button>' +
        '<button id="guideNow" class="btn focusable">' + esc(t('guide.now')) + '</button><button id="guideNext" class="btn focusable">' + esc(t('guide.next')) + '</button><span id="guideDay" class="guide-day"></span></div>' +
        '<div class="guide-timeline"><span class="guide-corner"></span><div id="guideTimes" class="guide-times"></div></div>' +
        '<div id="guideGrid" class="guide-grid"></div></div>';
      $('guideCat').addEventListener('click', chooseCategory);
      $('guidePrev').addEventListener('click', function () { shift(-SPAN); });
      $('guideNext').addEventListener('click', function () { shift(SPAN); });
      $('guideNow').addEventListener('click', function () { G.begin = now(); paint(); load(0, 'prog'); });
      App.categories('live').then(function (cats) {
        if (!active()) return;
        if (!G.cat) {
          var preferred = App.viewState.live && App.viewState.live.cat;
          var first = cats.filter(function (c) { return !c.virtual; })[0];
          var pick = preferred && cats.some(function (c) { return c.category_id === preferred; }) ? preferred : (first || cats[0] || {}).category_id;
          if (pick) selectCategory(pick); else paint();
        } else if (!G.rows.length) selectCategory(G.cat);
        else load(0, 'prog');
      }, function (e) { if (active()) { UI.error(e); paint(); } });
      paint();
    },
    hints: function () { return [{ key: 'ch', text: t('hint.pages') }, { key: 'ff', text: t('hint.time') }]; },
    leave: function () { if (G) G.seen = Date.now(); },
    onKey: function (name) {
      var a = document.activeElement, row = a && a.getAttribute ? a.getAttribute('data-row') : null;
      if (name === 'rewind') { shift(-SPAN); return true; }
      if (name === 'forward') { shift(SPAN); return true; }
      var pages = Math.ceil(G.rows.length / ROWS);
      if (name === 'chup' && G.page > 0) { G.page--; load(0, 'prog'); return true; }
      if (name === 'chdown' && G.page < pages - 1) { G.page++; load(0, 'prog'); return true; }
      if (row === null) return false;
      row = Number(row);
      var where = a.getAttribute('data-ch') ? 'ch' : 'prog', onPage = Math.min(ROWS, G.rows.length - G.page * ROWS);
      if (name === 'down' && row === onPage - 1) { if (G.page < pages - 1) { G.page++; load(0, where); } return true; }
      if (name === 'up' && row === 0 && G.page > 0) { G.page--; load(ROWS - 1, where); return true; }
      if (name === 'right' && where === 'prog') {
        var sib = a.nextElementSibling;
        if (!sib || !sib.classList.contains('prog')) { shift(SPAN); return true; }
      }
      return false;
    }
  });
}(window, document));
