/* Persistent cache in IndexedDB (available in Chromium 53) for data too large for localStorage:
   the parsed M3U playlist. Every call resolves (never rejects): without IndexedDB, or on any
   error, get() resolves null and put()/remove()/clear() resolve false, so callers simply fall
   back to downloading again. */
(function (window) {
  'use strict';
  var DB = 'viptv.cache', STORE = 'entries', VERSION = 1, opening = null;

  function open() {
    if (opening) return opening;
    opening = new Promise(function (resolve) {
      var idb = null;
      try { idb = window.indexedDB; } catch (_) {}
      if (!idb) { resolve(null); return; }
      var req;
      try { req = idb.open(DB, VERSION); } catch (_) { resolve(null); return; }
      req.onupgradeneeded = function () {
        try { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); } catch (_) {}
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
      req.onblocked = function () { resolve(null); };
    }).then(function (db) { if (!db) opening = null; return db; });
    return opening;
  }
  function run(mode, fn, fallback) {
    return open().then(function (db) {
      if (!db) return fallback;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE, mode), store = tx.objectStore(STORE), req = fn(store), out = fallback;
          if (req) req.onsuccess = function () { out = mode === 'readonly' ? (req.result === undefined ? null : req.result) : true; };
          tx.oncomplete = function () { resolve(out); };
          tx.onerror = tx.onabort = function () { resolve(fallback); };
        } catch (_) { resolve(fallback); }
      });
    });
  }

  window.VIPTVCache = {
    get: function (key) { return run('readonly', function (s) { return s.get(key); }, null); },
    put: function (key, value) { return run('readwrite', function (s) { return s.put(value, key); }, false); },
    remove: function (key) { return run('readwrite', function (s) { return s['delete'](key); }, false); },
    clear: function () { return run('readwrite', function (s) { return s.clear(); }, false); }
  };
}(window));
