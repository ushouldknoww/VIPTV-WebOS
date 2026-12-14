/* HTML5 playback engine. Each attempt owns a fresh <video> element and its handlers.
   Only one engine owns the decoder at a time (preview and full player included).
   Two ways to feed the <video>:
   - native: video.src = URL (HLS, MP4, MKV… decoded by the TV's media pipeline);
   - mse: live MPEG-TS read with fetch and converted to fragmented MP4 by mpegts.js
     (js/vendor/mpegts.min.js) through Media Source Extensions. A raw live TS stream (Xtream
     ".ts" output, most M3U channels) is not played reliably by video.src on webOS. */
(function (w) {
  'use strict';
  var Core = w.VIPTVCore, owner = null;
  /* mpegts.js logs to the console; errors reach the engine through its events. */
  try { if (w.mpegts && w.mpegts.LoggingControl) w.mpegts.LoggingControl.enableAll = false; } catch (_) {}

  function Engine(host, opt) {
    this.host = host; this.opt = opt || {}; this.generation = 0; this.video = null;
    this.stats = { attempts: 0, reconnects: 0, stalls: 0, startupMs: null, error: '', format: '', samples: [] };
    this.health = w.VIPTVHealth && !this.opt.preview ? new w.VIPTVHealth.Session() : null;
    this.state = 'idle'; this.round = 0; this.index = 0; this.retries = 0;
    this.position = Number(this.opt.resume) || 0; this.paused = false; this.duration = 0;
    this.blobs = []; this.prefsVideo = null;
  }
  /* Object URLs (loaded subtitles) owned by the current media element, revoked on release. */
  Engine.prototype.addBlob = function (url) { this.blobs.push(url); };
  /* Moves a running engine (the Live preview) into another host with new options: the full player
     takes over the same <video> element, so the channel does not reconnect. Event handlers read
     self.opt at call time, so the new callbacks apply immediately. */
  Engine.prototype.adopt = function (host, opt) {
    this.host = host;
    this.opt = opt || {};
    this.health = w.VIPTVHealth && !this.opt.preview ? new w.VIPTVHealth.Session() : null;
    if (this.health) this.health.transition(this.state);
    if (this.video) {
      host.insertBefore(this.video, host.firstChild);
      this.video.muted = !!this.opt.preview;
      if (this.opt.tracks) this.opt.tracks(this.video);
      /* Some browsers pause a <video> moved in the page: it goes on unless paused on purpose. */
      var v = this.video;
      if (!this.paused && v.paused) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (_) {} }
    }
    if (this.opt.state) this.opt.state(this.state);
    return this;
  };
  Engine.prototype.transition = function (state, message) {
    if (this.health) this.health.transition(state);
    this.state = state; this.stats.state = state;
    if (this.opt.state) this.opt.state(state);
    if (message !== undefined) this.notify(message);
  };
  Engine.prototype.offline = function () { return !!(w.navigator && w.navigator.onLine === false); };
  Engine.prototype.schedule = function (delay, state, message) {
    var self = this, token = self.generation;
    clearTimeout(self.timer);
    self.transition(state, message);
    self.timer = setTimeout(function () {
      if (token === self.generation && owner === self && !self.paused && !self.finished) self.attempt();
    }, delay);
  };
  Engine.prototype.release = function () {
    if (owner === this) owner = null;
    this.generation++;
    clearTimeout(this.timer); clearInterval(this.watch);
    var v = this.video;
    this.video = null; this.prefsVideo = null;
    if (v) {
      this.blobs.splice(0).forEach(function (url) { try { URL.revokeObjectURL(url); } catch (_) {} });
      var m = this.mse, clean = function () {
        if (m) { try { m.pause(); } catch (_) {} try { m.unload(); } catch (_) {} try { m.detachMediaElement(); } catch (_) {} try { m.destroy(); } catch (_) {} }
        try { v.pause(); v.removeAttribute('src'); while (v.firstChild) v.removeChild(v.firstChild); v.load(); } catch (_) {}
      };
      this.mse = null;
      if (v.parentNode) v.parentNode.removeChild(v);
      /* mpegts.js may be inside one of its own callbacks (an error being reported): it is torn
         down right after, not in the middle of it. */
      if (m) { try { v.pause(); } catch (_) {} setTimeout(clean, 0); } else clean();
    }
  };
  Engine.prototype.start = function (list) {
    var accept = this.opt.accept;
    this.list = (list || []).filter(function (x) { return x && Core.safeURL(x.url) && (!accept || accept(x.url)); });
    this.index = 0; this.retries = 0; this.round = 0; this.everPlayed = false; this.everPlayedAny = false; this.decodeFailed = false;
    this.paused = false; this.restorePaused = false; this.finished = false;
    this.codecRefused = ''; this.stats.codecs = '';
    this.attempt();
  };
  Engine.prototype.notify = function (msg) { if (this.opt.message) this.opt.message(msg); };
  Engine.prototype.currentTime = function () { return this.video && isFinite(this.video.currentTime) ? this.video.currentTime : this.position; };
  Engine.prototype.save = function (immediate) {
    if (!this.opt.live && this.video && isFinite(this.video.currentTime) && this.video.currentTime > 0) this.position = this.video.currentTime;
    if (!this.opt.live && this.opt.save && this.position > 0) this.opt.save(this.position, this.duration, immediate);
  };
  Engine.prototype.stop = function () { this.save(true); this.release(); this.finished = true; this.transition('stopped'); };
  Engine.prototype.suspend = function () {
    if (this.paused || this.finished) return;
    if (this.video && this.hasPlayed) this.restorePaused = !!this.video.paused;
    this.paused = true; this.save(true); this.release(); this.transition('suspended');
  };
  Engine.prototype.resume = function () {
    if (this.paused && !this.finished) {
      if (owner && owner !== this) { this.stop(); return; }
      this.paused = false; this.attempt();
    }
  };
  Engine.prototype.togglePause = function () {
    var v = this.video;
    if (!v) { if (this.finished) this.start(this.list); return; }
    if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause();
  };
  Engine.prototype.seekBy = function (delta) {
    var v = this.video;
    if (!v || this.opt.live || !isFinite(v.duration) || !v.duration) return false;
    try { v.currentTime = Core.clamp(v.currentTime + delta, 0, Math.max(0, v.duration - 0.5)); return true; } catch (_) { return false; }
  };
  Engine.prototype.attempt = function () {
    var self = this;
    self.release();
    if (self.paused || self.finished) return;
    if (owner && owner !== self) owner.stop();
    owner = self;
    self.hasPlayed = false;
    if (!self.list || !self.list.length) { self.finished = true; owner = null; self.transition('failed', 'unavailable'); return; }
    if (self.offline()) { self.schedule(2000, 'offline', 'offline'); return; }
    var candidate = self.list[self.index];
    if (!candidate) {
      if (self.codecRefused && !self.everPlayedAny && !self.decodeFailed) { self.finished = true; owner = null; self.transition('failed', 'codec'); return; }
      /* A live channel that never played because the TV cannot decode it stops with the decoder
         message instead of reconnecting for ever. */
      if (self.opt.live && !self.opt.preview && self.opt.continuous && !(self.decodeFailed && !self.everPlayedAny)) {
        self.index = 0; self.retries = 0; self.everPlayed = false; self.round++;
        self.schedule(Math.min(60000, 5000 * Math.pow(2, Math.min(4, self.round - 1))), 'retry-wait', 'cycle');
        return;
      }
      /* Every way failed: a video the TV cannot decode gets its own message (with the codec). */
      self.finished = true; owner = null; self.transition('failed', self.decodeFailed ? 'decoder' : 'unavailable');
      return;
    }
    var token = self.generation, v = document.createElement('video');
    self.video = v;
    v.controls = false; v.muted = !!self.opt.preview; v.setAttribute('playsinline', ''); v.autoplay = !self.restorePaused;
    v.setAttribute('preload', 'auto');
    self.host.insertBefore(v, self.host.firstChild);
    var started = Date.now(), progress = started, last = -1, playing = false, failed = false, restored = false, savedAt = Date.now(), blocked = false, stableSince = 0, loaded = 0;
    self.stats.attempts++;
    self.stats.format = (/^[a-z0-9]{1,8}$/i.test(candidate.format || '') ? candidate.format : '') || (candidate.url.match(/\.([a-z0-9]+)(?:[?#]|$)/i) || [0, '?'])[1];
    self.stats.engine = candidate.engine === 'mse' ? 'mse' : 'native';
    self.stats.error = '';
    function valid() { return self.generation === token && !failed; }
    function fail(reason) {
      if (!valid()) return;
      failed = true; self.stats.error = reason;
      /* MEDIA_ERR_DECODE: the TV received the stream but cannot decode it. */
      if (/^media error 3/.test(reason)) self.decodeFailed = true;
      if (!self.opt.live && self.hasPlayed && v.paused && !blocked) self.restorePaused = true;
      self.save(); self.release(); owner = self;
      if (self.offline()) { self.schedule(2000, 'offline', 'offline'); return; }
      if (self.everPlayed && self.retries < (self.opt.preview ? 0 : 2)) { self.retries++; self.stats.reconnects++; }
      else { self.index++; self.retries = 0; self.everPlayed = false; }
      self.schedule(self.opt.preview ? 250 : Math.min(6400, 800 * Math.pow(2, Math.max(0, self.retries - 1))), 'retry-wait', 'reconnecting');
    }
    function play() {
      try {
        var p = v.play();
        if (p && p.catch) p.catch(function (e) {
          if (!valid()) return;
          if (e && e.name === 'NotAllowedError') { blocked = true; clearTimeout(self.timer); self.transition('awaiting-play', 'pressPlay'); }
          else if (!e || e.name !== 'AbortError') fail('play');
        });
      } catch (_) { fail('play'); }
    }
    v.addEventListener('loadedmetadata', function () {
      if (!valid()) return;
      if (isFinite(v.duration)) self.duration = v.duration;
      if (!restored && !self.opt.live && self.position > 0 && isFinite(v.duration)) {
        restored = true;
        try { v.currentTime = Math.min(self.position, Math.max(0, v.duration - 1)); } catch (_) {}
      }
      if (self.restorePaused) { clearTimeout(self.timer); self.restorePaused = false; self.hasPlayed = true; self.transition('paused', ''); }
      if (self.opt.tracks) self.opt.tracks(v);
    });
    v.addEventListener('durationchange', function () { if (valid() && isFinite(v.duration)) self.duration = v.duration; });
    v.addEventListener('playing', function () {
      if (!valid()) return;
      blocked = false;
      if (!playing) self.stats.startupMs = Date.now() - started;
      playing = true; self.hasPlayed = true; self.everPlayed = true; self.everPlayedAny = true; progress = Date.now(); stableSince = progress;
      /* A channel whose codec MSE refused does not change the way the other channels start. */
      if (self.opt.live && self.opt.worked && !self.codecRefused) self.opt.worked(candidate);
      clearTimeout(self.timer);
      self.transition('playing', '');
      if (self.opt.tracks) self.opt.tracks(v);
    });
    /* Only 'waiting' means the playhead stopped for lack of data. 'stalled' just reports that the
       download paused for ~3 s, which happens constantly with a full buffer: it is not an interruption
       (a real stall is still caught by the watchdog below). */
    v.addEventListener('waiting', function () {
      if (valid() && playing && !v.paused) { if (self.state !== 'buffering') self.stats.stalls++; stableSince = 0; self.transition('buffering', 'buffering'); }
    });
    v.addEventListener('timeupdate', function () {
      if (!valid()) return;
      if (v.currentTime !== last) {
        last = v.currentTime; progress = Date.now();
        if (playing && !v.paused) {
          if (!stableSince) stableSince = progress;
          if (self.state !== 'playing') self.transition('playing', '');
          if (progress - stableSince >= 30000) { self.retries = 0; self.round = 0; }
        }
      }
      if (!self.opt.live && Date.now() - savedAt >= 30000) { savedAt = Date.now(); self.save(); }
      if (self.opt.time) self.opt.time(v.currentTime, v.duration);
    });
    v.addEventListener('pause', function () { if (valid() && self.hasPlayed) { stableSince = 0; self.transition('paused'); self.save(true); } });
    v.addEventListener('error', function () { fail('media error ' + (v.error ? v.error.code : '?')); });
    v.addEventListener('ended', function () {
      if (!valid()) return;
      if (self.opt.live) { fail('live ended'); return; }
      self.position = 0;
      if (self.opt.save) self.opt.save(0, self.duration, true);
      self.release(); self.finished = true; self.transition('ended');
      if (self.opt.ended) self.opt.ended();
    });
    self.transition('connecting', 'connecting');
    /* Start: no picture within the limit is a failure, unless data is still arriving (a 4K film on
       a slow connection fills its buffer slowly but steadily): then the wait goes on, up to 2 minutes. */
    function bufferedEnd() { var end = 0; try { for (var i = 0; i < v.buffered.length; i++) end = Math.max(end, v.buffered.end(i)); } catch (_) {} return end; }
    function startupCheck() {
      if (!valid()) return;
      var end = bufferedEnd();
      if (end > loaded + 0.2 && Date.now() - started < 120000) { loaded = end; self.timer = setTimeout(startupCheck, 8000); return; }
      fail('startup timeout');
    }
    self.timer = setTimeout(startupCheck, self.opt.preview ? 12000 : 20000);
    self.watch = setInterval(function () {
      if (!valid()) return;
      if (self.offline()) { fail('offline'); return; }
      var ahead = 0;
      try {
        for (var i = 0; i < v.buffered.length; i++) {
          if (v.buffered.start(i) <= v.currentTime && v.buffered.end(i) >= v.currentTime) ahead = v.buffered.end(i) - v.currentTime;
        }
      } catch (_) {}
      self.stats.samples.push(Math.round(ahead * 10) / 10);
      if (self.stats.samples.length > 60) self.stats.samples.shift();
      self.stats.width = v.videoWidth; self.stats.height = v.videoHeight; self.stats.buffer = ahead;
      if (self.health) self.health.sample(ahead, self.state);
      /* A stall while data keeps arriving is a slow refill, not a dead stream. */
      var end = bufferedEnd();
      if (end > loaded + 0.2) { loaded = end; if (playing) progress = Date.now(); }
      if (playing && !v.paused && !v.seeking && !blocked && Date.now() - progress > 20000) fail('watchdog timeout');
      if (v.paused || v.seeking) progress = Date.now();
    }, 1000);
    if (candidate.engine === 'mse') {
      if (!Engine.mseSupported()) { setTimeout(function () { fail('mse unsupported'); }, 0); return; }
      try {
        var M = w.mpegts, mse = M.createPlayer({ type: 'mpegts', isLive: true, url: candidate.url }, {
          enableWorker: false, lazyLoad: false, enableStashBuffer: true, stashInitialSize: 384 * 1024,
          liveBufferLatencyChasing: false, autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 40, autoCleanupMinBackwardDuration: 20,
          fixAudioTimestampGap: true, reuseRedirectedURL: true
        });
        self.mse = mse;
        var refuse = function (names) {
          if (!valid()) return;
          self.codecRefused = names.join(', ');
          if (!self.stats.codecs) self.stats.codecs = self.codecRefused;
          if (self.opt.unsupported) self.opt.unsupported(self.codecRefused);
          fail('mse codec ' + self.codecRefused);
        };
        mse.on(M.Events.ERROR, function (type, detail, info) {
          var msg = String((info && info.msg) || '');
          /* "addSourceBuffer … The type provided ('video/mp4;codecs=hvc1…') is unsupported" */
          var codec = /addSourceBuffer[\s\S]*?codecs="?([\w.\-]+(?:,[\w.\-]+)*)/i.exec(msg);
          if (codec) { refuse(codec[1].split(',').map(codecName)); return; }
          fail('mse ' + type + (detail ? ' ' + detail : '') + (msg ? ': ' + msg.slice(0, 120) : ''));
        });
        /* Codecs read from the stream: one that Media Source Extensions cannot decode on this TV
           (often H.265/HEVC or Dolby audio) moves on to the next way at once instead of waiting
           for the startup timeout; the TV's own player may still decode it (HLS). */
        mse.on(M.Events.MEDIA_INFO, function (info) {
          if (!valid() || !info) return;
          self.stats.codecs = Engine.describeCodecs(info);
          var refused = Engine.unsupportedCodecs(info);
          if (refused.length) refuse(refused);
        });
        clearTimeout(self.timer);
        self.timer = setTimeout(function () { fail(self.stats.codecs ? 'startup timeout' : 'mse no data'); }, self.opt.preview ? 10000 : 15000);
        mse.attachMediaElement(v);
        mse.load();
      } catch (e) { setTimeout(function () { fail('mse ' + ((e && e.message) || 'error')); }, 0); return; }
      if (!self.restorePaused) play();
      return;
    }
    /* A raw TS stream for the TV's player: the type tells webOS which pipeline to use. */
    var tsType = candidate.format === 'ts' && v.canPlayType && v.canPlayType('video/mp2t');
    if (tsType) {
      var source = document.createElement('source');
      source.src = candidate.url; source.type = 'video/mp2t';
      source.addEventListener('error', function () { fail('media error (source)'); });
      v.appendChild(source);
    } else v.src = candidate.url;
    if (!self.restorePaused) play(); else v.load();
  };
  var CODEC_NAMES = [[/^avc/, 'H.264'], [/^(hvc|hev)/, 'H.265/HEVC'], [/^av01/, 'AV1'], [/^mp4a/, 'AAC'], [/^ac-3/, 'Dolby AC-3'], [/^ec-3/, 'Dolby E-AC-3'], [/^mp3/, 'MPEG audio'], [/^opus/i, 'Opus']];
  function codecName(c) {
    c = String(c || '');
    for (var i = 0; i < CODEC_NAMES.length; i++) if (CODEC_NAMES[i][0].test(c)) return CODEC_NAMES[i][1];
    return c;
  }
  Engine.codecName = codecName;
  Engine.describeCodecs = function (info) {
    var parts = [];
    if (info.hasVideo && info.videoCodec) parts.push(codecName(info.videoCodec) + (info.width ? ' ' + info.width + '×' + info.height : ''));
    if (info.hasAudio && info.audioCodec) parts.push(codecName(info.audioCodec));
    return parts.join(' · ');
  };
  /* Codecs of the stream that this TV's Media Source Extensions do not accept. */
  Engine.unsupportedCodecs = function (info) {
    var MS = w.MediaSource, out = [];
    if (!MS || !MS.isTypeSupported) return out;
    function ok(type) { try { return MS.isTypeSupported(type); } catch (_) { return false; } }
    if (info.hasVideo && info.videoCodec && !ok('video/mp4; codecs="' + info.videoCodec + '"')) out.push(codecName(info.videoCodec));
    if (info.hasAudio && info.audioCodec && !ok(info.audioCodec === 'mp3' ? 'audio/mpeg' : 'audio/mp4; codecs="' + info.audioCodec + '"')) out.push(codecName(info.audioCodec));
    return out;
  };
  /* MSE playback of live MPEG-TS needs mpegts.js and Media Source Extensions with H.264. */
  Engine.mseSupported = function () {
    var M = w.mpegts;
    try { return !!(M && M.isSupported && M.isSupported() && M.getFeatureList().mseLivePlayback); } catch (_) { return false; }
  };
  Engine.owner = function () { return owner; };
  w.VIPTVPlayer = Engine;
}(window));
