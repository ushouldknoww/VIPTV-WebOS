/* Observed playback metrics (local only; no attribution of problems to the provider). */
(function (w) {
  'use strict';
  var KEY = 'viptv.health', DOWN = ['buffering', 'retry-wait', 'offline', 'connecting'], INTERRUPT = ['buffering', 'retry-wait', 'offline'];

  function Session(clock) {
    this.clock = clock || Date.now;
    this.start = this.last = this.clock();
    this.state = 'idle'; this.started = false;
    this.up = 0; this.down = 0; this.buffers = 0; this.count = 0;
    this.events = []; this.minutes = Object.create(null);
    this.interruptions = 0; this.recovered = 0; this.pending = false;
  }
  Session.prototype.account = function () {
    var now = this.clock(), from = this.last, delta = Math.max(0, now - from);
    var up = this.state === 'playing', down = DOWN.indexOf(this.state) >= 0;
    if (this.started && (up || down)) {
      if (up) this.up += delta; else this.down += delta;
      var begin = Math.max(from, now - 3600000);
      while (begin < now) {
        var key = Math.floor(begin / 60000), end = Math.min(now, (key + 1) * 60000);
        var m = this.minutes[key] || (this.minutes[key] = { up: 0, down: 0 });
        m[up ? 'up' : 'down'] += end - begin;
        begin = end;
      }
    }
    this.last = now;
    var cutoff = Math.floor(now / 60000) - 59, minutes = this.minutes;
    Object.keys(minutes).forEach(function (k) { if (Number(k) < cutoff) delete minutes[k]; });
  };
  Session.prototype.transition = function (state) {
    this.account();
    if (state === this.state) return;
    if (state === 'playing') { if (this.pending) { this.recovered++; this.pending = false; } this.started = true; }
    else if (this.started && !this.pending && INTERRUPT.indexOf(state) >= 0) { this.pending = true; this.interruptions++; }
    this.state = state;
    this.events.push({ at: this.clock(), state: state });
    if (this.events.length > 100) this.events.shift();
  };
  Session.prototype.sample = function (buffer, state) {
    this.account();
    if (state === 'playing' && isFinite(buffer)) { this.buffers += buffer; this.count++; }
  };
  Session.prototype.summary = function () {
    this.account();
    var total = this.up + this.down, available = total ? 100 * this.up / total : null;
    var mean = this.count ? this.buffers / this.count : null, rate = total ? this.interruptions * 3600000 / total : null;
    var score = total >= 60000 ? Math.round(Math.max(0, Math.min(100, available - Math.min(25, rate * 2)))) : null;
    return { at: this.clock(), availability: available, score: score, meanBuffer: mean, interruptions: this.interruptions,
      recovered: this.recovered, rate: rate, downtime: this.down, observed: total, minutes: this.minutes, events: this.events.slice(-20) };
  };

  function readAll() { try { var x = JSON.parse(w.localStorage.getItem(KEY) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (_) { return {}; } }
  function get(scope) { var x = readAll(); return Array.isArray(x[scope]) ? x[scope] : []; }
  function save(scope, summary) {
    try {
      var x = readAll();
      x[scope] = [summary].concat(x[scope] || []).slice(0, 20);
      var keys = Object.keys(x);
      while (keys.length > 12) delete x[keys.shift()];
      var raw = JSON.stringify(x);
      while (raw.length > 256 * 1024 && keys.length) { delete x[keys.shift()]; raw = JSON.stringify(x); }
      try { w.localStorage.setItem(KEY, raw); }
      catch (_) {
        var only = {}; only[scope] = [summary];
        try { w.localStorage.removeItem(KEY); w.localStorage.setItem(KEY, JSON.stringify(only)); } catch (e) {}
      }
    } catch (_) {}
  }
  function clear(match) {
    try {
      var x = readAll();
      Object.keys(x).forEach(function (k) { if (match(k)) delete x[k]; });
      w.localStorage.setItem(KEY, JSON.stringify(x));
    } catch (_) {}
  }
  w.VIPTVHealth = { Session: Session, get: get, save: save, clear: clear };
}(window));
