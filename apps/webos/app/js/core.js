/* VIPTV core utilities.
   Language level: ES5 syntax plus the ES2015 library APIs available in Chromium 53
   (webOS 4.0): Promise, Map, Set, Object.assign, Array.from, TypedArray.from. */
(function (window) {
  'use strict';
  var Core = {};

  /* Remote control key codes (LG webOS) with desktop equivalents. */
  Core.KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 461, ESC: 27, BACKSPACE: 8,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, STOP: 413, REWIND: 412, FORWARD: 417,
    CH_UP: 33, CH_DOWN: 34, INFO: 457
  };
  Core.keyName = function (e) {
    var k = e.keyCode, K = Core.KEY;
    if (k === K.LEFT || e.key === 'ArrowLeft') return 'left';
    if (k === K.RIGHT || e.key === 'ArrowRight') return 'right';
    if (k === K.UP || e.key === 'ArrowUp') return 'up';
    if (k === K.DOWN || e.key === 'ArrowDown') return 'down';
    if (k === K.ENTER) return 'enter';
    if (k === K.BACK || k === K.ESC) return 'back';
    if (k === K.BACKSPACE) return 'backspace';
    if (k === K.RED || e.key === 'ColorF0Red') return 'red';
    if (k === K.GREEN || e.key === 'ColorF1Green') return 'green';
    if (k === K.YELLOW || e.key === 'ColorF2Yellow') return 'yellow';
    if (k === K.BLUE || e.key === 'ColorF3Blue') return 'blue';
    if (k === K.PLAY || e.key === 'MediaPlay') return 'play';
    if (k === K.PAUSE || e.key === 'MediaPause') return 'pause';
    if (k === K.PLAYPAUSE || e.key === 'MediaPlayPause') return 'playpause';
    if (k === K.STOP || e.key === 'MediaStop') return 'stop';
    if (k === K.REWIND || e.key === 'MediaRewind') return 'rewind';
    if (k === K.FORWARD || e.key === 'MediaFastForward') return 'forward';
    if (k === K.CH_UP || e.key === 'ChannelUp' || e.key === 'PageUp') return 'chup';
    if (k === K.CH_DOWN || e.key === 'ChannelDown' || e.key === 'PageDown') return 'chdown';
    if (k === K.INFO) return 'info';
    if (k >= 48 && k <= 57) return 'digit';
    if (k >= 96 && k <= 105) return 'digit';
    return '';
  };
  Core.digitOf = function (e) { return e.keyCode >= 96 ? e.keyCode - 96 : e.keyCode - 48; };

  Core.escapeHTML = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* Accepts only absolute http(s) URLs without credentials or control characters. */
  Core.safeURL = function (value) {
    var s = String(value == null ? '' : value).trim();
    if (!s || s.length > 8192 || /[\\\x00-\x20\x7f]/.test(s)) return '';
    try {
      var u = new URL(s);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && u.hostname && !u.username && !u.password) return u.href;
    } catch (_) {}
    return '';
  };
  Core.isHTTPS = function (url) { return /^https:\/\//i.test(String(url || '')); };

  /* Rough, conservative size estimate of a JS value (strings counted as UTF-16). */
  Core.estimateBytes = function (value, cap) {
    var stack = [value], n = 0, seen = new WeakSet();
    cap = cap || Infinity;
    while (stack.length && n <= cap) {
      var v = stack.pop();
      if (typeof v === 'string') n += 24 + v.length * 2;
      else if (v && typeof v === 'object') {
        if (seen.has(v)) continue;
        seen.add(v);
        n += 64;
        var keys = Object.keys(v);
        for (var i = 0; i < keys.length; i++) { n += 24 + keys[i].length * 2; stack.push(v[keys[i]]); }
      } else n += 16;
    }
    return n;
  };

  /* Maps internal errors to short, fixed messages: provider text is never shown. */
  Core.errorKey = function (error) {
    var s = String(error && error.message || error || '');
    if (/^HTTP [0-9]{3}$/.test(s)) return { key: 'err.http', vars: { code: s.slice(5) } };
    if (/cancel/i.test(s)) return { key: 'err.cancelled' };
    if (/timeout/i.test(s)) return { key: 'err.timeout' };
    if (/too large|limit/i.test(s)) return { key: 'err.tooLarge' };
    if (/invalid url/i.test(s)) return { key: 'err.url' };
    if (/https/i.test(s)) return { key: 'err.https' };
    if (/schema|invalid/i.test(s)) return { key: 'err.invalid' };
    if (/expired|banned|disabled|account/i.test(s)) return { key: 'err.account' };
    if (/auth|credential/i.test(s)) return { key: 'err.auth' };
    return { key: 'err.network' };
  };

  Core.idOf = function (item) {
    if (!item) return '';
    return String(item.stream_id != null ? item.stream_id : (item.series_id != null ? item.series_id : (item.id != null ? item.id : item.url || '')));
  };
  Core.pad = function (n) { return n < 10 ? '0' + n : String(n); };
  Core.clock = function (ms) { var d = new Date(ms); return Core.pad(d.getHours()) + ':' + Core.pad(d.getMinutes()); };
  Core.formatTime = function (seconds) {
    var n = Math.max(0, Math.floor(Number(seconds) || 0)), h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
    return (h ? h + ':' + Core.pad(m) : String(m)) + ':' + Core.pad(s);
  };
  Core.parseJSON = function (value, fallback) { try { return JSON.parse(value); } catch (e) { return fallback; } };
  Core.clone = function (value) { return value == null ? value : JSON.parse(JSON.stringify(value)); };
  Core.capitalize = function (s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  Core.clamp = function (n, a, b) { return Math.max(a, Math.min(b, n)); };
  Core.isObject = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
  Core.truthyFlag = function (v) { return v === true || v === 1 || String(v) === '1' || String(v).toLowerCase() === 'true'; };

  /* Base64 helpers that do not overflow the call stack on large buffers. */
  Core.b64 = function (buffer) {
    var bytes = new Uint8Array(buffer), out = '', CHUNK = 0x6000;
    for (var i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    return window.btoa(out);
  };
  Core.unb64 = function (s) {
    var raw = window.atob(String(s)), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  };
  Core.utf8 = function (s) {
    if (window.TextEncoder) return new window.TextEncoder().encode(s);
    var bin = unescape(encodeURIComponent(s)), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  Core.fromUtf8 = function (buffer) {
    if (window.TextDecoder) return new window.TextDecoder().decode(buffer);
    var bytes = new Uint8Array(buffer), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  };
  /* Constant-time comparison of two strings of equal length. */
  Core.sameString = function (a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  };
  Core.cryptoAvailable = function () { return !!(window.crypto && window.crypto.subtle && window.crypto.getRandomValues); };
  Core.randomBytes = function (n) { return window.crypto.getRandomValues(new Uint8Array(n)); };
  Core.randomId = function (prefix) {
    var s = '';
    if (window.crypto && window.crypto.getRandomValues) {
      var b = window.crypto.getRandomValues(new Uint8Array(8));
      for (var i = 0; i < b.length; i++) s += (b[i] + 256).toString(36).slice(-1);
    } else s = Math.random().toString(36).slice(2, 10);
    return (prefix || 'p') + Date.now().toString(36) + s;
  };

  /* Address of a poster or still: TMDB thumbnail size, spaces (frequent in IPTV image names)
     encoded, then the same checks as Core.safeURL. */
  Core.imageURL = function (url) {
    return Core.safeURL(Core.thumb(String(url == null ? '' : url).trim().replace(/ /g, '%20')));
  };
  /* Pure-JS SHA-256 / HMAC / PBKDF2 (used when WebCrypto is unavailable and for
     non-secret hashes such as backup checksums and provider identity). */
  var K256 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  Core.sha256 = function (data) {
    var bytes = typeof data === 'string' ? Core.utf8(data) : new Uint8Array(data);
    var len = bytes.length, words = new Array(((len + 9 + 63) >> 6) << 4), i;
    for (i = 0; i < words.length; i++) words[i] = 0;
    for (i = 0; i < len; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    words[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
    words[words.length - 1] = len * 8;
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Array(64);
    for (var j = 0; j < words.length; j += 16) {
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        if (i < 16) w[i] = words[j + i] | 0;
        else {
          var x = w[i - 15], y = w[i - 2];
          w[i] = (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[i - 16] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) + w[i - 7] | 0;
        }
        var t1 = hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K256[i] + w[i] | 0;
        var t2 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c)) | 0;
        hh = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
      }
      h[0] = h[0] + a | 0; h[1] = h[1] + b | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0;
      h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + hh | 0;
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 32; i++) out[i] = (h[i >> 2] >>> (24 - (i % 4) * 8)) & 255;
    return out;
  };
  function concat(a, b) { var out = new Uint8Array(a.length + b.length); out.set(a, 0); out.set(b, a.length); return out; }
  Core.hmacSha256 = function (key, data) {
    key = typeof key === 'string' ? Core.utf8(key) : new Uint8Array(key);
    data = typeof data === 'string' ? Core.utf8(data) : new Uint8Array(data);
    if (key.length > 64) key = Core.sha256(key);
    var ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (var i = 0; i < 64; i++) { ipad[i] = (key[i] || 0) ^ 0x36; opad[i] = (key[i] || 0) ^ 0x5c; }
    return Core.sha256(concat(opad, Core.sha256(concat(ipad, data))));
  };
  Core.pbkdf2Sha256 = function (password, salt, iterations) {
    var block = concat(new Uint8Array(salt), new Uint8Array([0, 0, 0, 1]));
    var u = Core.hmacSha256(password, block), out = new Uint8Array(u);
    for (var i = 1; i < iterations; i++) {
      u = Core.hmacSha256(password, u);
      for (var j = 0; j < 32; j++) out[j] ^= u[j];
    }
    return out;
  };
  Core.concatBytes = concat;

  /* Decodes base64-encoded EPG text (Xtream) when it is valid UTF-8 text. */
  Core.decodeEpgText = function (s) {
    s = String(s == null ? '' : s);
    if (s.length >= 4 && s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s)) {
      try {
        var v = Core.fromUtf8(Core.unb64(s));
        if (v && !/[\x00-\x08\x0e-\x1f�]/.test(v)) return v;
      } catch (e) {}
    }
    return s;
  };

  /* Scrolls the nearest scrollable ancestor so that el is fully visible.
     Replaces scrollIntoView({block}) which Chromium 53 does not support. */
  Core.ensureVisible = function (el, margin) {
    margin = margin == null ? 24 : margin;
    var parent = el && el.parentNode;
    while (parent && parent.nodeType === 1) {
      if (parent.scrollHeight > parent.clientHeight + 2 && parent.getAttribute('data-scroll') !== 'none') {
        var style = window.getComputedStyle(parent);
        if (/(auto|scroll|hidden)/.test(style.overflowY)) {
          var pr = parent.getBoundingClientRect(), er = el.getBoundingClientRect();
          if (er.top - margin < pr.top) parent.scrollTop -= (pr.top - er.top + margin);
          else if (er.bottom + margin > pr.bottom) parent.scrollTop += (er.bottom - pr.bottom + margin);
          return;
        }
      }
      parent = parent.parentNode;
    }
  };

  /* flush() runs the pending call immediately with its own this/arguments. */
  Core.debounce = function (fn, ms) {
    var timer = 0, lastThis = null, lastArgs = null;
    var wrapped = function () {
      lastThis = this; lastArgs = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { timer = 0; fn.apply(lastThis, lastArgs); }, ms);
    };
    wrapped.flush = function () { if (timer) { clearTimeout(timer); timer = 0; fn.apply(lastThis, lastArgs); } };
    wrapped.cancel = function () { clearTimeout(timer); timer = 0; };
    return wrapped;
  };

  /* Poster thumbnails: TMDB images are often served at full size (600×900 or the original);
     the grid needs ~216 px, so the 342 px rendition is requested instead. Other hosts are left as is. */
  Core.thumb = function (url) {
    return String(url || '').replace(/^(https?:\/\/image\.tmdb\.org\/t\/p\/)(original|w\d+(?:_and_h\d+_[a-z0-9]+)?)\//i, '$1w342/');
  };

  /* Compact custom order. The list is shown as sortBySaved(natural, saved): saved ids first, then
     the rest in natural order. Returns the shortest prefix of `desired` that reproduces it, so moving
     one channel near the top of a 5,000-channel category stores a few ids instead of 5,000. */
  Core.orderPrefix = function (desired, natural) {
    var pos = Object.create(null), d = desired.length - 1, p = natural.length - 1, needed = -1;
    for (var i = 0; i < desired.length; i++) pos[desired[i]] = i;
    while (d > needed && p >= 0) {
      var id = natural[p];
      if (pos[id] === undefined) { p--; continue; }
      if (id === desired[d]) { d--; p--; continue; }
      if (pos[id] < d) { needed = Math.max(needed, pos[id]); p--; continue; }
      break;
    }
    return desired.slice(0, d + 1);
  };

  /* Stable sort (V8 in Chromium 53 uses an unstable sort for arrays > 10 items). */
  Core.stableSort = function (list, compare) {
    return list.map(function (v, i) { return { v: v, i: i }; })
      .sort(function (a, b) { return compare(a.v, b.v) || a.i - b.i; })
      .map(function (x) { return x.v; });
  };
  Core.sortBySaved = function (list, saved, idOf) {
    if (!saved || !saved.length) return list.slice();
    var pos = Object.create(null);
    saved.forEach(function (id, i) { if (pos[id] === undefined) pos[id] = i; });
    var known = [], rest = [];
    list.forEach(function (x) { (pos[idOf(x)] !== undefined ? known : rest).push(x); });
    known = Core.stableSort(known, function (a, b) { return pos[idOf(a)] - pos[idOf(b)]; });
    return known.concat(rest);
  };

  window.VIPTVCore = Core;
}(window));
