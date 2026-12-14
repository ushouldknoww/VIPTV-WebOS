/* Persistence, scoped by provider profile and family profile.
   Credentials have three storage modes, chosen per provider:
   - remember: saved on this TV (separate key, never exported) → automatic connection at start;
   - vault:    AES-256-GCM with a user passphrase → unlock prompt at start;
   - session:  RAM only. */
(function (w) {
  'use strict';
  var Core = w.VIPTVCore;
  var Boot = w.VIPTVBoot || { THEMES: ['graphite'], DEFAULT_THEME: 'graphite', ACCENTS: ['teal'], DEFAULT_ACCENT: 'teal' };
  var KEY = 'viptv.state', CREDS = 'viptv.credentials', SNAP = 'viptv.snapshots', LIVE_ENGINE = 'viptv.liveEngine';
  /* Storage budget (characters). State + snapshots + credentials + Stream Health stay below the
     ~5 million characters that Chromium allows per origin. */
  var MAX_STATE = 3 * 1024 * 1024, MAX_SNAP = 1280 * 1024, VAULT_ITER = 310000, PIN_ITER = 100000, PIN_ITER_JS = 4000;
  var ASPECTS = ['contain', 'cover', 'fill'];
  var DEFAULTS = {
    onboarded: false, language: 'en', theme: Boot.DEFAULT_THEME, accent: Boot.DEFAULT_ACCENT, liveHistory: false, liveFormats: ['m3u8', 'ts'], vodFormats: ['mp4', 'mkv', 'm3u8'],
    cacheLimit: 4, cacheMiB: 12, m3uMiB: 128, continuousReconnect: true, autoAlternative: false, aspect: 'contain',
    preview: true, blockHttpContent: false, weather: { enabled: false, name: '', lat: null, lon: null },
    sync: { url: '', key: '' } // Supabase project (Settings › Synchronisation)
  };
  /* First start: the menu language follows the TV language when VIPTV has it (English otherwise). */
  function tvLanguage() { try { return w.VIPTVI18n && w.VIPTVI18n.detect ? w.VIPTVI18n.detect() : 'en'; } catch (e) { return 'en'; } }
  var session = Object.create(null), db, committed, lastWarning = 0, listeners = [];

  function storage() { try { return w.localStorage; } catch (e) { return null; } }
  function read(key) { var s = storage(); try { return s ? s.getItem(key) : null; } catch (e) { return null; } }
  function write(key, value) { var s = storage(); if (!s) throw new Error('Storage unavailable'); s.setItem(key, value); }
  function remove(key) { var s = storage(); try { if (s) s.removeItem(key); } catch (e) {} }
  function emptyScope() { return { favorites: { live: [], movies: [], series: [] }, recent: [], resume: {}, watched: {}, orders: {} }; }
  var MAX_WATCHED = 3000, UP_NEXT = [60, 90, 120, 150]; // seconds before the end for the "Up next" card
  function fresh() {
    var settings = Core.clone(DEFAULTS);
    settings.language = tvLanguage();
    return { version: 1, active: 'demo', family: 'default', profiles: [], scopes: {},
      families: [{ id: 'default', name: 'Default', role: 'admin', preferences: {} }], settings: settings };
  }
  function dropCache() { if (w.VIPTVCache) w.VIPTVCache.clear(); }
  function withDefaults(settings) {
    var s = Object.assign(Core.clone(DEFAULTS), settings || {});
    s.weather = Object.assign(Core.clone(DEFAULTS.weather), Core.isObject(settings && settings.weather) ? settings.weather : {});
    var sy = Core.isObject(settings && settings.sync) ? settings.sync : {};
    s.sync = { url: typeof sy.url === 'string' ? sy.url : '', key: typeof sy.key === 'string' ? sy.key : '' }; // other fields of older versions dropped
    return s;
  }
  function notify(kind) { listeners.forEach(function (fn) { try { fn(kind); } catch (e) {} }); }

  /* ---------- Load ---------- */
  function load() {
    var raw = Core.parseJSON(read(KEY), null);
    if (!Core.isObject(raw) || raw.version !== 1) return fresh();
    raw.settings = withDefaults(raw.settings);
    raw.profiles = Array.isArray(raw.profiles) ? raw.profiles : [];
    raw.scopes = Core.isObject(raw.scopes) ? raw.scopes : {};
    if (!Array.isArray(raw.families) || !raw.families.length) raw.families = fresh().families;
    return normalize(raw);
  }
  /* Values outside the known lists (e.g. a hand-edited state) fall back to the defaults. */
  function normalize(state) {
    var s = state.settings;
    if (Boot.THEMES.indexOf(s.theme) < 0) s.theme = Boot.DEFAULT_THEME;
    if (Boot.ACCENTS.indexOf(s.accent) < 0) s.accent = Boot.DEFAULT_ACCENT;
    if (ASPECTS.indexOf(s.aspect) < 0) s.aspect = 'contain';
    if (state.profiles.length) s.onboarded = true;
    return state;
  }
  db = load();
  committed = JSON.stringify(db);
  function credentials() { var c = Core.parseJSON(read(CREDS), {}); return Core.isObject(c) ? c : {}; }

  /* ---------- Persist ---------- */
  function persist() {
    persistLater.cancel();
    try {
      var raw = JSON.stringify(db);
      if (raw.length > MAX_STATE) throw new Error('Storage limit');
      write(KEY, raw);
      committed = raw;
      return true;
    } catch (e) {
      db = JSON.parse(committed);
      if (Date.now() - lastWarning > 10000) { lastWarning = Date.now(); notify('storage-full'); }
      return false;
    }
  }
  var persistLater = Core.debounce(function () { persist(); }, 3000);
  function scopeKey() { return (session[db.active] ? db.active : 'demo') + ':' + db.family; }
  function scope() {
    var key = scopeKey(), s = db.scopes[key];
    if (!s) s = db.scopes[key] = emptyScope();
    s.favorites = s.favorites || { live: [], movies: [], series: [] };
    ['live', 'movies', 'series'].forEach(function (k) { if (!Array.isArray(s.favorites[k])) s.favorites[k] = []; });
    s.recent = Array.isArray(s.recent) ? s.recent : []; s.resume = s.resume || {}; s.watched = s.watched || {}; s.orders = s.orders || {};
    /* Times of the changes, for the synchronisation between devices (js/sync.js). */
    var m = s.sync = Core.isObject(s.sync) ? s.sync : {};
    ['resumeAt', 'watchedAt', 'removed'].forEach(function (k) { if (!Core.isObject(m[k])) m[k] = {}; });
    m.clearedAt = Number(m.clearedAt) || 0;
    return s;
  }
  function trim(map, max) { var keys = Object.keys(map); while (keys.length > max) delete map[keys.shift()]; }
  /* Times of history changes are on the server clock: the offset is measured at every
     synchronisation (js/sync.js) and kept, so changes made offline are dated consistently. */
  var CLOCK = 'viptv.clock', clockOffset = Number(read(CLOCK)) || 0;
  function stamp() { return Date.now() + clockOffset; }
  function profile(pid) { return db.profiles.filter(function (p) { return p.id === pid; })[0] || null; }
  function family(fid) { return db.families.filter(function (f) { return f.id === fid; })[0] || null; }

  if (read(KEY) === null) persist();

  /* ---------- Crypto helpers ---------- */
  function subtle() { return Core.cryptoAvailable() ? w.crypto.subtle : null; }
  function deriveKey(pass, salt, iterations, usage) {
    var s = subtle();
    if (!s) return Promise.reject(new Error('WebCrypto unavailable'));
    var alg = usage === 'sign' ? { name: 'HMAC', hash: 'SHA-256', length: 256 } : { name: 'AES-GCM', length: 256 };
    return s.importKey('raw', Core.utf8(pass), 'PBKDF2', false, ['deriveKey']).then(function (k) {
      return s.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' }, k, alg, false, usage === 'sign' ? ['sign'] : ['encrypt', 'decrypt']);
    });
  }
  function seal(data, pass, iterations) {
    if (!subtle()) return Promise.reject(new Error('WebCrypto unavailable'));
    if (!pass || pass.length < 10 || pass.length > 1024) return Promise.reject(new Error('Passphrase length'));
    iterations = iterations || VAULT_ITER;
    var salt = Core.randomBytes(16), iv = Core.randomBytes(12);
    return deriveKey(pass, salt, iterations).then(function (k) {
      return w.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, Core.utf8(typeof data === 'string' ? data : JSON.stringify(data)));
    }).then(function (c) { return { salt: Core.b64(salt), iv: Core.b64(iv), data: Core.b64(c), iter: iterations }; });
  }
  function unsealText(v, pass) {
    return deriveKey(pass, Core.unb64(v.salt), Number(v.iter) || VAULT_ITER).then(function (k) {
      return w.crypto.subtle.decrypt({ name: 'AES-GCM', iv: Core.unb64(v.iv) }, k, Core.unb64(v.data));
    }).then(function (a) { return Core.fromUtf8(a); }, function () { throw new Error('Wrong passphrase'); });
  }
  /* Cuts to n UTF-16 units without leaving half of an emoji (surrogate pair) at the end. */
  function cut(v, n) { v = String(v).slice(0, n); return /[\uD800-\uDBFF]$/.test(v) ? v.slice(0, -1) : v; }
  function identityString(c) { return JSON.stringify([c.type, String(c.url || '').trim().replace(/\/+$/, ''), String(c.username || '').trim()]); }
  /* Identity of a provider (type, address, username) as a salted SHA-256: lets an existing profile
     be recognised without storing the address or the username in the state. */
  function identityHash(c, identity) {
    return Core.b64(Core.sha256(Core.concatBytes(Core.unb64(identity.salt), Core.utf8(identityString(c)))));
  }
  function newIdentity(c) {
    var salt = Core.randomBytes(16);
    return { salt: Core.b64(salt), hash: Core.b64(Core.sha256(Core.concatBytes(salt, Core.utf8(identityString(c))))) };
  }
  function pinHash(pin, salt, iterations) {
    pin = String(pin).slice(0, 32);
    var s = subtle(), done = function (bytes) { return Array.prototype.slice.call(new Uint8Array(bytes)).join(','); };
    if (s && iterations !== PIN_ITER_JS) {
      return s.importKey('raw', Core.utf8(pin), 'PBKDF2', false, ['deriveBits']).then(function (k) {
        return s.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(salt), iterations: iterations, hash: 'SHA-256' }, k, 256);
      }).then(done);
    }
    return new Promise(function (resolve) { setTimeout(function () { resolve(done(Core.pbkdf2Sha256(pin, new Uint8Array(salt), iterations))); }, 0); });
  }

  /* Metadata saved with a favorite, so it can be shown and played without loading its category. */
  var FAV_FIELDS = ['stream_icon', 'cover', 'num', 'epg_channel_id', 'year', 'container_extension', 'tvg_name', 'tv_archive', 'tv_archive_duration'];

  /* ---------- Backup validation (strict schema, rebuilt object) ---------- */
  function validateBackup(x) {
    function bad() { throw new Error('Invalid backup structure'); }
    function obj(v) { return Core.isObject(v); }
    function str(v, n) { return typeof v === 'string' && v.length <= n; }
    function opt(v, n) { if (v === undefined || v === null) return ''; if (typeof v === 'number' && isFinite(v)) v = String(v); if (!str(v, n)) bad(); return v; }
    function key(v) { return str(v, 200) && v.length > 0 && v !== '__proto__' && v !== 'constructor' && v !== 'prototype'; }
    function arr(v, n) { if (!Array.isArray(v) || v.length > n) bad(); return v; }
    function num(v, min, max) { return typeof v === 'number' && isFinite(v) && v >= min && v <= max; }
    function b64ok(v, n) { try { return str(v, 200000) && Core.unb64(v).length === n; } catch (e) { return false; } }
    function ids(v) { return arr(v, 20000).map(function (a) { if (!str(a, 200) || !a.length) bad(); return a; }); }
    function idMap(v) { if (!obj(v) || Object.keys(v).length > 2000) bad(); var out = {}; Object.keys(v).forEach(function (k) { if (!key(k)) bad(); out[k] = ids(v[k]); }); return out; }
    function orders(v) {
      var out = {};
      Object.keys(v).forEach(function (k) {
        var a = v[k];
        if (!obj(a)) bad();
        if (k === 'live') {
          if (Object.keys(a).some(function (n) { return n !== 'cats' && n !== 'ch'; })) bad();
          out[k] = { cats: ids(a.cats === undefined ? [] : a.cats), ch: idMap(a.ch === undefined ? {} : a.ch) };
        } else if (k === 'media') {
          var m = {};
          Object.keys(a).forEach(function (kind) {
            if (['movies', 'series'].indexOf(kind) < 0 || !obj(a[kind]) || Object.keys(a[kind]).some(function (n) { return n !== 'cats' && n !== 'items'; })) bad();
            m[kind] = { cats: ids(a[kind].cats === undefined ? [] : a[kind].cats), items: idMap(a[kind].items === undefined ? {} : a[kind].items) };
          });
          out[k] = m;
        } else bad();
      });
      return out;
    }
    if (!obj(x) || !obj(x.settings) || !obj(x.scopes)) bad();
    var clean = fresh(), pids = Object.create(null), fids = Object.create(null);
    pids.demo = true;
    clean.profiles = arr(x.profiles, 100).map(function (p) {
      if (!obj(p) || !key(p.id) || !/^p[a-z0-9]+$/.test(p.id) || pids[p.id] || !str(p.name, 80)) bad();
      pids[p.id] = true;
      var o = { id: p.id, name: p.name };
      if (p.type !== undefined) { if (['xtream', 'm3u'].indexOf(p.type) < 0) bad(); o.type = p.type; }
      if (p.remember !== undefined) { if (typeof p.remember !== 'boolean') bad(); o.remember = p.remember; }
      if (p.identity) {
        if (!obj(p.identity) || !b64ok(p.identity.salt, 16) || !b64ok(p.identity.hash, 32)) bad();
        o.identity = { salt: p.identity.salt, hash: p.identity.hash };
      }
      if (p.vault) {
        var v = p.vault;
        if (!obj(v) || !b64ok(v.salt, 16) || !b64ok(v.iv, 12) || !str(v.data, 200000) || !/^[A-Za-z0-9+/]+={0,2}$/.test(v.data) || Core.unb64(v.data).length < 16) bad();
        if (v.iter !== undefined && (!num(v.iter, 100000, 5000000) || v.iter % 1 !== 0)) bad();
        o.vault = { salt: v.salt, iv: v.iv, data: v.data };
        if (v.iter !== undefined) o.vault.iter = v.iter;
      }
      return o;
    });
    clean.families = arr(x.families, 100).map(function (f) {
      if (!obj(f) || !key(f.id) || !/^[a-z0-9]+$/.test(f.id) || fids[f.id] || !str(f.name, 60)) bad();
      fids[f.id] = true;
      var role = f.role || 'admin';
      if (['admin', 'child'].indexOf(role) < 0 || (f.id === 'default' && role !== 'admin')) bad();
      var prefs = f.preferences || {}, q = {};
      if (!obj(prefs)) bad();
      ['audioLanguage', 'subtitleLanguage'].forEach(function (k) { if (prefs[k] !== undefined) { if (!str(prefs[k], 32)) bad(); q[k] = prefs[k]; } });
      ['autoNext', 'subtitlesEnabled'].forEach(function (k) { if (prefs[k] !== undefined) { if (typeof prefs[k] !== 'boolean') bad(); q[k] = prefs[k]; } });
      if (prefs.upNext !== undefined) { if (UP_NEXT.indexOf(prefs.upNext) < 0) bad(); q.upNext = prefs.upNext; }
      return { id: f.id, name: f.name, role: role, preferences: q };
    });
    if (!fids['default'] || !fids[x.family] || !pids[x.active]) bad();
    clean.family = x.family; clean.active = x.active;
    var t = x.settings, s = clean.settings;
    if (t.language !== undefined) { if (['', 'en', 'it', 'es', 'de', 'fr', 'nl', 'ar', 'sq'].indexOf(t.language) < 0) bad(); s.language = t.language || 'en'; }
    if (t.theme !== undefined) { if (Boot.THEMES.indexOf(t.theme) < 0) bad(); s.theme = t.theme; }
    if (t.accent !== undefined) { if (Boot.ACCENTS.indexOf(t.accent) < 0) bad(); s.accent = t.accent; }
    if (t.aspect !== undefined) { if (ASPECTS.indexOf(t.aspect) < 0) bad(); s.aspect = t.aspect; }
    ['liveFormats', 'vodFormats'].forEach(function (k) { if (t[k] !== undefined) s[k] = arr(t[k], 12).map(function (v) { if (!str(v, 8) || !/^[a-z0-9]+$/i.test(v)) bad(); return v; }); });
    [['cacheLimit', 1, 12], ['cacheMiB', 4, 24], ['m3uMiB', 64, 256]].forEach(function (r) {
      if (t[r[0]] !== undefined) { if (!num(t[r[0]], r[1], r[2]) || t[r[0]] % 1 !== 0) bad(); s[r[0]] = t[r[0]]; }
    });
    s.onboarded = true;
    ['continuousReconnect', 'autoAlternative', 'preview', 'blockHttpContent', 'liveHistory'].forEach(function (k) {
      if (t[k] !== undefined) { if (typeof t[k] !== 'boolean') bad(); s[k] = t[k]; }
    });
    if (t.sync !== undefined) {
      var sy = t.sync;
      if (!obj(sy) || !str(sy.url || '', 300) || !str(sy.key || '', 1000) || (sy.url && !/^https:\/\//i.test(sy.url))) bad();
      s.sync = { url: sy.url || '', key: sy.key || '' };
    }
    if (t.weather !== undefined) {
      var wt = t.weather;
      if (!obj(wt) || typeof wt.enabled !== 'boolean' || !str(wt.name || '', 120) || (wt.lat != null && !num(wt.lat, -90, 90)) || (wt.lon != null && !num(wt.lon, -180, 180))) bad();
      s.weather = { enabled: wt.enabled, name: wt.name || '', lat: wt.lat == null ? null : wt.lat, lon: wt.lon == null ? null : wt.lon };
    }
    if (Object.keys(x.scopes).length > 1000) bad();
    Object.keys(x.scopes).forEach(function (k) {
      var parts = k.split(':'), sc = x.scopes[k];
      if (parts.length !== 2 || !pids[parts[0]] || !fids[parts[1]] || !obj(sc) || !obj(sc.favorites) || !obj(sc.resume) || !obj(sc.orders || {})) bad();
      var o = { favorites: {}, recent: [], resume: {}, watched: {}, orders: orders(sc.orders || {}) };
      ['live', 'movies', 'series'].forEach(function (kind) {
        o.favorites[kind] = arr(sc.favorites[kind] || [], 10000).map(function (v) {
          if (str(v, 200)) return v;
          if (!obj(v) || !str(v.id, 200) || !str(v.name, 1000) || !num(v.addedAt, 0, 1e15)) bad();
          var f = { id: v.id, name: v.name, addedAt: v.addedAt, category_id: opt(v.category_id, 200) };
          FAV_FIELDS.forEach(function (n) { var val = opt(v[n], n === 'stream_icon' || n === 'cover' ? 4000 : 200); if (val) f[n] = val; });
          return f;
        });
      });
      o.recent = arr(sc.recent || [], 80).map(function (v) {
        if (!obj(v) || !str(v.id, 200) || ['live', 'movies', 'series', 'episode'].indexOf(v.kind) < 0 || !str(v.name, 1000) || !num(v.at, 0, 1e15)) bad();
        var r = { id: v.id, kind: v.kind, name: v.name, at: v.at, category_id: opt(v.category_id, 200), series_id: opt(v.series_id, 200) };
        ['container_extension', 'season', 'episode_num', 'cover', 'series_cover', 'series_name'].forEach(function (n) { var val = opt(v[n], /cover/.test(n) ? 4000 : n === 'series_name' ? 1000 : 50); if (val) r[n] = val; });
        if (v.duration !== undefined) { if (!num(v.duration, 0, 1e8)) bad(); r.duration = v.duration; }
        return r;
      });
      if (Object.keys(sc.resume).length > 500) bad();
      Object.keys(sc.resume).forEach(function (r) { if (!key(r) || !num(sc.resume[r], 0, 1e8)) bad(); o.resume[r] = sc.resume[r]; });
      var w = sc.watched || {};
      if (!obj(w) || Object.keys(w).length > MAX_WATCHED) bad();
      Object.keys(w).forEach(function (r) { if (!key(r) || w[r] !== 1) bad(); o.watched[r] = 1; });
      clean.scopes[k] = o;
    });
    return clean;
  }

  /* Backup payload: excludes parental PIN, PIN lock and remembered credentials. */
  function exportPayload() {
    var copy = Core.clone(db);
    delete copy.settings.parental; delete copy.settings.pinLock;
    copy.schemaVersion = 1;
    return JSON.stringify(copy);
  }
  function digest(payload) { return Core.b64(Core.sha256(payload)); }

  var Store = {
    VAULT_ITER: VAULT_ITER,
    onEvent: function (fn) { listeners.push(fn); },
    getState: scope,
    scopeKey: scopeKey,
    flush: function () { persistLater.flush(); },

    /* ----- providers ----- */
    getProvider: function () { return session[db.active] || null; },
    activeId: function () { return db.active; },
    getProfiles: function () {
      var creds = credentials();
      return db.profiles.map(function (p) {
        return { id: p.id, name: p.name, type: p.type || '', remember: !!creds[p.id], vault: !!p.vault, connected: !!session[p.id] };
      });
    },
    activeProfile: function () { var p = profile(db.active); return p ? Core.clone(p) : null; },
    /* What the app should do at start: connect | unlock | demo. */
    startup: function () {
      var p = profile(db.active);
      if (!p) return { action: 'demo' };
      var c = credentials()[p.id];
      if (c && Core.safeURL(c.url)) return { action: 'connect', id: p.id, config: c };
      if (p.vault) return { action: 'unlock', id: p.id, name: p.name };
      return { action: 'demo', id: p.id, name: p.name };
    },
    remembered: function (pid) { var c = credentials()[pid]; return c ? Core.clone(c) : null; },
    /* options.keep: editing an existing playlist. Its profile (favorites, history, order) is kept
       even when the address or the username changes, e.g. when the provider changes domain. */
    identify: function (c, options) {
      options = Object.assign({}, options || {});
      var p = options.id ? profile(options.id) : null, current = p && session[p.id];
      if (p && options.keep) { options.id = p.id; options.identity = newIdentity(c); return Promise.resolve(options); }
      if (current && identityString(current) !== identityString(c)) p = null;
      if (!p) { options.id = ''; options.identity = newIdentity(c); return Promise.resolve(options); }
      if (p.identity && Core.sameString(identityHash(c, p.identity), p.identity.hash)) { options.id = p.id; options.identity = p.identity; }
      else { options.id = ''; options.identity = newIdentity(c); }
      return Promise.resolve(options);
    },
    /* options: id, name, identity, vault (sealed object) | removeVault, remember (bool) */
    saveProvider: function (c, options) {
      options = options || {};
      var previous = JSON.stringify(db), p = options.id ? profile(options.id) : null;
      if (!p) { p = { id: Core.randomId('p'), name: cut(options.name || 'Provider ' + (db.profiles.length + 1), 80) }; db.profiles.push(p); }
      db.active = p.id;
      if (options.name) p.name = cut(options.name, 80);
      p.type = c.type;
      if (options.identity) p.identity = options.identity;
      if (options.vault) p.vault = options.vault;
      if (options.removeVault) delete p.vault;
      if (options.remember !== undefined) p.remember = !!options.remember;
      if (!persist()) { db = JSON.parse(previous); throw new Error('Storage full'); }
      var creds = credentials(), clean = { type: c.type, url: c.url, username: c.username || '', password: c.password || '', xmltvUrl: c.xmltvUrl || '' };
      if (c.allowHttp) clean.allowHttp = true;
      if (c.useProviderXmltv) clean.useProviderXmltv = true;
      if (options.remember === true) creds[p.id] = clean;
      else if (options.remember === false) { if (creds[p.id]) dropCache(); delete creds[p.id]; }
      if (options.remember !== undefined) { try { write(CREDS, JSON.stringify(creds)); } catch (e) { notify('storage-full'); } }
      session[p.id] = Object.assign({}, clean);
      return p.id;
    },
    renameProvider: function (pid, name) {
      var p = profile(pid);
      if (!p || !String(name || '').trim()) return false;
      var old = p.name; p.name = cut(String(name).trim(), 80);
      if (!persist()) { p.name = old; return false; }
      return true;
    },
    removeProvider: function (pid) {
      if (!profile(pid)) return false;
      var previous = JSON.stringify(db);
      db.profiles = db.profiles.filter(function (x) { return x.id !== pid; });
      Object.keys(db.scopes).forEach(function (k) { if (k.indexOf(pid + ':') === 0) delete db.scopes[k]; });
      if (db.active === pid) db.active = 'demo';
      if (!persist()) { db = JSON.parse(previous); return false; }
      var creds = credentials(); delete creds[pid];
      try { write(CREDS, JSON.stringify(creds)); } catch (e) {}
      delete session[pid];
      dropCache();
      if (w.VIPTVHealth) w.VIPTVHealth.clear(function (k) { return k.split(':')[0] === pid; });
      return true;
    },
    removeVault: function (pid) {
      var p = profile(pid);
      if (!p || !p.vault) return false;
      var previous = p.vault; delete p.vault;
      if (!persist()) { p.vault = previous; return false; }
      return true;
    },
    forgetCredentials: function (pid) {
      var creds = credentials();
      if (!creds[pid]) return true;
      delete creds[pid];
      dropCache();
      try { write(CREDS, JSON.stringify(creds)); } catch (e) { return false; }
      var p = profile(pid); if (p) { p.remember = false; persist(); }
      return true;
    },
    duplicateProvider: function (pid, name) {
      var p = profile(pid);
      if (!p || db.profiles.length >= 100) return null;
      var copy = Core.clone(p);
      copy.id = Core.randomId('p');
      copy.name = cut(name || p.name + ' (2)', 80);
      db.profiles.push(copy);
      if (!persist()) { db.profiles.pop(); return null; }
      var creds = credentials();
      if (creds[pid]) { creds[copy.id] = Core.clone(creds[pid]); try { write(CREDS, JSON.stringify(creds)); } catch (e) {} }
      if (session[pid]) session[copy.id] = Object.assign({}, session[pid]);
      return copy.id;
    },
    prepareVault: function (c, pass) { return seal(c, pass); },
    unlock: function (pid, pass) {
      var p = profile(pid);
      if (!p) return Promise.reject(new Error('Profile not found'));
      if (session[pid]) return Promise.resolve(Core.clone(session[pid]));
      var c = Store.remembered(pid);
      if (c) return Promise.resolve(c);
      if (!p.vault) return Promise.reject(new Error('Credentials required'));
      return unsealText(p.vault, pass).then(function (text) {
        var cfg = Core.parseJSON(text, null);
        if (!cfg || !Core.safeURL(cfg.url) || ['m3u', 'xtream'].indexOf(cfg.type) < 0) throw new Error('Invalid vault');
        return cfg;
      });
    },
    clearProvider: function () {
      var previous = db.active;
      db.active = 'demo';
      var ok = persist();
      delete session[previous];
      return ok;
    },
    activate: function (pid) { if (!profile(pid)) return false; var old = db.active; db.active = pid; if (!persist()) { db.active = old; return false; } return true; },

    /* ----- settings ----- */
    getSettings: function () { return Core.clone(db.settings); },
    saveSettings: function (x) {
      var old = db.settings;
      db.settings = withDefaults(Object.assign({}, db.settings, x));
      if (x.parental === null) delete db.settings.parental;
      if (!persist()) { db.settings = old; return false; }
      notify('settings');
      return true;
    },
    pinHash: pinHash,
    newPinRecord: function (pin) {
      var salt = Array.prototype.slice.call(Core.randomBytes(16)), iter = subtle() ? PIN_ITER : PIN_ITER_JS;
      return pinHash(pin, salt, iter).then(function (hash) { return { salt: salt, hash: hash, iter: iter }; });
    },

    /* ----- families ----- */
    getFamilies: function () { return Core.clone(db.families); },
    activeFamily: function () { return db.family; },
    familyRole: function () { var f = family(db.family); return f && f.role || 'admin'; },
    switchFamily: function (fid) {
      if (!family(fid)) return false;
      var old = db.family; db.family = fid;
      if (!persist()) { db.family = old; return false; }
      notify('scope');
      return true;
    },
    /* Name of the active family profile, to pair the same profile on two devices ("default" for the
       main one, whose id is the same everywhere). */
    familySyncName: function () { return db.family === 'default' ? 'default' : 'name:' + String((family(db.family) || {}).name || '').trim().toLowerCase(); },
    addFamily: function (name) {
      if (!String(name || '').trim() || db.families.length >= 100) return null;
      var f = { id: Core.randomId('f').replace(/[^a-z0-9]/g, ''), name: cut(String(name).trim(), 60), role: 'admin', preferences: {} };
      db.families.push(f);
      if (!persist()) { db.families.pop(); return null; }
      return f.id;
    },
    renameFamily: function (fid, name) {
      var f = family(fid);
      if (!f || !String(name || '').trim()) return false;
      var old = f.name; f.name = cut(String(name).trim(), 60);
      if (!persist()) { f.name = old; return false; }
      return true;
    },
    removeFamily: function (fid) {
      if (fid === 'default' || !family(fid)) return false;
      var previous = JSON.stringify(db);
      db.families = db.families.filter(function (f) { return f.id !== fid; });
      Object.keys(db.scopes).forEach(function (k) { if (k.split(':')[1] === fid) delete db.scopes[k]; });
      if (db.family === fid) db.family = 'default';
      if (!persist()) { db = JSON.parse(previous); return false; }
      if (w.VIPTVHealth) w.VIPTVHealth.clear(function (k) { return k.split(':')[1] === fid; });
      return true;
    },
    setFamilyRole: function (fid, role) {
      var f = family(fid);
      if (!f || fid === 'default' || ['admin', 'child'].indexOf(role) < 0 || (role === 'child' && !db.settings.parental)) return false;
      var old = f.role; f.role = role;
      if (!persist()) { f.role = old; return false; }
      return true;
    },
    getPreferences: function () { var f = family(db.family); return Object.assign({ autoNext: true, upNext: 90, audioLanguage: '', subtitleLanguage: '', subtitlesEnabled: false }, f && f.preferences || {}); },
    savePreferences: function (p) {
      var f = family(db.family);
      if (!f) return false;
      var old = f.preferences; f.preferences = Object.assign({}, old || {}, p);
      if (!persist()) { f.preferences = old; return false; }
      return true;
    },

    /* ----- favorites (with metadata, so they can be shown and played directly) ----- */
    favorites: function (kind) { return Core.clone(scope().favorites[kind] || []); },
    isFavorite: function (kind, id) { return (scope().favorites[kind] || []).some(function (x) { return String(x.id || x) === String(id); }); },
    toggleFavorite: function (item, kind) {
      var list = scope().favorites[kind], id = Core.idOf(item);
      var i = list.findIndex(function (x) { return String(x.id || x) === id; });
      if (i >= 0) list.splice(i, 1);
      else {
        var f = { id: id, name: String(item.name || item.title || '').slice(0, 1000), addedAt: Date.now(), category_id: String(item.category_id == null ? '' : item.category_id) };
        FAV_FIELDS.forEach(function (n) { if (item[n] != null && item[n] !== '') f[n] = String(item[n]).slice(0, n === 'stream_icon' || n === 'cover' ? 4000 : 200); });
        list.push(f);
      }
      return persist() ? i < 0 : null;
    },
    /* Applies a complete new order (move mode); ids not listed keep their relative order at the end. */
    reorderFavorites: function (kind, ids) {
      var s = scope();
      s.favorites[kind] = Core.sortBySaved(s.favorites[kind], ids.map(String), function (x) { return String(x.id || x); });
      return persist(); /* on failure persist() restores the last saved state */
    },

    /* ----- history and resume (debounced writes) ----- */
    addRecent: function (item, kind) {
      var s = scope(), id = Core.idOf(item);
      s.recent = s.recent.filter(function (x) { return x.kind !== kind || x.id !== id; });
      var r = { id: id, kind: kind, name: String(item.name || item.title || '').slice(0, 1000), category_id: String(item.category_id == null ? '' : item.category_id), series_id: String(item.parent_series_id || ''), at: stamp() };
      ['container_extension', 'season', 'episode_num'].forEach(function (n) { if (item[n] != null && item[n] !== '') r[n] = String(item[n]).slice(0, 50); });
      var cover = item.stream_icon || item.cover || item.movie_image || item.image || '';
      if (cover) r.cover = String(cover).slice(0, 4000);
      /* Episodes: series name and poster, for Continue watching. */
      if (item.series_name) r.series_name = cut(item.series_name, 1000);
      if (item.series_cover) r.series_cover = String(item.series_cover).slice(0, 4000);
      s.recent.unshift(r);
      /* Channels are capped separately so zapping never pushes movies and episodes out. */
      var lives = 0;
      s.recent = s.recent.filter(function (x) { return x.kind !== 'live' || ++lives <= 20; }).slice(0, 80);
      persistLater();
      if (kind !== 'live') notify('history');
    },
    setRecentDuration: function (kind, id, seconds) {
      var r = scope().recent.filter(function (x) { return x.kind === kind && x.id === String(id); })[0];
      if (r && isFinite(seconds) && seconds > 0) { r.duration = Math.floor(seconds); persistLater(); }
    },
    removeRecent: function (kind, id) {
      var s = scope(), k = kind + ':' + id;
      s.recent = s.recent.filter(function (x) { return !(x.kind === kind && x.id === String(id)); });
      delete s.resume[k];
      if (kind !== 'live') { delete s.sync.removed[k]; s.sync.removed[k] = stamp(); trim(s.sync.removed, 500); }
      var ok = persist();
      if (kind !== 'live') notify('history');
      return ok;
    },
    getResume: function (key) { return Number(scope().resume[key]) || 0; },
    saveResume: function (key, sec, immediate) {
      var s = scope(), r = s.resume, at = s.sync.resumeAt;
      if (sec > 15) { delete r[key]; r[key] = Math.floor(sec); } else delete r[key];
      trim(r, 500);
      delete at[key]; at[key] = stamp(); trim(at, 800);
      if (immediate) { var ok = persist(); notify('history'); return ok; }
      persistLater();
      notify('progress');
      return true;
    },
    clearHistory: function () {
      var s = scope(); s.recent = []; s.resume = {}; s.watched = {};
      s.sync = { resumeAt: {}, watchedAt: {}, removed: {}, clearedAt: stamp() };
      var ok = persist(); notify('history'); return ok;
    },
    /* Films and episodes watched to the end (key "movies:ID" / "episode:ID"), shown as WATCHED. */
    UP_NEXT: UP_NEXT,
    isWatched: function (key) { return scope().watched[key] === 1; },
    markWatched: function (key) {
      var s = scope(), w = s.watched;
      if (w[key] === 1) return true;
      w[key] = 1; s.sync.watchedAt[key] = stamp();
      trim(w, MAX_WATCHED); trim(s.sync.watchedAt, MAX_WATCHED);
      var ok = persist(); notify('history'); return ok;
    },
    /* ----- synchronisation between devices (js/sync.js) -----
       History of films and episodes with the time of every change: Continue watching (entries with
       their position), WATCHED marks, entries removed with BLUE and the time of "Clear history". */
    now: stamp,
    setClockOffset: function (ms) {
      if (!isFinite(ms) || Math.abs(ms - clockOffset) < 500) return;
      clockOffset = Math.round(ms);
      try { write(CLOCK, String(clockOffset)); } catch (e) {}
    },
    syncSnapshot: function () {
      var s = scope(), m = s.sync, resume = {}, watched = {};
      Object.keys(m.resumeAt).forEach(function (k) { resume[k] = [Number(s.resume[k]) || 0, m.resumeAt[k]]; });
      Object.keys(s.resume).forEach(function (k) { if (!resume[k]) resume[k] = [s.resume[k], 1]; });
      Object.keys(s.watched).forEach(function (k) { watched[k] = m.watchedAt[k] || 1; });
      return { v: 1, recent: Core.clone(s.recent.filter(function (x) { return x.kind !== 'live'; })), resume: resume, watched: watched, removed: Core.clone(m.removed), clearedAt: m.clearedAt };
    },
    /* Replaces the film/episode history with a merged snapshot (channels stay as they are). */
    syncApply: function (doc, scopeWas) {
      if (scopeWas && scopeWas !== scopeKey()) return false;
      var s = scope(), old = JSON.stringify([s.recent, s.resume, s.watched, s.sync]);
      var lives = s.recent.filter(function (x) { return x.kind === 'live'; });
      s.recent = doc.recent.concat(lives).sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).slice(0, 80);
      s.resume = {}; s.watched = {};
      var m = { resumeAt: {}, watchedAt: {}, removed: Core.clone(doc.removed), clearedAt: doc.clearedAt };
      Object.keys(doc.resume).forEach(function (k) { var v = doc.resume[k]; m.resumeAt[k] = v[1]; if (v[0] > 15) s.resume[k] = Math.floor(v[0]); });
      Object.keys(doc.watched).forEach(function (k) { s.watched[k] = 1; m.watchedAt[k] = doc.watched[k]; });
      s.sync = m;
      if (JSON.stringify([s.recent, s.resume, s.watched, s.sync]) === old) return false;
      return persist();
    },

    /* ----- custom order ----- */
    getOrder: function (k) { var o = scope().orders[k]; return o ? Core.clone(o) : null; },
    saveOrder: function (k, v) { scope().orders[k] = v; return persist(); },

    /* ----- backup ----- */
    exportPayload: exportPayload,
    /* Envelope: {format, version:1, sha256, payload} or, with a passphrase, the whole
       payload encrypted with AES-256-GCM: {format, version:1, encrypted:true, cipher}. */
    exportBackup: function (pass) {
      var payload = exportPayload();
      if (payload.length > MAX_STATE) return Promise.reject(new Error('Backup too large'));
      if (!pass) return Promise.resolve(JSON.stringify({ format: 'viptv-backup', version: 1, created: Date.now(), sha256: digest(payload), payload: payload }));
      return seal(payload, pass, 200000).then(function (cipher) {
        return JSON.stringify({ format: 'viptv-backup', version: 1, created: Date.now(), encrypted: true, cipher: cipher });
      });
    },
    describeBackup: function (raw) {
      var x = Core.parseJSON(raw, null);
      if (!x || x.format !== 'viptv-backup') return null;
      return { encrypted: !!x.encrypted, version: x.version, created: x.created || 0 };
    },
    /* Verifies an envelope (plain with SHA-256, or encrypted) and returns the payload string. */
    readBackup: function (raw, pass) {
      return Promise.resolve().then(function () {
        if (typeof raw !== 'string' || raw.length > 9 * 1024 * 1024) throw new Error('Backup too large');
        var x = JSON.parse(raw);
        if (!x || x.format !== 'viptv-backup' || x.version !== 1) throw new Error('Invalid envelope');
        if (x.encrypted) {
          var c = x.cipher;
          if (!Core.isObject(c) || typeof c.salt !== 'string' || typeof c.iv !== 'string' || typeof c.data !== 'string') throw new Error('Invalid envelope');
          if (!pass) throw new Error('Passphrase required');
          return unsealText(c, pass);
        }
        if (typeof x.payload !== 'string' || x.payload.length > MAX_STATE || typeof x.sha256 !== 'string' || x.sha256.length !== 44) throw new Error('Invalid envelope');
        if (!Core.sameString(digest(x.payload), x.sha256)) throw new Error('Backup integrity failure');
        return x.payload;
      });
    },
    importConfig: function (payload) {
      if (typeof payload !== 'string' || payload.length > MAX_STATE) throw new Error('Invalid backup size');
      var x = JSON.parse(payload);
      if (!x || x.schemaVersion !== 1) throw new Error('Unsupported backup version');
      var clean = validateBackup(x);
      if (db.settings.parental) clean.settings.parental = db.settings.parental;
      if (db.settings.pinLock) clean.settings.pinLock = db.settings.pinLock;
      /* The PIN is never imported: without a local PIN, child roles cannot be enforced. */
      if (!clean.settings.parental) clean.families.forEach(function (f) { f.role = 'admin'; });
      var previous = db;
      db = clean;
      if (!persist()) { db = previous; throw new Error('Storage full'); }
      session = Object.create(null);
      var creds = credentials(), keep = {};
      db.profiles.forEach(function (p) { if (creds[p.id]) keep[p.id] = creds[p.id]; });
      try { write(CREDS, JSON.stringify(keep)); } catch (e) {}
      notify('imported');
    },

    /* ----- local snapshots (kept on the TV, max 3, independent from the state key) ----- */
    snapshots: function () {
      var list = Core.parseJSON(read(SNAP), []);
      return Array.isArray(list) ? list.map(function (s, i) { return { index: i, at: s.at, encrypted: !!s.encrypted, size: (s.envelope || '').length }; }) : [];
    },
    saveSnapshot: function (envelope) {
      var list = Core.parseJSON(read(SNAP), []), info = Store.describeBackup(envelope);
      if (!Array.isArray(list)) list = [];
      list.unshift({ at: Date.now(), encrypted: !!(info && info.encrypted), envelope: envelope });
      list = list.slice(0, 3);
      var raw = JSON.stringify(list);
      while (raw.length > MAX_SNAP && list.length > 1) { list.pop(); raw = JSON.stringify(list); }
      if (raw.length > MAX_SNAP) return false;
      try { write(SNAP, raw); return true; } catch (e) { return false; }
    },
    getSnapshot: function (i) { var list = Core.parseJSON(read(SNAP), []); return Array.isArray(list) && list[i] ? list[i].envelope : null; },
    removeSnapshot: function (i) {
      var list = Core.parseJSON(read(SNAP), []);
      if (!Array.isArray(list) || !list[i]) return false;
      list.splice(i, 1);
      try { write(SNAP, JSON.stringify(list)); return true; } catch (e) { return false; }
    },

    /* How live TV last played successfully on this TV ("mse|ts", "native|m3u8"…). */
    liveEngine: function () { var s = storage(); try { var v = s ? s.getItem(LIVE_ENGINE) : ''; return /^[a-z]{1,8}\|[a-z0-9]{0,8}$/.test(v || '') ? v : ''; } catch (e) { return ''; } },
    setLiveEngine: function (v) { var s = storage(); try { if (s && /^[a-z]{1,8}\|[a-z0-9]{0,8}$/.test(v)) s.setItem(LIVE_ENGINE, v); } catch (e) {} },
    reset: function () {
      db = fresh(); session = Object.create(null);
      remove(CREDS); remove(LIVE_ENGINE); remove(CLOCK); remove('viptv.syncDevice'); remove('viptv.syncState'); clockOffset = 0; dropCache();
      persist();
      if (w.VIPTVHealth) w.VIPTVHealth.clear(function () { return true; });
    },
    _validateBackup: validateBackup
  };
  w.VIPTVStore = Store;
}(window));
