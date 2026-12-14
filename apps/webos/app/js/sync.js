/* Synchronisation between devices through Supabase (Settings › Synchronisation).
   Shared by VIPTV WebOS and VIPTV AndroidTV. Server side: supabase/viptv_sync.sql. Project address
   and public key entered in Settings (or written beforehand in js/config.js). Signed in = synchronising.

   What: Continue watching (films and episodes with their position) and the WATCHED marks, per
   playlist and family profile ("scope"). Channels, favourites and settings stay on the device.

   - Account: email and password (Supabase Auth), the same on every device. The sign-in gives this
     device its own token; the password is not kept.
   - Local history first: the app always reads and writes its own history (works offline); the
     synchronisation only reconciles it with the server. Changes not yet sent stay marked and are
     sent at the next chance, also after a restart.
   - Times: every change is dated on the server clock (offset measured at every exchange). The
     server merges each part of an item (entry, position, WATCHED, removal) keeping the newer one
     and never accepts a time in the future, so a position sent late by a device that was offline
     cannot overwrite a newer one. Each accepted change gets a sequence number: the app downloads
     only what changed since the last time.
   - When: right after pausing, changing episode, leaving the player, a WATCHED mark, a removal or
     "Clear history" (3 s), every minute while watching, when the app goes to the background or
     comes back, when the network returns, at start, on change of playlist or profile, every
     5 minutes, and with "Sync now".
   Compatible with Chromium 53 (ES5). */
(function (w) {
  'use strict';
  var Core = w.VIPTVCore, Store = w.VIPTVStore, Net = w.VIPTVNet;
  var DEVICE = 'viptv.syncDevice', STATE = 'viptv.syncState', BATCH = 500, MAX_RECENT = 60, MAX_REMOVED = 500;
  var state = { status: 'off', at: 0, error: '' }, timer = 0, running = null, again = false, listeners = [];

  /* ---------- Local storage of the device session and of the sync progress ---------- */
  function load(key) { try { return Core.parseJSON(w.localStorage.getItem(key), null); } catch (e) { return null; } }
  function save(key, value) { try { if (value == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function device() { var d = load(DEVICE); return d && typeof d.token === 'string' && /^[0-9a-f]{64}$/.test(d.token) ? d : null; }
  function scopeState(scope) { var all = load(STATE) || {}; var s = all[scope]; return Core.isObject(s) ? { seq: Number(s.seq) || 0, pushed: Core.isObject(s.pushed) ? s.pushed : {} } : { seq: 0, pushed: {} }; }
  function saveScopeState(scope, s) {
    var all = load(STATE) || {}, keys;
    all[scope] = s;
    keys = Object.keys(all);
    while (keys.length > 20) delete all[keys.shift()]; // a few playlists × family profiles
    save(STATE, all);
  }

  /* Address as typed with the remote: "abcd", "abcd.supabase.co" or the full Project URL. */
  function projectURL(v) {
    v = String(v || '').trim().replace(/\s+/g, '').replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
    if (!v) return '';
    if (!/^[a-z]+:\/\//i.test(v)) v = 'https://' + (v.indexOf('.') < 0 ? v.toLowerCase() + '.supabase.co' : v);
    return v;
  }
  function validURL(url) { return /^https:\/\/[^\s\/?#]+$/i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url); }
  /* Project from Settings, otherwise from js/config.js. */
  function config() {
    var s = Store.getSettings().sync || {}, c = w.VIPTVConfig || {};
    var url = projectURL(s.url || c.supabaseUrl), key = String((s.url ? s.key : c.supabaseKey) || '').trim();
    /* https only (plain http just for a local test server). */
    return validURL(url) && key ? { url: url, key: key } : null;
  }
  function hex(bytes) { var out = ''; for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16); return out; }
  function set(status, error) {
    state.status = status; state.error = error || '';
    if (status === 'ok') state.at = Date.now();
    listeners.forEach(function (fn) { try { fn(Sync.status()); } catch (_) {} });
  }
  function deviceName() { return w.VIPTVPlatform && w.VIPTVPlatform.android ? 'Android TV' : 'LG webOS TV'; }

  /* ---------- Merge (pure; the server applies the same rule part by part) ---------- */
  function keyOf(e) { return e.kind + ':' + e.id; }
  function merge(a, b) {
    a = normal(a); b = normal(b);
    var cleared = Math.max(a.clearedAt, b.clearedAt), removed = {}, recent = {}, resume = {}, watched = {};
    [a.removed, b.removed].forEach(function (m) { Object.keys(m).forEach(function (k) { if (m[k] > cleared && !(removed[k] >= m[k])) removed[k] = m[k]; }); });
    function alive(k, at) { return at > cleared && !(removed[k] >= at); }
    a.recent.concat(b.recent).forEach(function (e) { var k = keyOf(e); if (!recent[k] || e.at > recent[k].at) recent[k] = e; });
    [a.resume, b.resume].forEach(function (m) { Object.keys(m).forEach(function (k) { if (!resume[k] || m[k][1] > resume[k][1]) resume[k] = m[k]; }); });
    [a.watched, b.watched].forEach(function (m) { Object.keys(m).forEach(function (k) { if (m[k] > cleared && !(watched[k] >= m[k])) watched[k] = m[k]; }); });
    var list = Object.keys(recent).map(function (k) { return recent[k]; }).filter(function (e) { return alive(keyOf(e), e.at); });
    list.sort(function (x, y) { return (y.at || 0) - (x.at || 0) || (keyOf(x) < keyOf(y) ? -1 : 1); });
    var res = {};
    Object.keys(resume).sort().forEach(function (k) { if (alive(k, resume[k][1])) res[k] = resume[k]; });
    var rem = {};
    Object.keys(removed).sort(function (x, y) { return removed[y] - removed[x]; }).slice(0, MAX_REMOVED).sort().forEach(function (k) { rem[k] = removed[k]; });
    var wat = {};
    Object.keys(watched).sort().forEach(function (k) { wat[k] = watched[k]; });
    return { v: 1, recent: list.slice(0, MAX_RECENT), resume: res, watched: wat, removed: rem, clearedAt: cleared };
  }
  /* Accepts only well-formed parts (data from another version or damaged cannot break the history). */
  function normal(d) {
    d = Core.isObject(d) ? d : {};
    var num = function (v) { v = Number(v); return isFinite(v) && v >= 0 ? v : 0; }, out = { v: 1, recent: [], resume: {}, watched: {}, removed: {}, clearedAt: num(d.clearedAt) };
    (Array.isArray(d.recent) ? d.recent : []).forEach(function (e) {
      if (Core.isObject(e) && (e.kind === 'movies' || e.kind === 'episode') && e.id != null && /^[^\s]{1,64}$/.test(String(e.id))) {
        var x = {}; Object.keys(e).forEach(function (k) { var v = e[k]; if ((typeof v === 'string' && v.length <= 4000) || typeof v === 'number') x[k] = v; });
        x.id = String(e.id); x.at = num(e.at); out.recent.push(x);
      }
    });
    if (Core.isObject(d.resume)) Object.keys(d.resume).forEach(function (k) { var v = d.resume[k]; if (okKey(k) && Array.isArray(v)) out.resume[k] = [num(v[0]), num(v[1])]; });
    ['watched', 'removed'].forEach(function (n) { if (Core.isObject(d[n])) Object.keys(d[n]).forEach(function (k) { if (okKey(k)) out[n][k] = num(d[n][k]); }); });
    return out;
  }
  function okKey(k) { return /^(movies|episode):[^\s]{1,64}$/.test(k); }
  function same(a, b) { return JSON.stringify(normal(a)) === JSON.stringify(normal(b)); }

  /* Server rows <-> history. A row: {"e": entry, "p": [seconds, time], "w": time, "r": time};
     the row "*" holds {"c": time of Clear history}. */
  function fromRows(rows) {
    var doc = { recent: [], resume: {}, watched: {}, removed: {}, clearedAt: 0 };
    rows.forEach(function (row) {
      var k = String(row.item || ''), d = Core.isObject(row.data) ? row.data : {};
      if (k === '*') { doc.clearedAt = Math.max(doc.clearedAt, Number(d.c) || 0); return; }
      if (!okKey(k)) return;
      if (Core.isObject(d.e)) doc.recent.push(d.e);
      if (Array.isArray(d.p)) doc.resume[k] = d.p;
      if (Number(d.w) > 0) doc.watched[k] = Number(d.w);
      if (Number(d.r) > 0) doc.removed[k] = Number(d.r);
    });
    return doc;
  }
  function rowAt(d) {
    d = Core.isObject(d) ? d : {};
    return Math.max(Core.isObject(d.e) ? Number(d.e.at) || 0 : 0, Array.isArray(d.p) ? Number(d.p[1]) || 0 : 0, Number(d.w) || 0, Number(d.r) || 0, Number(d.c) || 0);
  }
  function toRows(doc) {
    var rows = {}, get = function (k) { return rows[k] || (rows[k] = { item: k, data: {}, at: 0 }); };
    doc.recent.forEach(function (e) { var r = get(keyOf(e)); r.data.e = e; r.at = Math.max(r.at, e.at || 0); });
    Object.keys(doc.resume).forEach(function (k) { var r = get(k); r.data.p = doc.resume[k]; r.at = Math.max(r.at, doc.resume[k][1] || 0); });
    Object.keys(doc.watched).forEach(function (k) { var r = get(k); r.data.w = doc.watched[k]; r.at = Math.max(r.at, doc.watched[k]); });
    Object.keys(doc.removed).forEach(function (k) { var r = get(k); r.data.r = doc.removed[k]; r.at = Math.max(r.at, doc.removed[k]); });
    if (doc.clearedAt) rows['*'] = { item: '*', data: { c: doc.clearedAt }, at: doc.clearedAt };
    return rows;
  }

  /* Profile on the server: SHA-256 of the playlist (type, address, username) and family profile. */
  function scopeId() {
    var c = w.VIPTVApp && w.VIPTVApp.syncConfig;
    if (!c || !c.url) return '';
    var id = c.type === 'm3u' ? 'm3u|' + String(c.url).trim() : 'xtream|' + String(c.url).trim().replace(/\/+$/, '').toLowerCase() + '|' + String(c.username || '').trim();
    return hex(Core.sha256(Core.utf8('viptv-scope|' + id + '|' + Store.familySyncName())));
  }

  /* ---------- Supabase ---------- */
  function headers(cfg, jwt) {
    var h = { apikey: cfg.key };
    /* New "sb_publishable_" keys go only in apikey; legacy anon keys (JWT) also in Authorization. */
    if (jwt) h.Authorization = 'Bearer ' + jwt;
    else if (!/^sb_/.test(cfg.key)) h.Authorization = 'Bearer ' + cfg.key;
    return h;
  }
  function post(cfg, path, body, jwt) {
    var sent = Date.now();
    return Net.request(cfg.url + path, { method: 'POST', body: JSON.stringify(body), contentType: 'application/json', headers: headers(cfg, jwt), raw: true, timeout: 20000, max: 8 * 1024 * 1024 })
      .then(function (r) {
        var x = Core.parseJSON(r.text, null);
        /* Server clock: offset from the answer time, taking half of the round trip. */
        if (x && isFinite(x.now)) Store.setClockOffset(x.now - (sent + Date.now()) / 2);
        return x;
      }, function (e) {
        var b = Core.parseJSON(e && e.body, null), msg = b && (b.message || b.msg || b.error_description || b.error) || '';
        var err = new Error((e && e.message || 'Network error') + (msg ? ': ' + msg : ''));
        err.code = b && (b.code || b.error_code) || '';
        throw err;
      });
  }
  function rpc(cfg, name, body, jwt) { return post(cfg, '/rest/v1/rpc/' + name, body, jwt); }
  function deviceLost(e) { return /invalid device/i.test(String(e && e.message || '')); }

  /* ---------- One synchronisation ---------- */
  function once() {
    var cfg = config(), dev = device(), scope = scopeId(), scopeWas = Store.scopeKey();
    if (!cfg) { set('off'); return Promise.resolve(false); }
    if (!dev) { set('signedOut'); return Promise.resolve(false); }
    if (!scope || (w.VIPTVApp && w.VIPTVApp.demo)) { set('waiting'); return Promise.resolve(false); }
    set('syncing');
    var st = scopeState(scope), incoming = { recent: [], resume: {}, watched: {}, removed: {}, clearedAt: 0 };
    function pull() {
      return rpc(cfg, 'viptv_pull', { p_token: dev.token, p_scope: scope, p_since: st.seq }).then(function (x) {
        var rows = x && Array.isArray(x.items) ? x.items : [];
        incoming = merge(incoming, fromRows(rows));
        rows.forEach(function (r) {
          st.seq = Math.max(st.seq, Number(r.seq) || 0);
          /* What came from the server needs not be sent back. */
          var at = rowAt(r.data);
          if (at > (Number(st.pushed[r.item]) || 0)) st.pushed[r.item] = at;
        });
        if (x && x.more && rows.length) return pull();
      });
    }
    function push(rows) {
      if (!rows.length) return Promise.resolve();
      var batch = rows.slice(0, BATCH);
      return rpc(cfg, 'viptv_push', { p_token: dev.token, p_scope: scope, p_items: batch.map(function (r) { return { item: r.item, data: r.data }; }), p_device: dev.name || '' })
        .then(function () {
          batch.forEach(function (r) { st.pushed[r.item] = r.at; });
          saveScopeState(scope, st);
          return push(rows.slice(BATCH));
        });
    }
    return pull().then(function () {
      if (scopeWas !== Store.scopeKey()) return false;
      var local = Store.syncSnapshot(), merged = merge(local, incoming);
      var changed = !same(local, merged) && Store.syncApply(merged, scopeWas);
      /* Send what this device changed and the server has not seen yet. */
      var rows = toRows(merged), dirty = [], pushed = {};
      Object.keys(rows).forEach(function (k) {
        if (rows[k].at > (Number(st.pushed[k]) || 0)) dirty.push(rows[k]);
        if (st.pushed[k]) pushed[k] = st.pushed[k];
      });
      st.pushed = pushed; // keys no longer in the history are forgotten
      saveScopeState(scope, st);
      return push(dirty).then(function () { return changed; });
    }).then(function (changed) {
      set('ok');
      if (changed) refreshView();
      return changed;
    }, function (e) {
      if (deviceLost(e)) { save(DEVICE, null); set('signedOut', 'device'); return false; }
      set('error', String(e && e.message || e));
      return false;
    });
  }
  function refreshView() {
    var UI = w.VIPTVUI, cur = UI && UI.current && UI.current.id;
    if (!cur || (UI.player && UI.player.isOpen && UI.player.isOpen()) || (UI.dialogs && UI.dialogs.length)) return;
    if (['home', 'history', 'series-detail', 'movie-detail', 'movies', 'series'].indexOf(cur) >= 0) UI.refresh();
  }

  var Sync = {
    merge: merge, normal: normal, fromRows: fromRows, toRows: toRows, scopeId: scopeId,
    /* Runs now (or right after the one in progress). */
    now: function () {
      if (timer) clearTimeout(timer.id);
      timer = 0;
      if (running) { again = true; return running; }
      running = once().then(function (r) {
        running = null;
        if (again) { again = false; return Sync.now(); }
        return r;
      });
      return running;
    },
    /* Runs after a pause, so that a burst of changes makes one exchange; an earlier time wins. */
    soon: function (ms) {
      if (!config() || !device()) return;
      ms = ms || 3000;
      if (timer && timer.due <= Date.now() + ms) return;
      clearTimeout(timer && timer.id);
      timer = { id: setTimeout(function () { timer = 0; Sync.now(); }, ms), due: Date.now() + ms };
    },
    status: function () { return { status: state.status, at: state.at, error: state.error }; },
    onStatus: function (fn) { listeners.push(fn); },
    configured: function () { return !!config(); },
    project: function () { var c = config(); return c ? c.url.replace(/^https?:\/\//, '') : ''; },
    projectURL: projectURL, validURL: validURL,
    /* Checks address, key and SQL script without signing in: an unknown token must be refused
       by the functions ("invalid device"). */
    test: function (url, key) {
      var cfg = { url: projectURL(url), key: String(key || '').trim() };
      if (!validURL(cfg.url)) return Promise.reject(new Error('url'));
      return rpc(cfg, 'viptv_pull', { p_token: '', p_scope: '', p_since: 0 }).then(function () { return true; }, function (e) {
        if (deviceLost(e)) return true;
        throw e;
      });
    },
    account: function () { var d = device(); return d ? { email: d.email || '' } : null; },

    /* Email and password: sign in, or create the account (create), then a token for this device. */
    signIn: function (email, password, create) {
      var cfg = config();
      if (!cfg) return Promise.reject(new Error('config'));
      var mail = String(email || '').trim(), path = create ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
      return post(cfg, path, { email: mail, password: String(password || '') }).then(function (s) {
        if (!s || !s.access_token) {
          if (create) { var e = new Error('confirm'); e.code = 'confirm'; throw e; } // email confirmation required
          throw new Error('auth');
        }
        mail = (s.user && s.user.email) || mail;
        return rpc(cfg, 'viptv_device_register', { p_name: deviceName() }, s.access_token).then(function (x) {
          if (!x || !/^[0-9a-f]{64}$/.test(x.token || '')) throw new Error('register');
          save(DEVICE, { token: x.token, email: mail });
          Sync.now();
          return mail;
        });
      });
    },
    /* Signs this device out: the token is revoked, the local history stays. */
    signOut: function () {
      var cfg = config(), d = device();
      save(DEVICE, null); save(STATE, null); set(cfg ? 'signedOut' : 'off');
      if (d && cfg) return rpc(cfg, 'viptv_device_revoke', { p_token: d.token }).then(function () { return true; }, function () { return true; });
      return Promise.resolve(true);
    }
  };

  /* Triggers. The history is always saved here first (Store); these only send it. */
  Store.onEvent(function (kind) {
    if (kind === 'history') Sync.soon(3000); // pause, episode change, leaving the player, WATCHED, removal, Clear history
    else if (kind === 'progress') Sync.soon(60000); // position saved while watching: at most once a minute
    else if (kind === 'scope' || kind === 'settings') Sync.soon(1000);
  });
  function flushNow() { try { Store.flush(); } catch (_) {} if (config() && device()) Sync.now(); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushNow(); else Sync.soon(1000); });
  w.addEventListener('pagehide', flushNow);
  w.addEventListener('beforeunload', flushNow);
  w.addEventListener('online', function () { Sync.soon(1000); });
  document.addEventListener('webOSRelaunch', function () { Sync.soon(1000); });
  setInterval(function () { if (!document.hidden) Sync.soon(1000); }, 5 * 60 * 1000);

  w.VIPTVSync = Sync;
}(window));
