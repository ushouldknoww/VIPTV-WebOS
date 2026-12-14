/* Full-screen player with an auto-hiding on-screen display (OSD).
   Kinds: live (channel), movies, episode, replay (past programme from the Xtream archive). */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, Nav = window.VIPTVNav;
  var I18n = window.VIPTVI18n, App = window.VIPTVApp, Net = window.VIPTVNet, t = I18n.t, esc = Core.escapeHTML;
  var P = { engine: null, item: null, kind: null, active: false, programme: null };
  var osdTimer = 0, infoTimer = 0, numTimer = 0, numBuffer = '', nextTimer = 0, zapTimer = 0, epgTimer = 0, clockTimer = 0;
  var previousFocus = null, epgToken = 0, subPool = new Net.Pool(2);
  var ZAP_DELAY = 400, ASPECTS = ['contain', 'cover', 'fill'], WATCHED = 0.92;

  function $(id) { return document.getElementById(id); }
  function host() { return $('playerHost'); }
  /* OSD button: round icon; its name appears under it when it has the focus. */
  function button(id, icon, label, cls) {
    return '<button id="' + id + '" class="osd-btn focusable' + (cls ? ' ' + cls : '') + '" data-icon="' + icon + '"><i class="osd-ico ico-' + icon + '"></i><span class="osd-label">' + esc(label) + '</span></button>';
  }
  function setLabel(id, text, icon) {
    var b = $(id);
    if (!b) return;
    b.querySelector('.osd-label').textContent = text;
    if (icon) { b.setAttribute('data-icon', icon); b.querySelector('.osd-ico').className = 'osd-ico ico-' + icon; }
  }
  function seekable() { return P.kind !== 'live'; }
  function layout() {
    var live = P.kind === 'live', ep = P.kind === 'episode', replay = P.kind === 'replay';
    var main = (live ? button('pChDown', 'chdown', t('player.chDown')) : button('pBack30', 'rew', t('player.back30'))) +
      button('pPlay', 'pause', t('player.playPause'), 'osd-primary') +
      (live ? button('pChUp', 'chup', t('player.chUp')) : button('pFwd30', 'fwd', t('player.fwd30'))) +
      (ep ? button('pNext', 'next', t('player.nextEpisode')) : '');
    var side = button('pAudio', 'audio', t('player.audio')) + button('pSubs', 'subs', t('player.subtitles')) + button('pAspect', 'aspect', '') +
      button('pSleep', 'sleep', '') + button('pInfo', 'info', t('player.info')) +
      (ep || replay ? '' : button('pFav', 'fav', '')) + button('pClose', 'close', t('player.close'));
    return '<div class="player">' +
      '<div id="playerVideo" class="player-video"></div>' +
      '<div id="playerMsg" class="player-msg" hidden></div>' +
      '<div id="playerNum" class="player-num" hidden></div>' +
      '<button type="button" id="upNext" class="up-next" hidden><span class="up-next-label">' + esc(t('player.upNext')) + '</span><strong id="upNextTitle" class="up-next-title"></strong><span id="upNextMeta" class="up-next-meta"></span><span class="up-next-key">OK<i class="tri"></i></span></button>' +
      '<div id="playerOsd" class="osd">' +
        '<div class="osd-top">' +
          '<div class="osd-heading"><span id="osdNum" class="osd-num"></span><div class="osd-titles"><strong id="osdTitle" class="osd-title"></strong><span id="osdSub" class="osd-sub"></span></div></div>' +
          '<div class="osd-status"><span id="osdState" class="osd-chip"></span><span id="osdSleep" class="osd-chip"></span><span id="osdClock" class="osd-clock"></span></div>' +
        '</div>' +
        '<div class="osd-bottom">' +
          (live ? '<div id="osdEpg" class="osd-epg"></div>' :
            '<div class="osd-progress"><span id="osdPos" class="osd-time">0:00</span>' +
              '<div id="osdSeek" class="osd-seek focusable" tabindex="0" role="slider"><div class="osd-track"><i id="osdBuf" class="osd-buf"></i><i id="osdBar" class="osd-played"></i></div>' +
              '<b id="osdThumb" class="osd-thumb"></b><span id="osdBubble" class="osd-bubble"></span></div>' +
            '<span id="osdDur" class="osd-time osd-time-end">--:--</span></div>') +
          '<div class="osd-controls" data-nav-group="osd"><div class="osd-main">' + main + '</div><div class="osd-side">' + side + '</div></div>' +
        '</div>' +
      '</div>' +
      '<div id="playerInfo" class="player-info" hidden><pre id="playerInfoText"></pre><div id="playerBars" class="buffer-bars"></div></div>' +
    '</div>';
  }
  function message(text) {
    var el = $('playerMsg');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }
  function stateMessage(key) {
    if (!key) { message(''); return; }
    /* MSE refused the codec of a live channel and no other way worked. */
    if (key === 'codec') { message(t('player.msg.codec', { codec: (P.engine && (P.engine.codecRefused || P.engine.stats.codecs)) || '?' })); return; }
    if (key !== 'decoder') { message(t('player.msg.' + key)); return; }
    /* webOS does not tell the app what the decoder supports: the message names what is known of the
       stream (codecs read by mpegts.js, else the picture size or the format). */
    var stats = (P.engine && P.engine.stats) || {};
    message(t('player.msg.decoder', { codec: stats.codecs || (stats.width ? stats.width + '×' + stats.height : String(stats.format || '?').toUpperCase()) }));
  }
  function paintTitle() {
    var item = P.item;
    if (!item || !$('osdTitle')) return;
    if (P.kind === 'replay') {
      var prog = P.programme || {};
      $('osdTitle').textContent = prog.title || t('replay.title', { name: App.displayName(item, 'live') });
      $('osdSub').textContent = t('replay.title', { name: App.displayName(item, 'live') }) + (prog.start ? '  ·  ' + Core.clock(prog.start) + '–' + Core.clock(prog.end) : '');
      $('osdNum').textContent = '';
    } else {
      $('osdTitle').textContent = App.displayName(item, P.kind);
      $('osdSub').textContent = P.kind === 'episode' ? [item.series_name || '', item.season ? t('series.seasonEpisode', { s: item.season, e: item.episode_num || '' }) : ''].filter(Boolean).join('  ·  ') : '';
      $('osdNum').textContent = P.kind === 'live' && item.num ? item.num : '';
    }
    $('osdNum').hidden = !$('osdNum').textContent;
    paintClock();
    if ($('pFav')) { var on = Store.isFavorite(P.kind, Core.idOf(item)); setLabel('pFav', on ? t('player.unfavorite') : t('player.favorite'), on ? 'fav-on' : 'fav'); }
    paintAspect(); paintSleep();
  }
  function paintClock() { var c = $('osdClock'); if (c) c.textContent = Core.clock(Date.now()); }
  /* Live guide in the OSD: repainted whenever the OSD is shown and when the current programme ends. */
  function paintEpg() {
    var el = $('osdEpg');
    clearTimeout(epgTimer);
    if (!el || !App.epg || !P.item) { if (el) el.textContent = ''; return; }
    var token = ++epgToken, item = P.item;
    App.epg.now(item, 'player-epg').then(function (rows) {
      if (token !== epgToken || !$('osdEpg')) return;
      var s = window.VIPTVGuide.Service.split(rows), html = '';
      if (s.current) {
        var pct = Core.clamp((Date.now() - s.current.start) / (s.current.end - s.current.start) * 100, 0, 100);
        html += '<div class="osd-now"><b>' + esc(t('live.now')) + '</b> ' + Core.clock(s.current.start) + '–' + Core.clock(s.current.end) + '  ' + esc(s.current.title) + '</div><div class="osd-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
        epgTimer = setTimeout(function () { if (token === epgToken) paintEpg(); }, Math.max(1000, Math.min(s.current.end - Date.now() + 1000, 600000)));
      } else html += '<div class="osd-now">' + esc(t('live.noGuide')) + '</div>';
      if (s.next[0]) html += '<div class="osd-next"><b>' + esc(t('live.next')) + '</b> ' + Core.clock(s.next[0].start) + '  ' + esc(s.next[0].title) + '</div>';
      el.innerHTML = html;
    }, function () {});
  }
  /* ---------- Progress bar: Left/Right move a cursor (faster when held), the jump happens when the
     keys stop for a moment or with OK; BACK cancels it. ---------- */
  var Scrub = { on: false, pos: 0, timer: 0, dir: 0, n: 0, last: 0 };
  /* "Up next": in the last seconds of an episode (60–150, Settings › Playback), a small card at the bottom right. With the OSD
     hidden OK plays the next episode; with the OSD open the card sits above the progress bar and
     is one of its buttons (Up from the bar reaches it). */
  /* Not on films: some providers list film sagas under Series, so a video of 75 minutes or more
     counts as a film even when it is opened as an episode. */
  var upNext = { item: null, dismissed: false }, FILM_S = 75 * 60;
  function paintUpNext() {
    var el = $('upNext');
    if (!el) return;
    var v = P.engine && P.engine.video, dur = mediaDuration(), left = dur ? dur - ((v && v.currentTime) || 0) : Infinity;
    var next = P.kind === 'episode' && !upNext.dismissed && !nextTimer && dur > 180 && dur < FILM_S && left <= (Store.getPreferences().upNext || 90) && left > 0 ? nextInQueue() : null;
    if (next !== upNext.item) {
      upNext.item = next;
      if (next) {
        $('upNextTitle').textContent = next.name || '';
        $('upNextMeta').textContent = next.season ? t('series.seasonEpisode', { s: next.season, e: next.episode_num || '' }) : '';
      }
    }
    var open = osdVisible();
    if (!next && document.activeElement === el) Nav.focus($('osdSeek') || $('pPlay'));
    el.hidden = !next;
    el.classList.toggle('above-osd', open);
    el.classList.toggle('focusable', open); // focusable only among the OSD buttons
  }
  function onTime() { paintUpNext(); time(); }
  function mediaDuration() { var v = P.engine && P.engine.video; return v && isFinite(v.duration) && v.duration > 0 ? v.duration : 0; }
  function time() {
    if (!$('osdPos') || !osdVisible()) return;
    var v = P.engine && P.engine.video, dur = mediaDuration(), pos = Scrub.on ? Scrub.pos : (v && v.currentTime) || 0;
    var pct = function (x) { return (dur ? Core.clamp(x / dur * 100, 0, 100) : 0).toFixed(2) + '%'; };
    $('osdPos').textContent = Core.formatTime(pos);
    $('osdDur').textContent = dur ? Core.formatTime(dur) : '--:--';
    $('osdBar').style.width = pct(pos);
    $('osdBuf').style.width = pct(((v && v.currentTime) || 0) + ((P.engine && P.engine.stats.buffer) || 0));
    $('osdThumb').style.left = pct(pos);
    var bubble = $('osdBubble');
    bubble.style.left = pct(pos);
    bubble.textContent = Scrub.on ? Core.formatTime(pos) : '';
    $('osdSeek').classList.toggle('scrubbing', Scrub.on);
  }
  function scrub(dir) {
    var v = P.engine && P.engine.video, dur = mediaDuration(), now = Date.now();
    if (!v || !dur) return;
    if (!Scrub.on) { Scrub.on = true; Scrub.pos = v.currentTime || 0; Scrub.n = 0; }
    else Scrub.n = dir === Scrub.dir && now - Scrub.last < 700 ? Scrub.n + 1 : 0;
    Scrub.dir = dir; Scrub.last = now;
    var step = Scrub.n < 3 ? 10 : Scrub.n < 8 ? 30 : Scrub.n < 16 ? 60 : Math.max(120, dur / 40);
    Scrub.pos = Core.clamp(Scrub.pos + dir * step, 0, Math.max(0, dur - 1));
    time();
    clearTimeout(Scrub.timer);
    Scrub.timer = setTimeout(commitScrub, 1200);
    scheduleHide();
  }
  function commitScrub() {
    clearTimeout(Scrub.timer);
    if (!Scrub.on) return false;
    Scrub.on = false;
    var v = P.engine && P.engine.video;
    if (v) P.engine.seekBy(Scrub.pos - (v.currentTime || 0));
    time();
    return true;
  }
  function cancelScrub() {
    clearTimeout(Scrub.timer);
    if (!Scrub.on) return false;
    Scrub.on = false; time();
    return true;
  }
  function stateLabel(state) {
    var el = $('osdState');
    if (el) { el.textContent = state === 'paused' ? t('player.paused') : state === 'buffering' ? t('player.msg.buffering') : ''; el.hidden = !el.textContent; }
    if ($('pPlay')) setLabel('pPlay', t('player.playPause'), state === 'paused' || state === 'ended' || state === 'failed' || state === 'awaiting-play' ? 'play' : 'pause');
  }

  /* ---------- OSD visibility ---------- */
  function osdVisible() { var o = $('playerOsd'); return !!o && !o.classList.contains('osd-hidden'); }
  /* focus: true = Play button, 'seek' = progress bar, false = keep the current focus. */
  function showOsd(focusPlay) {
    var o = $('playerOsd');
    if (!o) return;
    var wasHidden = o.classList.contains('osd-hidden');
    o.classList.remove('osd-hidden');
    paintClock();
    if (wasHidden && P.kind === 'live') paintEpg();
    if (wasHidden) time();
    paintUpNext();
    clearInterval(clockTimer);
    clockTimer = setInterval(function () { if (osdVisible()) { paintClock(); paintSleep(); } }, 15000);
    if (focusPlay === 'seek' && $('osdSeek')) Nav.focus($('osdSeek'));
    else if (focusPlay || !Nav.inLayer(document.activeElement)) Nav.focus($('pPlay'));
    scheduleHide();
  }
  function hideOsd() {
    var o = $('playerOsd');
    if (!o) return;
    var v = P.engine && P.engine.video;
    if ((v && v.paused && P.engine.state === 'paused') || !$('playerInfo').hidden || Scrub.on) { scheduleHide(); return; }
    o.classList.add('osd-hidden');
    clearInterval(clockTimer);
    paintUpNext();
    var holder = $('playerVideo');
    holder.setAttribute('tabindex', '-1');
    try { holder.focus(); } catch (_) {}
  }
  function scheduleHide() { clearTimeout(osdTimer); osdTimer = setTimeout(hideOsd, 5000); }

  /* ---------- Engine ---------- */
  function startEngine(candidates, resume, adopt) {
    var item = P.item, kind = P.kind, key = App.resumeKey(item, kind), scope = Store.scopeKey();
    if (P.engine && P.engine !== adopt) finishEngine();
    P.candidates = candidates;
    var opts = {
      live: kind === 'live', continuous: kind === 'live' && Store.getSettings().continuousReconnect === true, resume: resume,
      accept: function (url) { return App.api && App.api.acceptsStream(url); },
      save: kind === 'replay' ? null : function (sec, duration, immediate) {
        if (Store.scopeKey() !== scope) return;
        /* Watched to the end credits: the position is cleared, so it leaves "Continue watching",
           and the film or episode is marked as watched. */
        var done = duration > 0 && sec / duration >= WATCHED;
        Store.saveResume(key, done ? 0 : sec, immediate);
        if (done) Store.markWatched(key);
        if (duration) Store.setRecentDuration(kind, Core.idOf(item), duration);
      },
      message: function (k) { stateMessage(k); },
      state: function (s) { stateLabel(s); if (s === 'paused' || s === 'failed') showOsd(false); },
      time: onTime,
      tracks: function () { applyPreferences(P.engine); },
      ended: function () { onEnded(); },
      worked: kind === 'live' ? function (c) { App.liveWorked(c); } : null,
      unsupported: kind === 'live' ? function () { App.mseRefused(P.item); } : null
    };
    var engine = P.engine = adopt ? adopt.adopt($('playerVideo'), opts) : new window.VIPTVPlayer($('playerVideo'), opts);
    engine.storageScope = scope;
    if (kind === 'movies' || kind === 'episode' || (kind === 'live' && Store.getSettings().liveHistory)) Store.addRecent(item, kind);
    if (!adopt) engine.start(candidates);
  }
  function finishEngine() {
    var e = P.engine;
    if (!e) return;
    subPool.cancel();
    e.stop();
    App.lastStats = e.stats;
    if (e.health && window.VIPTVHealth) {
      var summary = e.health.summary();
      summary.format = e.stats.format; summary.startupMs = e.stats.startupMs;
      if (summary.observed > 0) window.VIPTVHealth.save(e.storageScope || Store.scopeKey(), summary);
    }
    P.engine = null;
  }
  /* Applies the family's preferred audio/subtitle language once per media element. */
  function applyPreferences(engine) {
    var v = engine && engine.video, prefs = Store.getPreferences();
    if (!v || engine.prefsVideo === v) return;
    var a = v.audioTracks, tt = v.textTracks, k;
    if (a && a.length && prefs.audioLanguage) {
      for (k = 0; k < a.length; k++) if (a[k].language && a[k].language.toLowerCase() === prefs.audioLanguage.toLowerCase()) break;
      if (k < a.length) for (var j = 0; j < a.length; j++) a[j].enabled = j === k;
    }
    if (tt && tt.length) {
      var first = firstMatch(tt, prefs.subtitleLanguage);
      for (k = 0; k < tt.length; k++) tt[k].mode = prefs.subtitlesEnabled && k === first ? 'showing' : 'disabled';
    }
    engine.prefsVideo = v;
  }
  function firstMatch(tracks, lang) { for (var i = 0; i < tracks.length; i++) if (!lang || tracks[i].language === lang) return i; return -1; }

  function nextInQueue() {
    var q = P.queue;
    if (!q || q.scope !== Store.scopeKey()) return null;
    var id = Core.idOf(P.item), i = q.rows.findIndex(function (x) { return Core.idOf(x) === id; });
    var next = i >= 0 ? q.rows[i + 1] : null;
    return next && !App.isRestricted(next, 'episode') ? next : null;
  }
  function playNext(next) {
    clearInterval(nextTimer); nextTimer = 0;
    upNext.item = null; upNext.dismissed = false;
    if ($('upNext')) $('upNext').hidden = true;
    if (!next) return;
    P.item = next;
    paintTitle();
    message('');
    /* An episode already started resumes from its saved position. */
    startEngine(App.mediaCandidates(next, 'episode'), Store.getResume(App.resumeKey(next, 'episode')));
    showOsd(true);
  }
  function onEnded() {
    if ($('upNext')) $('upNext').hidden = true;
    var next = P.kind === 'episode' ? nextInQueue() : null;
    if (!next || !Store.getPreferences().autoNext) { message(t('player.msg.ended')); showOsd(false); return; }
    var left = 8;
    message(t('player.nextIn', { n: left, title: next.name || '' }));
    clearInterval(nextTimer);
    nextTimer = setInterval(function () {
      left--;
      if (left <= 0) { playNext(next); return; }
      message(t('player.nextIn', { n: left, title: next.name || '' }));
    }, 1000);
  }

  /* ---------- Zapping: the channel banner changes at once, the stream starts after a short pause,
     so pressing CH+ five times opens one connection instead of five. ---------- */
  function zap(delta) {
    if (P.kind !== 'live') return;
    var next = App.zap(delta, P.item);
    if (next) selectChannel(next);
  }
  function selectChannel(item) {
    clearTimeout(zapTimer);
    if (P.engine) finishEngine();
    P.item = item;
    message('');
    paintTitle(); paintEpg();
    showOsd(false);
    zapTimer = setTimeout(function () { commitChannel(item); }, ZAP_DELAY);
  }
  function commitChannel(item) {
    if (!P.active || P.item !== item) return;
    App.checkParental(item, 'live').then(function (ok) {
      if (!P.active || P.item !== item) return;
      if (!ok) { message(t('item.protected')); return; }
      var c = App.liveCandidates(item, App.zapList);
      if (!c.length) { UI.toast(t('player.noStream')); return; }
      startEngine(c, 0);
    });
  }
  function numberKey(d) {
    numBuffer = (numBuffer + d).slice(-4);
    var el = $('playerNum');
    el.textContent = numBuffer; el.hidden = false;
    clearTimeout(numTimer);
    numTimer = setTimeout(function () {
      var item = App.byNumber(numBuffer);
      numBuffer = ''; el.hidden = true;
      if (item) selectChannel(item); else UI.toast(t('player.noChannelNumber'));
    }, 1500);
  }

  /* ---------- Audio, subtitles ---------- */
  function pickAudio() {
    var v = P.engine && P.engine.video, a = v && v.audioTracks;
    if (!a || !a.length) { UI.toast(t('player.audioUnavailable')); return; }
    var options = [], selected = 0;
    for (var i = 0; i < a.length; i++) { options.push({ value: i, label: a[i].label || a[i].language || t('player.track', { n: i + 1 }), detail: a[i].language || '' }); if (a[i].enabled) selected = i; }
    UI.pick({ title: t('player.audio'), options: options, selected: selected }).then(function (i) {
      if (i === null || !P.engine || P.engine.video !== v) return;
      for (var k = 0; k < a.length; k++) a[k].enabled = k === i;
      if (a[i].language) Store.savePreferences({ audioLanguage: a[i].language });
    });
  }
  function pickSubtitles() {
    var v = P.engine && P.engine.video;
    if (!v) return;
    var tt = v.textTracks || [], options = [{ value: -1, label: t('player.subsOff') }], selected = -1;
    for (var i = 0; i < tt.length; i++) { options.push({ value: i, label: tt[i].label || tt[i].language || t('player.track', { n: i + 1 }), detail: tt[i].language || '' }); if (tt[i].mode === 'showing') selected = i; }
    options.push({ value: 'url', label: t('player.subsUrl') });
    UI.pick({ title: t('player.subtitles'), options: options, selected: selected }).then(function (choice) {
      if (choice === null || !P.engine || P.engine.video !== v) return;
      if (choice === 'url') { loadSubtitles(v); return; }
      for (var k = 0; k < tt.length; k++) tt[k].mode = k === choice ? 'showing' : 'disabled';
      var chosen = tt[choice];
      Store.savePreferences({ subtitlesEnabled: !!chosen, subtitleLanguage: chosen && chosen.language || '' });
    });
  }
  /* SubRip (.srt) → WebVTT: header, '.' as millisecond separator, cue numbers kept as identifiers. */
  function srtToVtt(text) {
    return 'WEBVTT\n\n' + String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n')
      .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/^\s+/, '');
  }
  function toVtt(text) {
    var s = String(text || '');
    if (/^﻿?WEBVTT(?:\s|$)/.test(s)) return s;
    if (/^﻿?\s*\d+\s*\r?\n\s*\d{1,2}:\d{2}:\d{2},\d{3}\s*-->/.test(s)) return srtToVtt(s);
    return '';
  }
  P.toVtt = toVtt;
  function loadSubtitles(v) {
    UI.prompt({ title: t('player.subsUrl'), text: t('player.subsUrlText'), placeholder: 'https://…/subtitles.srt' }).then(function (url) {
      if (!url) return;
      if (!Core.safeURL(url) || !App.api.acceptsContent(url)) { UI.toast(t('player.subsInvalid')); return; }
      Net.request(url, { pool: subPool, tag: 'subs', timeout: 10000, max: 2 * 1024 * 1024, raw: true, policy: App.api.acceptsContent }).then(function (r) {
        var engine = P.engine;
        if (!engine || engine.video !== v) return;
        var vtt = toVtt(r.text);
        if (!vtt) { UI.toast(t('player.subsInvalid')); return; }
        /* A native player that adds subtitles to its own stream (not used on webOS). */
        if (v.addSubtitles) { if (!v.addSubtitles(vtt, t('player.subtitles'))) UI.toast(t('player.subsUnavailable')); return; }
        var track = document.createElement('track'), blob = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
        engine.addBlob(blob);
        track.kind = 'subtitles'; track.label = t('player.subtitles'); track.src = blob; track.default = true;
        track.addEventListener('load', function () { if (P.engine && P.engine.video === v) { for (var k = 0; k < v.textTracks.length; k++) v.textTracks[k].mode = v.textTracks[k] === track.track ? 'showing' : 'disabled'; } });
        track.addEventListener('error', function () { UI.toast(t('player.subsUnavailable')); });
        v.appendChild(track);
      }, function () { UI.toast(t('player.subsUnavailable')); });
    });
  }

  /* ---------- Picture format (Fit / Fill / Stretch), saved in the settings ---------- */
  function currentAspect() { var a = Store.getSettings().aspect; return ASPECTS.indexOf(a) >= 0 ? a : 'contain'; }
  function paintAspect() {
    var holder = $('playerVideo'), a = currentAspect(), b = $('pAspect');
    if (holder) holder.className = 'player-video' + (a === 'contain' ? '' : ' fit-' + a);
    if (b) setLabel('pAspect', t('player.aspect') + ': ' + t('aspect.' + a));
  }
  function cycleAspect() {
    var next = ASPECTS[(ASPECTS.indexOf(currentAspect()) + 1) % ASPECTS.length];
    Store.saveSettings({ aspect: next });
    paintAspect();
    UI.toast(t('player.aspect') + ': ' + t('aspect.' + next));
  }

  /* ---------- Sleep timer: app-wide, it keeps running when the player is closed. At expiry a
     60-second warning can cancel it; otherwise VIPTV closes. ---------- */
  var Sleep = { until: 0, timer: 0 };
  function sleepLeft() { return Sleep.until ? Math.max(0, Sleep.until - Date.now()) : 0; }
  function paintSleep() {
    var b = $('pSleep'), label = $('osdSleep'), left = sleepLeft();
    var text = left ? t('sleep.left', { n: Math.ceil(left / 60000) }) : '';
    if (b) setLabel('pSleep', t('player.sleep') + (left ? ': ' + Math.ceil(left / 60000) + ' min' : ''));
    if (label) { label.textContent = text; label.hidden = !text; }
  }
  function setSleep(minutes) {
    clearTimeout(Sleep.timer);
    Sleep.until = minutes ? Date.now() + minutes * 60000 : 0;
    if (minutes) Sleep.timer = setTimeout(sleepWarning, minutes * 60000);
    paintSleep();
    UI.toast(minutes ? t('sleep.set', { n: minutes }) : t('sleep.cancelled'));
  }
  function pickSleep() {
    var options = [{ value: 0, label: t('sleep.off') }].concat([15, 30, 45, 60, 90, 120].map(function (m) { return { value: m, label: m + ' min' }; }));
    var left = sleepLeft();
    UI.pick({ title: t('sleep.title'), text: left ? t('sleep.left', { n: Math.ceil(left / 60000) }) : '', options: options, selected: left ? -1 : 0 }).then(function (m) {
      if (m === null || m === undefined) return;
      setSleep(m);
    });
  }
  function sleepWarning() {
    Sleep.timer = 0;
    var left = 60, tick = 0;
    UI.dialog({ title: t('sleep.warnTitle'), text: t('sleep.warnText', { n: left }), buttons: [{ label: t('sleep.keep'), value: 'keep', primary: true }],
      onOpen: function (d) {
        tick = setInterval(function () {
          left--;
          var p = d.el.querySelector('.vp-dialog-text');
          if (p) p.textContent = t('sleep.warnText', { n: left });
          if (left <= 0) { clearInterval(tick); d.close('exit'); }
        }, 1000);
      } }).then(function (v) {
      clearInterval(tick);
      Sleep.until = 0;
      paintSleep();
      if (v === 'exit') { UI.closeDialogs(); P.close(); UI.exitApp(); }
      else UI.toast(t('sleep.cancelled'));
    });
  }
  P.sleepLeft = sleepLeft;
  P.setSleep = setSleep;

  function toggleInfo() {
    var panel = $('playerInfo');
    panel.hidden = !panel.hidden;
    clearInterval(infoTimer);
    if (!panel.hidden) { paintInfo(); infoTimer = setInterval(paintInfo, 1000); }
  }
  function paintInfo() {
    var e = P.engine, el = $('playerInfoText');
    if (!e || !el) return;
    var s = e.stats;
    var lines = [t('health.state') + ': ' + t('health.st.' + (e.state || 'idle')),
      t('health.format') + ': ' + (s.format || '—') + (s.engine === 'mse' ? ' (MSE)' : '') + '  ·  ' + (s.width || 0) + '×' + (s.height || 0),
      t('health.codecs') + ': ' + (s.codecs || '—'),
      t('health.startup') + ': ' + (s.startupMs == null ? '—' : s.startupMs + ' ms'),
      t('health.buffer') + ': ' + (s.buffer || 0).toFixed(1) + ' s  ·  ' + t('health.stalls') + ': ' + s.stalls,
      t('health.attempts') + ': ' + s.attempts + '  ·  ' + t('health.reconnects') + ': ' + s.reconnects,
      t('health.lastError') + ': ' + (s.error || '—')];
    if (e.health && window.VIPTVHealthText) lines.push(window.VIPTVHealthText(e.health.summary()));
    el.textContent = lines.join('\n');
    var peak = Math.max(1, Math.max.apply(null, s.samples.concat([1])));
    $('playerBars').innerHTML = s.samples.map(function (x) { return '<i style="height:' + Math.max(2, Math.round(100 * x / peak)) + '%"></i>'; }).join('');
  }
  function toggleFavorite() {
    if (P.kind !== 'live' && P.kind !== 'movies') return;
    App.toggleFavorite(P.item, P.kind);
    paintTitle();
  }

  /* ---------- Open / close ---------- */
  /* opts: resume, queue (episodes), programme (replay), preview (Live preview engine to take over). */
  P.open = function (item, kind, candidates, opts) {
    opts = opts || {};
    var adopt = opts.preview && kind === 'live' ? opts.preview : null;
    /* On webOS the preview is not moved into the full player: Chromium 53 pauses a <video> moved in
       the page (the channel opened stopped), and the TV kept the picture prepared for the small
       rounded box, blurred at full screen. The full player opens its own <video>; the preview stops.
       VIPTV AndroidTV keeps the takeover (no gap). */
    if (adopt && !(window.VIPTVPlatform && window.VIPTVPlatform.android)) { adopt.stop(); adopt = null; }
    if (window.VIPTVLive) window.VIPTVLive.stopPreview();
    var h = host();
    if (!P.active) previousFocus = document.activeElement;
    if (P.active) { clearTimeout(zapTimer); finishEngine(); }
    P.active = true; P.item = item; P.kind = kind; P.queue = opts.queue || null; P.programme = opts.programme || null;
    upNext.item = null; upNext.dismissed = false;
    h.innerHTML = layout();
    h.setAttribute('aria-hidden', 'false');
    paintTitle();
    if (kind === 'live') paintEpg();
    var card = $('upNext');
    if (card) card.addEventListener('click', function () { if (upNext.item) playNext(upNext.item); });
    var bind = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', function () { scheduleHide(); fn(); }); };
    bind('pPlay', function () { if (P.engine) P.engine.togglePause(); });
    bind('pBack30', function () { if (P.engine) P.engine.seekBy(-30); });
    bind('pFwd30', function () { if (P.engine) P.engine.seekBy(30); });
    bind('pChDown', function () { zap(-1); });
    bind('pChUp', function () { zap(1); });
    bind('pNext', function () { var n = nextInQueue(); if (n) playNext(n); else UI.toast(t('player.noNext')); });
    bind('pAudio', pickAudio);
    bind('pSubs', pickSubtitles);
    bind('pAspect', cycleAspect);
    bind('pSleep', pickSleep);
    bind('pInfo', toggleInfo);
    bind('pFav', toggleFavorite);
    bind('pClose', P.close);
    var bar = $('osdSeek');
    if (bar) bar.addEventListener('click', function (e) {
      var r = bar.getBoundingClientRect(), dur = mediaDuration(), v = P.engine && P.engine.video;
      if (!dur || !v || !r.width) return;
      cancelScrub();
      P.engine.seekBy(Core.clamp((e.clientX - r.left) / r.width, 0, 1) * dur - (v.currentTime || 0));
      scheduleHide();
    });
    startEngine(candidates, opts.resume || 0, adopt);
    showOsd(true);
  };
  P.close = function () {
    if (!P.active) return;
    cancelScrub();
    clearTimeout(osdTimer); clearInterval(infoTimer); clearTimeout(numTimer); clearInterval(nextTimer); clearTimeout(zapTimer); clearTimeout(epgTimer); clearInterval(clockTimer);
    nextTimer = 0;
    epgToken++;
    finishEngine();
    var h = host();
    h.innerHTML = '';
    h.setAttribute('aria-hidden', 'true');
    P.active = false; P.item = null; P.kind = null; P.programme = null; numBuffer = '';
    if (UI.current && UI.current.view.onPlayerClosed) UI.current.view.onPlayerClosed();
    if (previousFocus && document.contains(previousFocus)) Nav.focus(previousFocus); else Nav.ensure();
  };
  P.isOpen = function () { return P.active; };

  P.onKey = function (name, e) {
    var live = P.kind === 'live', visible = osdVisible();
    var onBar = document.activeElement && document.activeElement.id === 'osdSeek';
    if (name === 'back') {
      if (cancelScrub()) { scheduleHide(); return true; }
      if (upNext.item && !visible) { upNext.dismissed = true; paintUpNext(); return true; }
      if (nextTimer) { clearInterval(nextTimer); nextTimer = 0; message(t('player.msg.ended')); return true; }
      if (!$('playerInfo').hidden) { toggleInfo(); return true; }
      if (visible) { hideOsd(); return true; }
      P.close(); return true;
    }
    if (name === 'stop') { P.close(); return true; }
    if (name === 'play' || name === 'pause' || name === 'playpause') {
      var v = P.engine && P.engine.video;
      if (v) { if (name === 'pause' || (name === 'playpause' && !v.paused)) v.pause(); else { var p = v.play(); if (p && p.catch) p.catch(function () {}); } }
      else if (P.engine) P.engine.togglePause();
      showOsd(false); return true;
    }
    if (name === 'rewind' || name === 'forward') { if (seekable() && P.engine) { P.engine.seekBy(name === 'rewind' ? -30 : 30); showOsd(false); } return true; }
    if (name === 'chup' || name === 'chdown') { zap(name === 'chup' ? 1 : -1); return true; }
    /* Digits: channel number (live) or jump to 0–90 % of the film or episode. */
    if (name === 'digit') {
      if (live) numberKey(Core.digitOf(e));
      else if (mediaDuration() && P.engine && P.engine.video) { cancelScrub(); P.engine.seekBy(mediaDuration() * Core.digitOf(e) / 10 - (P.engine.video.currentTime || 0)); showOsd(false); }
      return true;
    }
    if (name === 'green') { toggleFavorite(); return true; }
    if (name === 'info') { if (visible) toggleInfo(); else showOsd(true); return true; }
    if (!visible) {
      if (name === 'enter' && upNext.item) { playNext(upNext.item); return true; }
      if (live && (name === 'up' || name === 'down')) { zap(name === 'up' ? 1 : -1); return true; }
      if (seekable() && (name === 'left' || name === 'right') && mediaDuration()) { showOsd('seek'); scrub(name === 'left' ? -1 : 1); return true; }
      showOsd(true);
      return true;
    }
    scheduleHide();
    if (onBar) {
      if (name === 'left' || name === 'right') { scrub(name === 'left' ? -1 : 1); return true; }
      if (name === 'enter') { if (!commitScrub() && P.engine) P.engine.togglePause(); return true; }
      if (name === 'up') { if (upNext.item) Nav.focus($('upNext')); return true; }
      if (name === 'down') { commitScrub(); Nav.focus($('pPlay')); return true; }
    }
    if (['up', 'down', 'left', 'right'].indexOf(name) >= 0) { Nav.move(name); return true; }
    return false;
  };

  document.addEventListener('visibilitychange', function () {
    if (!P.engine) return;
    if (document.hidden) P.engine.suspend(); else P.engine.resume();
  });
  window.addEventListener('pagehide', function () { if (P.engine) P.engine.suspend(); });
  UI.player = P;
  window.VIPTVPlayerUI = P;
}(window, document));
