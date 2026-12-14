/* Application services: provider connection, catalog cache, parental control, playback. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, Mock = window.VIPTVMock;
  var I18n = window.VIPTVI18n, UI = window.VIPTVUI, Guide = window.VIPTVGuide, t = I18n.t;
  var FAV = '__fav', ORDER_LIVE = 'live', ORDER_MEDIA = 'media';

  var App = window.VIPTVApp = {
    version: window.VIPTVBoot ? window.VIPTVBoot.VERSION : '', versionName: window.VIPTVBoot ? window.VIPTVBoot.VERSION_NAME : '', appName: window.VIPTVBoot ? window.VIPTVBoot.NAME : 'VIPTV WebOS', api: null, demo: true, profile: null, epg: null, epoch: 0,
    categoriesRaw: { live: [], movies: [], series: [] }, catNames: { live: {}, movies: {}, series: {} },
    cache: { live: Object.create(null), movies: Object.create(null), series: Object.create(null) },
    cacheOrder: [], cacheBytes: 0, pending: Object.create(null),
    viewState: Object.create(null), zapList: null, connecting: 0, FAV: FAV
  };

  /* ---------- Catalog cache ---------- */
  function budget() { return Core.clamp(Number(Store.getSettings().cacheMiB) || 12, 4, 24) * 1024 * 1024; }
  App.invalidate = function () {
    App.epoch++;
    if (App.api) App.api.cancel();
    App.cache = { live: Object.create(null), movies: Object.create(null), series: Object.create(null) };
    App.cacheOrder = []; App.cacheBytes = 0; App.pending = Object.create(null);
    App.categoriesRaw = { live: [], movies: [], series: [] }; App.catNames = { live: {}, movies: {}, series: {} };
    App.viewState = Object.create(null); App.zapList = null; App.last = null;
    App.epg = App.api ? new Guide.Service(App.api) : null;
    if (App.demo) ['live', 'movies', 'series'].forEach(function (k) { App.setCategories(k, Mock.categories(k)); });
  };
  /* Returns false when the category is larger than the whole budget: it is then shown but not
     kept in the cache (it would evict everything else), instead of being refused. */
  function touch(kind, id) {
    var key = kind + '|' + id, old = null;
    for (var i = 0; i < App.cacheOrder.length; i++) if (App.cacheOrder[i].key === key) { old = App.cacheOrder[i]; break; }
    if (old) { App.cacheOrder.splice(App.cacheOrder.indexOf(old), 1); App.cacheOrder.push(old); }
    else {
      var bytes = Core.estimateBytes(App.cache[kind][id], budget() + 1);
      if (bytes > budget()) { delete App.cache[kind][id]; return false; }
      App.cacheOrder.push({ key: key, kind: kind, id: id, bytes: bytes });
      App.cacheBytes += bytes;
    }
    var limit = Core.clamp(Number(Store.getSettings().cacheLimit) || 4, 1, 12);
    while (App.cacheOrder.length > limit || App.cacheBytes > budget()) {
      var x = App.cacheOrder.shift();
      delete App.cache[x.kind][x.id];
      App.cacheBytes -= x.bytes;
    }
    return true;
  }
  App.cacheTouch = touch;

  App.categories = function (kind) {
    if (App.demo) { App.setCategories(kind, Mock.categories(kind)); return Promise.resolve(App.categoriesFor(kind)); }
    if (!App.api) return Promise.resolve([]);
    if (App.categoriesRaw[kind].length) return Promise.resolve(App.categoriesFor(kind));
    var epoch = App.epoch, key = 'cats|' + kind;
    if (App.pending[key]) return App.pending[key];
    var p = App.api.getCategories(kind).then(function (cats) {
      if (epoch !== App.epoch) return [];
      delete App.pending[key];
      App.setCategories(kind, cats);
      return App.categoriesFor(kind);
    }, function (e) { delete App.pending[key]; throw e; });
    App.pending[key] = p;
    return p;
  };
  App.setCategories = function (kind, cats) {
    App.categoriesRaw[kind] = cats || [];
    var names = {};
    App.categoriesRaw[kind].forEach(function (c) { names[String(c.category_id)] = c.category_name; });
    App.catNames[kind] = names;
  };
  var UNCATEGORIZED = window.VIPTVApi.UNCATEGORIZED; /* M3U entries without a group */
  App.categoryName = function (kind, id) {
    var n = App.catNames[kind === 'episode' ? 'series' : kind][String(id)];
    if (n) return n;
    if (id === UNCATEGORIZED) return t('cat.uncategorized');
    return '';
  };
  /* Categories in the user's order, with the virtual Favorites category first. */
  App.categoriesFor = function (kind) {
    var saved = App.orderFor(kind).cats;
    var list = Core.sortBySaved(App.categoriesRaw[kind], saved, function (c) { return String(c.category_id); }).map(function (c) {
      return { category_id: String(c.category_id), category_name: c.category_name || (c.category_id === UNCATEGORIZED ? t('cat.uncategorized') : '#' + c.category_id) };
    });
    if (App.categoriesRaw[kind].length || Store.favorites(kind).length) list.unshift({ category_id: FAV, category_name: t('cat.favorites'), virtual: true });
    return list;
  };
  App.orderFor = function (kind) {
    if (kind === 'live') { var o = Store.getOrder(ORDER_LIVE) || {}; return { cats: Array.isArray(o.cats) ? o.cats : [], items: Core.isObject(o.ch) ? o.ch : {} }; }
    var m = Store.getOrder(ORDER_MEDIA) || {}, k = m[kind] || {};
    return { cats: Array.isArray(k.cats) ? k.cats : [], items: Core.isObject(k.items) ? k.items : {} };
  };
  /* items: the full desired order of a category; only the prefix that differs from the provider's
     order is stored (Core.orderPrefix), so the saved state stays small. */
  App.saveOrder = function (kind, cats, catId, items) {
    if (catId && items) {
      var natural = App.rawItems(kind, catId);
      if (natural) items = Core.orderPrefix(items, natural.map(Core.idOf));
    }
    if (kind === 'live') {
      var o = Store.getOrder(ORDER_LIVE) || { cats: [], ch: {} };
      o.cats = Array.isArray(o.cats) ? o.cats : []; o.ch = Core.isObject(o.ch) ? o.ch : {};
      if (cats) o.cats = cats;
      if (catId && items) { if (items.length) o.ch[catId] = items; else delete o.ch[catId]; }
      return Store.saveOrder(ORDER_LIVE, o);
    }
    var m = Store.getOrder(ORDER_MEDIA) || {};
    m[kind] = m[kind] || { cats: [], items: {} };
    m[kind].cats = Array.isArray(m[kind].cats) ? m[kind].cats : []; m[kind].items = Core.isObject(m[kind].items) ? m[kind].items : {};
    if (cats) m[kind].cats = cats;
    if (catId && items) { if (items.length) m[kind].items[catId] = items; else delete m[kind].items[catId]; }
    return Store.saveOrder(ORDER_MEDIA, m);
  };
  /* Favorite entries as catalog items (metadata saved with the favorite). */
  App.favoriteItems = function (kind) {
    return Store.favorites(kind).map(function (f) {
      if (typeof f === 'string') f = { id: f, name: '' };
      var item = Object.assign({}, f);
      if (kind === 'series') item.series_id = f.id; else item.stream_id = f.id;
      if (App.api && App.api.type === 'm3u') {
        var known = App.api.lookup(kind === 'live' ? 'live' : 'media', f.id);
        /* The catalog entry itself: M3U entries read url/stream_icon through getters, which a copy would lose. */
        if (known) item = known;
      }
      return item;
    });
  };
  /* Items of a category in the provider's order (null if not loaded): the base of the custom order. */
  App.rawItems = function (kind, categoryId) {
    var id = String(categoryId);
    if (id === FAV) return null;
    if (Object.prototype.hasOwnProperty.call(App.cache[kind], id)) return App.cache[kind][id];
    if (App.last && App.last.kind === kind && App.last.id === id) return App.last.rows;
    return null;
  };
  /* Items of a category, in the user's order. M3U categories are already in memory (the whole
     playlist is), so they are not cached again; Xtream categories use the LRU cache, and one larger
     than the whole budget is shown without being cached. */
  App.loadCategory = function (kind, categoryId, tag) {
    var id = String(categoryId);
    if (id === FAV) return Promise.resolve(App.favoriteItems(kind));
    var order = function (rows) { return Core.sortBySaved(rows, App.orderFor(kind).items[id], Core.idOf); };
    if (Object.prototype.hasOwnProperty.call(App.cache[kind], id)) { touch(kind, id); return Promise.resolve(order(App.cache[kind][id])); }
    var epoch = App.epoch, key = kind + '|' + id;
    if (App.pending[key]) return App.pending[key].then(order);
    var source = App.demo ? Promise.resolve(Mock.items(kind, id)) : App.api ? App.api.getCategoryItems(kind, id, tag || 'view') : Promise.resolve([]);
    var p = source.then(function (rows) {
      if (App.pending[key] === p) delete App.pending[key];
      if (epoch !== App.epoch) throw new Error('Request cancelled');
      rows = Array.isArray(rows) ? rows : [];
      App.last = { kind: kind, id: id, rows: rows };
      if (!(App.api && App.api.type === 'm3u')) { App.cache[kind][id] = rows; touch(kind, id); }
      return rows;
    }, function (e) { if (App.pending[key] === p) delete App.pending[key]; throw e; });
    App.pending[key] = p;
    return p.then(order);
  };
  /* ---------- Search in Movies and Series (whole section, from 3 letters) ----------
     The full list of the section is downloaded once per playlist and kept with a normalized copy
     of each title (lower case, no accents), so each letter typed only scans memory. */
  function searchKey(s) {
    s = String(s || '').toLowerCase();
    if (s.normalize) { try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) {} }
    return s;
  }
  App.searchKey = searchKey;
  App.searchIndex = function (kind) {
    var c = App.searchCache;
    if (!c || c.epoch !== App.epoch) c = App.searchCache = { epoch: App.epoch };
    if (c[kind]) return c[kind];
    var source = App.demo ? Promise.resolve(Mock.all(kind)) : App.api ? App.api.getAllItems(kind, 'search') : Promise.resolve([]);
    var p = c[kind] = source.then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      var keys = new Array(rows.length);
      for (var i = 0; i < rows.length; i++) keys[i] = searchKey(rows[i].name || rows[i].title);
      return { rows: rows, keys: keys };
    }, function (e) { if (c[kind] === p) delete c[kind]; throw e; });
    return p;
  };
  /* Titles containing every word typed; titles starting with the text come first. */
  App.searchMatches = function (index, query, limit) {
    var q = searchKey(query).trim(), words = q.split(/\s+/).filter(Boolean), first = [], rest = [], max = limit || 1000;
    if (!words.length) return [];
    for (var i = 0; i < index.keys.length && first.length < max; i++) {
      var k = index.keys[i], ok = true;
      for (var w = 0; w < words.length && ok; w++) ok = k.indexOf(words[w]) >= 0;
      if (ok) (k.indexOf(q) === 0 ? first : rest).push(index.rows[i]);
    }
    return first.concat(rest).slice(0, max);
  };
  /* Family switch: favorites/history differ, so per-view state is reset (catalog cache is kept). */
  App.invalidateScope = function () { App.viewState = Object.create(null); App.zapList = null; };
  App.cancelView = function () { if (App.api) { App.api.cancel('view'); App.api.cancel('epg'); App.api.cancel('detail'); } };

  /* ---------- Provider ---------- */
  /* persistCache: the parsed M3U playlist may be kept in IndexedDB only for "saved on this TV". */
  App.apiOptions = function (persistCache) {
    var s = Store.getSettings();
    return { blockHttpContent: s.blockHttpContent === true, m3uMiB: s.m3uMiB || 128, persistCache: persistCache === true };
  };
  App.connect = function (config, options) {
    options = options || {};
    if (!options.startup) App.stopStartupRetry();
    var token = ++App.connecting, api;
    try { api = window.VIPTVApi.create(config, App.apiOptions(options.remember === true)); }
    catch (e) { return Promise.reject(e); }
    if (App.pendingApi) App.pendingApi.cancel();
    App.pendingApi = api;
    UI.busy(t('connect.checking'));
    return Store.identify(config, options).then(function (checked) {
      options = checked;
      if (token !== App.connecting) throw new Error('Request cancelled');
      return api.authenticate(function (n) { if (token === App.connecting) UI.busy(t('connect.loadingPlaylist', { n: n })); }, { fresh: !!options.fresh });
    }).then(function (profile) {
      if (token !== App.connecting) throw new Error('Request cancelled');
      if (UI.player) UI.player.close();
      App.lockParental();
      Store.saveProvider(config, options);
      if (App.api && App.api !== api) App.api.cancel();
      App.pendingApi = null; App.api = api; App.profile = profile; App.demo = false;
      App.syncConfig = config; // pairing data for the synchronisation (js/sync.js), kept only in memory
      if (window.VIPTVSync) window.VIPTVSync.soon(2000);
      App.invalidate();
      UI.busy('');
      if (api.stats.rejectedHttp) UI.toast(t('connect.httpSkipped', { n: api.stats.rejectedHttp }));
      ['live', 'movies', 'series'].forEach(function (k) { App.categories(k).catch(function () {}); });
      return profile;
    }).catch(function (e) {
      if (token === App.connecting) { App.pendingApi = null; UI.busy(''); }
      throw e;
    });
  };
  /* Errors worth retrying at start: the network may not be up yet right after the TV turns on. */
  App.retryable = function (e) { return /network|timeout|HTTP 5\d\d|offline/i.test(String(e && e.message || '')); };
  /* Automatic connection at start, with retries (3 s, 6 s, 15 s, 30 s, 60 s) and an immediate
     retry when the TV reports that the network is back. */
  var startupTimer = 0, startupJob = null;
  App.startupPending = false;
  App.stopStartupRetry = function () { clearTimeout(startupTimer); startupTimer = 0; startupJob = null; App.startupPending = false; };
  App.startupConnect = function (start) {
    var delays = [3000, 6000, 15000, 30000, 60000], attempt = 0, job = {};
    App.stopStartupRetry();
    startupJob = job; App.startupPending = true; App.startupName = start.name || '';
    function once() {
      if (startupJob !== job) return;
      startupTimer = 0;
      App.connect(start.config, { id: start.id, remember: true, startup: true }).then(function () {
        if (startupJob !== job) return;
        App.stopStartupRetry(); UI.refresh();
      }, function (e) {
        if (startupJob !== job || /cancel/i.test(e && e.message)) return;
        if (App.retryable(e) && attempt < delays.length) {
          var d = delays[attempt++];
          UI.toast(t('start.retrying', { n: d / 1000 }));
          startupTimer = setTimeout(once, d);
          return;
        }
        App.stopStartupRetry();
        UI.toast(t('start.connectFailed') + ' ' + App.connectMessage(e));
        UI.refresh();
      });
    }
    job.now = function () { if (startupTimer) { clearTimeout(startupTimer); once(); } };
    once();
  };
  window.addEventListener('online', function () { if (startupJob) startupJob.now(); });
  App.connectMessage = function (e) {
    var s = String(e && e.message || '');
    if (/HLS manifest/.test(s)) return t('connect.err.hls');
    if (/expired/i.test(s)) return t('connect.err.expired');
    if (/banned|disabled|account/i.test(s)) return t('connect.err.account', { status: e.status || '' });
    if (/rejected|Missing credentials/i.test(s)) return t('connect.err.credentials');
    if (/Empty playlist/.test(s)) return t('connect.err.empty');
    if (/Invalid playlist/.test(s)) return t('connect.err.playlist');
    if (/Invalid URL/i.test(s)) return t('connect.err.url');
    if (/Playlist too large|Response too large/.test(s)) return t('connect.err.size');
    if (/HTTPS/.test(s)) return t('connect.err.https');
    if (/Timeout/.test(s)) return t('err.timeout');
    if (/cancel/i.test(s)) return t('err.cancelled');
    if (/Storage/.test(s)) return t('err.storage');
    return t('connect.err.network');
  };
  App.disconnect = function () {
    App.stopStartupRetry();
    App.connecting++;
    if (UI.player) UI.player.close();
    Store.clearProvider();
    if (App.api) App.api.cancel();
    App.api = null; App.profile = null; App.demo = true; App.syncConfig = null;
    App.lockParental();
    App.invalidate();
  };
  App.unlockAndConnect = function (pid, name) {
    return UI.prompt({ title: t('unlock.title'), text: t('unlock.text', { name: name || '' }), type: 'password', label: t('unlock.passphrase'), ok: t('unlock.ok') }).then(function (pass) {
      if (pass === null) return false;
      UI.busy(t('unlock.working'));
      return Store.unlock(pid, pass).then(function (c) {
        UI.busy('');
        return App.connect(c, { id: pid, keepVault: true }).then(function () { return true; });
      }, function (e) {
        UI.busy('');
        UI.toast(/Wrong passphrase/.test(e && e.message) ? t('unlock.wrong') : t('err.crypto'));
        return App.unlockAndConnect(pid, name);
      });
    });
  };
  /* Refresh catalog: the provider is asked again (Xtream: account and expiry; M3U: the playlist is
     downloaded again, ignoring the cache), then the categories are reloaded. Rejects on failure. */
  App.refreshCatalog = function () {
    if (App.demo || !App.api) { App.invalidate(); return Promise.resolve(); }
    var api = App.api, token = ++App.connecting;
    return api.authenticate(function (n) { if (token === App.connecting) UI.busy(t('connect.loadingPlaylist', { n: n })); }, { fresh: true }).then(function (profile) {
      if (token !== App.connecting || App.api !== api) throw new Error('Request cancelled');
      App.profile = profile;
      App.invalidate();
      return Promise.all(['live', 'movies', 'series'].map(function (k) { return App.categories(k); }));
    });
  };
  App.expiry = function () {
    var info = App.profile && App.profile.user_info, raw = info && info.exp_date;
    if (App.demo) return { label: t('home.mode'), value: t('home.demo') };
    if (App.api && App.api.type === 'm3u') return { label: t('home.expiry'), value: t('home.expiryUnknown') };
    if (raw === null || raw === undefined || raw === '' || Number(raw) === 0) return { label: t('home.expiry'), value: t('home.expiryNever') };
    var days = Math.ceil((Number(raw) * 1000 - Date.now()) / 86400000);
    if (!isFinite(days)) return { label: t('home.expiry'), value: t('home.expiryUnknown') };
    if (days < 0) return { label: t('home.expiry'), value: t('home.expired') };
    return { label: t('home.expiresIn'), value: I18n.plural('unit.days', days) };
  };

  /* ---------- Parental control ---------- */
  var unlockUntil = 0, unlockScope = '';
  App.lockParental = function () { unlockUntil = 0; unlockScope = ''; };
  App.parentalPolicy = function () { return Store.getSettings().parental || null; };
  /* Protected: everything ("Protect all content") or the categories chosen in the settings. */
  App.isRestricted = function (item, kind) {
    var p = App.parentalPolicy();
    if (!p || !item) return false;
    if (p.blockAll) return true;
    var k = kind === 'episode' ? 'series' : kind === 'replay' ? 'live' : kind, cid = String(item.category_id == null ? '' : item.category_id);
    var cats = p.categories || [];
    return !!cid && (cats.indexOf(cid) >= 0 || cats.indexOf(k + ':' + cid) >= 0);
  };
  App.verifyPin = function (pin) {
    var p = App.parentalPolicy();
    if (!p) return Promise.resolve(true);
    var s = Store.getSettings(), lock = s.pinLock || { failures: 0, until: 0 };
    if (Date.now() < lock.until) return Promise.resolve(false);
    var failures = lock.until && Date.now() >= lock.until ? 0 : lock.failures || 0;
    /* The failure is recorded before verifying, so cutting power does not reset the counter. */
    if (!Store.saveSettings({ pinLock: { failures: Math.min(5, failures + 1), until: failures + 1 >= 5 ? Date.now() + 300000 : 0 } })) return Promise.resolve(false);
    return Store.pinHash(pin, p.salt, Number(p.iter)).then(function (h) {
      var ok = Core.sameString(h, p.hash);
      if (ok && !Store.saveSettings({ pinLock: { failures: 0, until: 0 } })) return false;
      return ok;
    });
  };
  App.askPin = function (title) {
    return UI.prompt({ title: title || t('pin.title'), type: 'password', inputmode: 'numeric', maxlength: 8, label: t('pin.label'), ok: t('common.ok') }).then(function (pin) {
      if (pin === null) return false;
      return App.verifyPin(pin).then(function (ok) {
        if (!ok) {
          var lock = Store.getSettings().pinLock || {};
          UI.toast(Date.now() < (lock.until || 0) ? t('pin.locked') : t('pin.wrong'));
        }
        return ok;
      });
    });
  };
  App.checkParental = function (item, kind) {
    if (!App.isRestricted(item, kind)) return Promise.resolve(true);
    if (Store.familyRole() === 'child') { UI.toast(t('pin.childBlocked')); return Promise.resolve(false); }
    if (unlockScope === Store.scopeKey() && Date.now() < unlockUntil) return Promise.resolve(true);
    return App.askPin().then(function (ok) { if (ok) { unlockScope = Store.scopeKey(); unlockUntil = Date.now() + 300000; } return ok; });
  };
  App.displayName = function (item, kind) {
    if (App.isRestricted(item, kind)) return t('item.protected');
    return item.name || item.title || (kind === 'live' ? t('item.untitledChannel') : t('item.untitled'));
  };

  /* ---------- Favorites ---------- */
  App.toggleFavorite = function (item, kind) {
    if (!item || kind === 'episode') return null;
    var added = Store.toggleFavorite(item, kind);
    if (added === null) UI.toast(t('err.storage'));
    else UI.toast(added ? t('fav.added') : t('fav.removed'));
    return added;
  };

  /* ---------- Playback ---------- */
  function Api() { return window.VIPTVApi; }
  App.resumeKey = function (item, kind) { return kind + ':' + Core.idOf(item); };
  function unique(list) {
    var key = function (x) { return (x.engine || '') + '|' + x.url; };
    return list.filter(function (x, i, a) { return App.api.acceptsStream(x.url) && a.findIndex(function (y) { return key(y) === key(x); }) === i; });
  }
  /* The way of playing live TV that last worked (e.g. "mse|ts") is tried first next time, so a
     format the TV or the provider refuses does not cost a failed attempt on every channel. */
  function engineKey(c) { return (c.engine || 'native') + '|' + (c.format || ''); }
  App.liveWorked = function (c) { if (c && engineKey(c) !== Store.liveEngine()) Store.setLiveEngine(engineKey(c)); };
  function preferWorking(list) {
    var k = Store.liveEngine();
    if (!k) return list;
    return list.filter(function (c) { return engineKey(c) === k; }).concat(list.filter(function (c) { return engineKey(c) !== k; }));
  }
  /* Channels whose codec MSE refused in this session (e.g. H.265): MSE is tried last for them. */
  var mseRefused = Object.create(null);
  App.mseRefused = function (item) { if (item) mseRefused[String(Core.idOf(item))] = true; };
  function mseLast(item, list) {
    if (!mseRefused[String(Core.idOf(item))]) return list;
    return list.filter(function (c) { return c.engine !== 'mse'; }).concat(list.filter(function (c) { return c.engine === 'mse'; }));
  }
  /* Candidate streams, in order: the provider's own URLs, then the item's direct_source / url
     (a dead direct_source would otherwise cost a full startup timeout), then, for channels, the
     automatic alternatives. Used by App.play and by zapping in the player. */
  App.liveCandidates = function (item, list) {
    var s = Store.getSettings(), c = App.api.getLiveCandidates(item.stream_id, s.liveFormats), direct = Core.safeURL(item.url || item.direct_source);
    if (direct) c = c.concat(App.api.type === 'm3u' ? Api().liveSources(direct) : [{ url: direct }]);
    c = mseLast(item, preferWorking(unique(c)));
    if (s.autoAlternative) c = c.concat(App.alternatives(item, list));
    return c;
  };
  App.mediaCandidates = function (item, kind) {
    var c = App.api.getMediaCandidates(item, kind, Store.getSettings().vodFormats), direct = Core.safeURL(item.url || item.direct_source);
    if (direct) c.push({ url: direct });
    return unique(c);
  };
  /* context: list (zapping list), queue (episodes), fromStart, preview (running Live preview engine
     of the same channel, taken over by the player without reconnecting). */
  App.play = function (item, kind, context) {
    context = context || {};
    var preview = context.preview || null;
    function drop() { if (preview) { preview.stop(); preview = null; } }
    if (!item) { drop(); return Promise.resolve(false); }
    return App.checkParental(item, kind).then(function (ok) {
      if (!ok) { drop(); return false; }
      if (kind === 'series') { UI.go('series-detail', { item: item }); return true; }
      if (App.demo || !App.api) { drop(); UI.alert({ title: t('demo.title'), text: t('demo.play') }); return false; }
      var candidates = kind === 'live' ? App.liveCandidates(item, context.list) : App.mediaCandidates(item, kind);
      if (!candidates.length) { drop(); UI.toast(t('player.noStream')); return false; }
      if (kind === 'live') App.zapList = context.list && context.list.length ? context.list : (App.zapList || [item]);
      var resume = kind === 'live' ? 0 : Store.getResume(App.resumeKey(item, kind));
      var choose = resume > 15 && !context.fromStart ? UI.dialog({ title: App.displayName(item, kind), buttons: [
        { label: t('player.resumeFrom', { time: Core.formatTime(resume) }), value: 'resume', primary: true },
        { label: t('player.fromStart'), value: 'start' }, { label: t('common.cancel'), value: null }] }) : Promise.resolve(context.fromStart ? 'start' : 'resume');
      return choose.then(function (mode) {
        if (!mode) { drop(); return false; }
        UI.player.open(item, kind, candidates, { resume: mode === 'start' ? 0 : resume, queue: context.queue || null, preview: preview });
        return true;
      });
    });
  };
  /* Replay of a past programme (Xtream archive): a seekable recording, not saved in the history. */
  App.playReplay = function (item, prog) {
    if (!item || !prog) return Promise.resolve(false);
    return App.checkParental(item, 'live').then(function (ok) {
      if (!ok) return false;
      if (App.demo || !App.api) { UI.alert({ title: t('demo.title'), text: t('demo.play') }); return false; }
      var candidates = unique(App.api.getReplayCandidates(item, prog));
      if (!candidates.length) { UI.toast(t('replay.unavailable')); return false; }
      UI.player.open(item, 'replay', candidates, { programme: prog });
      return true;
    });
  };
  App.alternatives = function (item, list) {
    if (!item.epg_channel_id || !list) return [];
    var out = [];
    list.forEach(function (x) {
      if (x !== item && Core.idOf(x) !== Core.idOf(item) && x.epg_channel_id === item.epg_channel_id && String(x.name).toLowerCase() === String(item.name).toLowerCase() && !App.isRestricted(x, 'live')) {
        out = out.concat(App.api.getLiveCandidates(x.stream_id, Store.getSettings().liveFormats));
      }
    });
    return out.slice(0, 4);
  };
  App.zap = function (delta, current) {
    var list = App.zapList || [];
    if (!list.length || !current) return null;
    var id = Core.idOf(current), i = list.findIndex(function (x) { return Core.idOf(x) === id; });
    if (i < 0) return null;
    for (var step = 1; step <= list.length; step++) {
      var next = list[(i + delta * step + list.length * step) % list.length];
      if (!App.isRestricted(next, 'live')) return next;
    }
    return null;
  };
  /* Channel number: searched by the channel's own number (never by position) in the zapping list,
     then in the other loaded categories, then in the whole M3U playlist.
     Returns {item, list, catId} or null; catId is set when the channel is in another category. */
  App.findNumber = function (num) {
    var n = String(num);
    function scan(list) { for (var i = 0; list && i < list.length; i++) if (String(list[i].num) === n) return list[i]; return null; }
    var found = scan(App.zapList);
    if (found) return { item: found, list: App.zapList, catId: '' };
    var ids = Object.keys(App.cache.live);
    for (var k = 0; k < ids.length; k++) if ((found = scan(App.cache.live[ids[k]]))) return { item: found, list: App.cache.live[ids[k]], catId: ids[k] };
    var hit = App.api && App.api.lookupNumber ? App.api.lookupNumber(n) : null;
    return hit ? { item: hit.item, list: hit.list, catId: String(hit.item.category_id) } : null;
  };
  /* Player: the channel's category becomes the zapping list when it was found elsewhere. */
  App.byNumber = function (num) {
    var f = App.findNumber(num);
    if (!f) return null;
    if (f.list && f.list !== App.zapList) App.zapList = f.list;
    return f.item;
  };

  /* ---------- Navigation hooks ---------- */
  App.onNavigate = function () { App.cancelView(); };

  /* ---------- Start ---------- */
  App.init = function () {
    I18n.setLang(Store.getSettings().language || 'en', true);
    Store.onEvent(function (kind) {
      if (kind === 'storage-full') UI.toast(t('err.storage'));
      if ((kind === 'settings' || kind === 'imported') && window.VIPTVBoot) window.VIPTVBoot.applyTheme(Store.getSettings().theme, Store.getSettings().accent);
    });
    if (window.VIPTVBoot) window.VIPTVBoot.applyTheme(Store.getSettings().theme, Store.getSettings().accent);
    App.invalidate();
    if (!Store.getSettings().onboarded && !Store.getProfiles().length) { UI.go('welcome', null, { root: true }); return; }
    var start = Store.startup();
    if (start.action === 'connect') App.startupConnect({ id: start.id, config: start.config, name: (Store.activeProfile() || {}).name });
    UI.go('home', null, { root: true });
    if (start.action === 'unlock') {
      App.unlockAndConnect(start.id, start.name).then(function (ok) { if (ok) UI.refresh(); }).catch(function (e) { UI.toast(App.connectMessage(e)); });
    }
  };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { Store.flush(); App.lockParental(); }
  });
  window.addEventListener('pagehide', function () { Store.flush(); });
}(window, document));
