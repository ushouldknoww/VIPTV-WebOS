/* Xtream Codes and M3U client. The app only plays user-supplied, authorized sources. */
(function (window) {
  'use strict';
  var Core = window.VIPTVCore, Net = window.VIPTVNet;

  /* ---------- Stable IDs: same input → same ID, so favorites and custom order survive reloads ---------- */
  function hashID(key) {
    var h = 2166136261, h2 = 5381;
    for (var j = 0; j < key.length; j++) {
      h = Math.imul(h ^ key.charCodeAt(j), 16777619);
      h2 = Math.imul(h2, 33) ^ key.charCodeAt(j);
    }
    return 'm3u-' + (h >>> 0).toString(36) + '-' + (h2 >>> 0).toString(36);
  }
  var VOLATILE = /^(token|access_token|auth|signature|sig|expires|expiry|exp|password|username|session|sessionid|key|hdnts|hdnea)$/i;
  function formEncode(s) {
    return encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()~]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }
  function formDecode(s) {
    s = s.replace(/\+/g, ' ');
    try { return decodeURIComponent(s); } catch (_) { return s; }
  }
  /* Same result as: u=new URL(url); u.hash=''; delete volatile params; u.searchParams.sort(); u.href
     but without URLSearchParams.sort (missing in Chromium 53). */
  function canonicalURL(url) {
    var href = new URL(url).href, hash = href.indexOf('#');
    if (hash >= 0) href = href.slice(0, hash);
    var q = href.indexOf('?');
    if (q < 0) return href;
    var base = href.slice(0, q), query = href.slice(q + 1), pairs = [];
    query.split('&').forEach(function (part, i) {
      if (!part) return;
      var eq = part.indexOf('='), name = formDecode(eq >= 0 ? part.slice(0, eq) : part), value = eq >= 0 ? formDecode(part.slice(eq + 1)) : '';
      if (!VOLATILE.test(name)) pairs.push({ n: name, v: value, i: i });
    });
    pairs.sort(function (a, b) { return a.n < b.n ? -1 : a.n > b.n ? 1 : a.i - b.i; });
    if (!pairs.length) return base;
    return base + '?' + pairs.map(function (p) { return formEncode(p.n) + '=' + formEncode(p.v); }).join('&');
  }

  /* ---------- M3U ---------- */
  /* Internal category of M3U entries without a group (the interface shows a localized name). */
  var UNCATEGORIZED = '__uncategorized';
  var ATTR = /([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"/g;
  function parseAttributes(line) {
    var out = Object.create(null), m;
    ATTR.lastIndex = 0;
    while ((m = ATTR.exec(line))) out[m[1].toLowerCase()] = m[2];
    return out;
  }
  function classify(x) {
    var path = '';
    try { path = new URL(x.url).pathname; } catch (_) {}
    var m = /^(.*?)\s+[Ss](\d{1,3})[ ._-]*[Ee](\d{1,4})(?:\b|$)/.exec(x.name), t = String(x.declared_type || '').toLowerCase();
    if (t === 'live') return x;
    if (m || x.series_name || t === 'series' || t === 'episode' || /^\/series\//i.test(path)) {
      x.type = 'episode';
      x.series_name = x.series_name || (m && m[1]) || x.name;
      x.season = Number(x.season || (m && m[2])) || 1;
      x.episode_num = Number(x.episode_num || (m && m[3])) || 0;
    } else if (/^(movie|movies|vod|film)$/.test(t) || /^\/movie\//i.test(path) || /\.(mp4|mkv|avi|mov|webm|m4v)$/i.test(path)) x.type = 'movies';
    return x;
  }

  /* ---------- Compact M3U entries ----------
     Large playlists (hundreds of thousands of rows) must fit in the TV's memory, so each entry keeps
     only what the app uses, and the two longest fields are stored in two parts: the stream address
     and the logo address are split at their last "/" into a shared prefix (kept once in a table:
     usually the same server and path for thousands of rows) and a short tail. `url` and
     `stream_icon` stay readable as normal properties through getters on the prototype.
     Strings cut out of a downloaded chunk are copied (own()), otherwise every short name would keep
     its whole 64 KB chunk alive and the entire file would stay in memory. */
  function own(s) { return s && s.length > 12 ? (' ' + s).slice(1) : (s || ''); }
  function M3UTable() { this.prefixes = ['']; this.index = Object.create(null); this.index[''] = 0; this.cats = Object.create(null); this.bytes = 0; this.Entry = entryType(this.prefixes); }
  M3UTable.prototype.prefix = function (p) {
    var i = this.index[p];
    if (i === undefined) { p = own(p); i = this.index[p] = this.prefixes.length; this.prefixes.push(p); this.bytes += 40 + p.length * 2; }
    return i;
  };
  M3UTable.prototype.cat = function (c) {
    var x = this.cats[c];
    if (x === undefined) { x = this.cats[c] = own(c); this.bytes += 40 + c.length * 2; }
    return x;
  };
  M3UTable.prototype.make = function (o) {
    var e = new this.Entry(), u = o.url.lastIndexOf('/') + 1, ic = o.stream_icon ? o.stream_icon.lastIndexOf('/') + 1 : 0;
    e.name = own(o.name); e.stream_id = o.stream_id;
    e.category_id = this.cat(o.category_id); e.category_name = this.cat(o.category_name);
    e.epg_channel_id = own(o.epg_channel_id); e.tvg_name = o.tvg_name && o.tvg_name !== o.name ? own(o.tvg_name) : '';
    e.num = own(o.num); e.type = o.type;
    e.series_name = o.type === 'episode' ? own(o.series_name) : ''; e.season = Number(o.season) || 0; e.episode_num = Number(o.episode_num) || 0;
    e._u = this.prefix(o.url.slice(0, u)); e._ut = own(o.url.slice(u));
    e._i = o.stream_icon ? this.prefix(o.stream_icon.slice(0, ic)) : 0; e._it = o.stream_icon ? own(o.stream_icon.slice(ic)) : '';
    return e;
  };
  /* Rebuilds entries read back from the IndexedDB cache (stored without their prototype). */
  M3UTable.restore = function (prefixes, rows) {
    var t = new M3UTable(), out = new Array(rows.length);
    for (var i = 0; i < prefixes.length; i++) t.prefix(prefixes[i]);
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j], e = new t.Entry();
      e.name = r.name; e.stream_id = r.stream_id; e.category_id = t.cat(r.category_id); e.category_name = t.cat(r.category_name);
      e.epg_channel_id = r.epg_channel_id; e.tvg_name = r.tvg_name; e.num = r.num; e.type = r.type;
      e.series_name = r.series_name; e.season = r.season; e.episode_num = r.episode_num;
      e._u = r._u; e._ut = r._ut; e._i = r._i; e._it = r._it;
      out[j] = e; rows[j] = null;
    }
    return { table: t, rows: out };
  };
  function entryType(prefixes) {
    function Entry() {}
    function field(name, get) {
      Object.defineProperty(Entry.prototype, name, {
        configurable: true, enumerable: false, get: get,
        set: function (v) { Object.defineProperty(this, name, { value: v, writable: true, enumerable: true, configurable: true }); }
      });
    }
    field('url', function () { return prefixes[this._u] + this._ut; });
    field('stream_icon', function () { return this._it ? prefixes[this._i] + this._it : ''; });
    return Entry;
  }

  /* Incremental M3U parser: push() text chunks, end() returns the entries.
     maxBytes limits the estimated memory of the parsed entries, not the size of the file. */
  function M3UParser(base, options) {
    options = options || {};
    this.base = base; this.buffer = ''; this.current = null; this.group = '';
    this.table = new M3UTable();
    this.rows = []; this.seen = Object.create(null); this.header = ''; this.first = true;
    this.bytes = 0; this.textBytes = 0; this.maxBytes = options.maxBytes || Infinity; this.accept = options.accept || null;
    this.rejectedHttp = 0; this.isHLS = false; this.hasHeader = false;
  }
  M3UParser.prototype.push = function (text) {
    this.buffer += text;
    var lines = this.buffer.split(/\r?\n/);
    this.buffer = own(lines.pop());
    for (var i = 0; i < lines.length; i++) this.line(lines[i]);
  };
  M3UParser.prototype.end = function () {
    if (this.buffer) { this.line(this.buffer); this.buffer = ''; }
    this.seen = null;
    return this.rows;
  };
  M3UParser.prototype.line = function (raw) {
    var line = raw.trim();
    if (this.first && line) { line = line.replace(/^﻿/, ''); this.first = false; }
    if (!line) return;
    if (/^#EXTM3U/i.test(line)) { this.hasHeader = true; this.header = own(line.slice(0, 2000)); return; }
    if (/^#EXT-X-(TARGETDURATION|MEDIA-SEQUENCE|STREAM-INF|PLAYLIST-TYPE)/i.test(line)) { this.isHLS = true; throw new Error('HLS manifest'); }
    if (/^#EXTINF/i.test(line)) {
      var comma = -1, quoted = false;
      for (var i = 0; i < line.length; i++) { if (line[i] === '"') quoted = !quoted; else if (line[i] === ',' && !quoted) { comma = i; break; } }
      var a = parseAttributes(comma >= 0 ? line.slice(0, comma) : line);
      var title = comma >= 0 ? line.slice(comma + 1).trim() : '';
      var group = a['group-title'] || '';
      this.current = {
        name: title, stream_id: '', category_id: group, category_name: group,
        stream_icon: a['tvg-logo'] || '', epg_channel_id: a['tvg-id'] || '', tvg_name: a['tvg-name'] || '',
        num: a['tvg-chno'] || '', type: 'live', declared_type: a['tvg-type'] || a.type || '',
        series_name: a['series-name'] || '', season: a.season || '', episode_num: a.episode || ''
      };
      return;
    }
    /* #EXTGRP applies to the next entry, whether it comes before or after its #EXTINF. */
    if (/^#EXTGRP:/i.test(line)) { this.group = line.slice(8).trim(); return; }
    if (line.charAt(0) === '#') return; /* #EXTVLCOPT, #KODIPROP…: headers cannot be set on <video>. */
    var c = this.current, group = this.group;
    this.current = null; this.group = '';
    if (!c) return;
    var url = '';
    try { url = this.base ? new URL(line, this.base).href : line; } catch (_) { return; }
    url = Core.safeURL(url);
    if (!url) return;
    if (this.accept && !this.accept(url)) { this.rejectedHttp++; return; }
    if (!c.category_id) { c.category_id = group || UNCATEGORIZED; c.category_name = group || ''; }
    c.url = url;
    classify(c);
    var label = c.epg_channel_id || c.name || '';
    c.stream_id = hashID(label + '|' + c.category_id + '|' + canonicalURL(url));
    if (this.seen[c.stream_id]) return;
    this.seen[c.stream_id] = true;
    var e = this.table.make(c);
    /* Estimate: object and index slots (~160 bytes) plus the characters (2 bytes each, worst case). */
    this.textBytes += 2 * (e.name.length + e._ut.length + e._it.length + e.epg_channel_id.length + e.tvg_name.length + e.num.length + e.series_name.length + e.stream_id.length);
    this.bytes = this.table.bytes + (this.rows.length + 1) * 160 + this.textBytes;
    if (this.bytes > this.maxBytes) throw new Error('Playlist too large');
    this.rows.push(e);
  };
  /* A playlist channel: HLS and files of other formats to the TV's player; ".ts" or no extension is
     most likely a raw MPEG-TS stream: mpegts.js first, the TV's player as fallback (it also plays an
     extensionless address that turns out to be HLS). */
  function liveSources(url) {
    if (/\.m3u8?(?:[?#]|$)/i.test(url)) return [{ format: 'm3u8', url: url }];
    if (/\.(mp4|m4v|mkv|webm|mov|avi|mp3|aac|ogg)(?:[?#]|$)/i.test(url)) return [{ url: url }];
    var out = [{ format: 'ts', engine: 'mse', url: url }], hls = xtreamHLS(url);
    if (hls) out.push({ format: 'm3u8', url: hls });
    out.push(/\.ts(?:[?#]|$)/i.test(url) ? { format: 'ts', url: url } : { url: url });
    return out;
  }
  /* Playlists exported by Xtream panels list channels as host/user/pass/ID (or host/live/user/pass/ID.ts):
     the same panel serves the channel as HLS at host/live/user/pass/ID.m3u8. */
  function xtreamHLS(url) {
    var m = /^(https?:\/\/[^\/?#]+)\/(?:live\/)?([^\/?#]+)\/([^\/?#]+)\/(\d+)(?:\.ts)?$/i.exec(url);
    return m ? m[1] + '/live/' + m[2] + '/' + m[3] + '/' + m[4] + '.m3u8' : '';
  }
  function parseM3U(text, base, options) {
    var p = new M3UParser(base, options);
    p.push(String(text || ''));
    return p.end();
  }
  function m3uCatalog(rows) {
    var out = { live: [], movies: [], series: [] }, groups = Object.create(null);
    rows.forEach(function (x) {
      if (x.type !== 'episode') { out[x.type].push(x); return; }
      var key = x.category_id + '|' + x.series_name.toLowerCase(), group = groups[key];
      if (!group) {
        group = groups[key] = { series_id: hashID('series|' + key), name: x.series_name, category_id: x.category_id, category_name: x.category_name, cover: x.stream_icon, episodes: {} };
        out.series.push(group);
      }
      var season = String(x.season || 1);
      x.id = x.stream_id; x.title = x.name;
      (group.episodes[season] || (group.episodes[season] = [])).push(x);
    });
    out.series.forEach(function (s) {
      Object.keys(s.episodes).forEach(function (k) {
        s.episodes[k] = Core.stableSort(s.episodes[k], function (a, b) { return a.episode_num - b.episode_num; });
      });
    });
    return out;
  }

  /* ---------- Tolerant validation: invalid rows are dropped, not the whole list ---------- */
  function validId(v) { return (typeof v === 'string' && v.length > 0 && v.length <= 200) || (typeof v === 'number' && isFinite(v) && v >= 0 && Math.floor(v) === v); }
  function text(v, max) { return typeof v === 'string' ? v.slice(0, max) : (typeof v === 'number' && isFinite(v) ? String(v) : ''); }
  /* Only the fields the app uses are kept: provider rows carry 15–25 fields, and copying just
     these roughly halves the memory of a large category. */
  var FIELDS = {
    live: ['num', 'stream_icon', 'epg_channel_id', 'tv_archive', 'tv_archive_duration', 'direct_source'],
    movies: ['num', 'stream_icon', 'rating', 'year', 'releaseDate', 'container_extension', 'direct_source'],
    series: ['num', 'cover', 'rating', 'year', 'releaseDate', 'plot']
  };
  function cleanRows(rows, kind, limit) {
    if (!Array.isArray(rows)) throw new Error('Invalid catalog schema');
    var idKey = kind === 'series' ? 'series_id' : 'stream_id', fields = FIELDS[kind] || FIELDS.movies, out = [], max = limit || 50000;
    for (var i = 0; i < rows.length && out.length < max; i++) {
      var x = rows[i];
      if (!Core.isObject(x) || !validId(x[idKey])) continue;
      var o = {};
      o[idKey] = x[idKey];
      o.name = text(x.name, 500) || text(x.title, 500) || ('#' + x[idKey]);
      o.category_id = x.category_id != null && validId(x.category_id) ? x.category_id : '';
      for (var f = 0; f < fields.length; f++) {
        var v = x[fields[f]];
        if (v != null && v !== '' && (typeof v === 'string' || typeof v === 'number')) o[fields[f]] = typeof v === 'string' ? v.slice(0, fields[f] === 'plot' ? 1200 : 2000) : v;
      }
      out.push(o);
    }
    return out;
  }
  function cleanCategories(rows) {
    if (!Array.isArray(rows)) throw new Error('Invalid category schema');
    var out = [], seen = Object.create(null);
    rows.slice(0, 5000).forEach(function (c) {
      if (!Core.isObject(c) || !validId(c.category_id)) return;
      var id = String(c.category_id);
      if (seen[id]) return;
      seen[id] = true;
      out.push({ category_id: id, category_name: text(c.category_name, 300) || ('#' + id) });
    });
    return out;
  }
  function cleanSeries(data) {
    if (!Core.isObject(data)) throw new Error('Invalid series schema');
    var episodes = {}, count = 0, src = data.episodes;
    if (Core.isObject(src)) {
      Object.keys(src).forEach(function (k) {
        var list = Array.isArray(src[k]) ? src[k] : (Core.isObject(src[k]) ? [src[k]] : []);
        var season = /^\d{1,5}$/.test(k) ? k : String(parseInt(k, 10) || 1);
        list.forEach(function (e) {
          if (count >= 10000 || !Core.isObject(e) || !validId(e.id)) return;
          count++;
          e.title = text(e.title, 500) || text(e.name, 500) || '';
          (episodes[season] || (episodes[season] = [])).push(e);
        });
      });
    }
    return { info: Core.isObject(data.info) ? data.info : {}, episodes: episodes };
  }
  function epgRows(data, limit) {
    var list = Core.isObject(data) && Array.isArray(data.epg_listings) ? data.epg_listings : [];
    return list.slice(0, limit).filter(Core.isObject);
  }

  /* Accepts "https://host:port", a pasted ".../get.php?username=u&password=p&type=m3u"
     or ".../player_api.php?username=...". Returns {base, username, password}. */
  function parseServer(value) {
    var s = String(value || '').trim();
    if (s && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
    var href = Core.safeURL(s);
    if (!href) throw new Error('Invalid URL');
    var u = new URL(href), out = { base: '', username: '', password: '' };
    var query = u.search.replace(/^\?/, '').split('&');
    query.forEach(function (part) {
      var eq = part.indexOf('='); if (eq < 0) return;
      var k = formDecode(part.slice(0, eq)).toLowerCase(), v = formDecode(part.slice(eq + 1));
      if (k === 'username') out.username = v;
      if (k === 'password') out.password = v;
    });
    var path = u.pathname.replace(/\/(player_api|get|xmltv|panel_api)\.php$/i, '').replace(/\/+$/, '');
    out.base = u.protocol + '//' + u.host + path;
    return out;
  }

  function create(config, options) {
    options = options || {};
    if (!config || (config.type !== 'xtream' && config.type !== 'm3u')) throw new Error('Invalid source type');
    var mode = config.type, username = '', password = '', base;
    if (mode === 'xtream') {
      var parsed = parseServer(config.url);
      base = parsed.base;
      username = String(config.username || parsed.username || '').trim();
      password = String(config.password || parsed.password || '');
      if (!username || !password) throw new Error('Missing credentials');
    } else {
      base = Core.safeURL(/^[a-z][a-z0-9+.-]*:\/\//i.test(String(config.url || '').trim()) ? config.url : 'https://' + String(config.url || '').trim());
      if (!base) throw new Error('Invalid URL');
    }
    var secureBase = Core.isHTTPS(base);
    if (!secureBase && config.allowHttp !== true) throw new Error('HTTPS required');
    /* Credential-bearing URLs (API, streams built from the base) follow the base scheme.
       Content without credentials (logos, posters, M3U entries, XMLTV) may be HTTP unless the
       user enabled "HTTPS only". */
    var blockHttp = options.blockHttpContent === true;
    var pool = new Net.Pool(6), catalog = null, liveIndex = Object.create(null), mediaIndex = Object.create(null);
    var xmltvURL = Core.safeURL(config.xmltvUrl || '') || '', stats = { rejectedHttp: 0, fromCache: false };
    var serverOffset = null, serverZone = '', outputs = null;
    function credentialPolicy(url) { return secureBase ? Core.isHTTPS(url) : true; }
    function contentPolicy(url) { return blockHttp ? Core.isHTTPS(url) : true; }
    function encode(v) { return encodeURIComponent(String(v == null ? '' : v)); }
    function authURL(extra) { return base + '/player_api.php?username=' + encode(username) + '&password=' + encode(password) + (extra ? '&' + extra : ''); }
    function call(extra, tag, timeout, maxMiB) { return Net.request(authURL(extra), { pool: pool, tag: tag, timeout: timeout || 18000, policy: credentialPolicy, max: (maxMiB || 32) * 1024 * 1024 }); }
    function endpoint(kind, list) {
      if (kind === 'live') return list ? 'get_live_streams' : 'get_live_categories';
      if (kind === 'movies') return list ? 'get_vod_streams' : 'get_vod_categories';
      return list ? 'get_series' : 'get_series_categories';
    }

    function cacheKey() { return 'm3u:' + Core.b64(Core.sha256(base)); }
    function useRows(rows, header, rejected) {
      stats.rejectedHttp = rejected || 0;
      catalog = m3uCatalog(rows);
      liveIndex = Object.create(null); mediaIndex = Object.create(null);
      catalog.live.forEach(function (x) { liveIndex[x.stream_id] = x; });
      catalog.movies.forEach(function (x) { mediaIndex[x.stream_id] = x; });
      catalog.series.forEach(function (s) { Object.keys(s.episodes).forEach(function (k) { s.episodes[k].forEach(function (e) { mediaIndex[e.stream_id] = e; }); }); });
      if (!Core.safeURL(config.xmltvUrl || '')) {
        xmltvURL = '';
        var h = /\b(?:x-tvg-url|url-tvg|tvg-url)="([^"]+)"/i.exec(header || '');
        if (h) { try { xmltvURL = Core.safeURL(new URL(h[1].split(',')[0].trim(), base).href); } catch (_) {} }
      }
      return { user_info: { username: 'M3U', status: 'Active', exp_date: null }, server_info: {}, counts: { live: catalog.live.length, movies: catalog.movies.length, series: catalog.series.length } };
    }
    function download(progress) {
      var parser = new M3UParser(base, { maxBytes: (options.m3uMiB || 128) * 1024 * 1024, accept: contentPolicy });
      return Net.stream(base, function (chunk) {
        parser.push(chunk);
        if (progress) progress(parser.rows.length);
      }, { pool: pool, tag: 'playlist', max: (options.m3uDownloadMiB || 1024) * 1024 * 1024, timeout: 30000, policy: contentPolicy }).then(function () {
        var rows = parser.end();
        if (!parser.hasHeader && !rows.length) throw new Error('Invalid playlist');
        if (!rows.length) throw new Error(parser.rejectedHttp ? 'HTTPS required' : 'Empty playlist');
        var Cache = window.VIPTVCache;
        if (options.persistCache && Cache) Cache.put(cacheKey(), { v: 2, url: base, at: Date.now(), header: parser.header, rejected: parser.rejectedHttp, block: blockHttp, prefixes: parser.table.prefixes, rows: rows });
        stats.fromCache = false;
        return useRows(rows, parser.header, parser.rejectedHttp);
      }, function (e) {
        if (parser.isHLS) throw new Error('HLS manifest');
        throw e;
      });
    }
    function authenticateM3U(progress, opts) {
      var Cache = window.VIPTVCache, maxAge = (options.m3uCacheHours || 12) * 3600000;
      if (!options.persistCache || !Cache) return download(progress);
      if (opts.fresh) { Cache.remove(cacheKey()); return download(progress); }
      return Cache.get(cacheKey()).then(function (hit) {
        if (hit && hit.v === 2 && hit.url === base && hit.block === blockHttp && Array.isArray(hit.rows) && hit.rows.length && Array.isArray(hit.prefixes) && Date.now() - hit.at < maxAge) {
          stats.fromCache = true;
          return useRows(M3UTable.restore(hit.prefixes, hit.rows).rows, hit.header, hit.rejected);
        }
        return download(progress);
      });
    }
    /* Server clock for Replay URLs, which take the start time in the server's local time.
       time_now (local) minus timestamp_now (UTC) gives the offset; the IANA zone is a fallback. */
    function readServerClock(info) {
      serverZone = typeof info.timezone === 'string' ? info.timezone : '';
      var local = Date.parse(String(info.time_now || '').replace(' ', 'T') + 'Z'), utc = Number(info.timestamp_now) * 1000;
      serverOffset = isFinite(local) && utc > 0 ? Math.round((local - utc) / 60000) * 60000 : null;
    }
    function serverLocal(ms) {
      var d;
      if (serverOffset !== null) d = new Date(ms + serverOffset);
      else if (serverZone && window.Intl) {
        try {
          var m = /(\d+)\/(\d+)\/(\d+),?\s+(\d+):(\d+)/.exec(new Intl.DateTimeFormat('en-US', { timeZone: serverZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)));
          if (m) return m[3] + '-' + m[1] + '-' + m[2] + ':' + Core.pad(Number(m[4]) % 24) + '-' + m[5];
        } catch (_) {}
      }
      if (!d) d = new Date(ms);
      return d.getUTCFullYear() + '-' + Core.pad(d.getUTCMonth() + 1) + '-' + Core.pad(d.getUTCDate()) + ':' + Core.pad(d.getUTCHours()) + '-' + Core.pad(d.getUTCMinutes());
    }

    var api = {
      type: mode,
      config: config,
      stats: stats,
      base: base,
      cancel: function (tag) { pool.cancel(tag); },
      pending: function () { return pool.size(); },
      acceptsStream: function (url) { return !!Core.safeURL(url) && (mode === 'xtream' ? credentialPolicy(url) : contentPolicy(url)); },
      acceptsContent: function (url) { return !!Core.safeURL(url) && contentPolicy(url); },
      xmltvURL: function () { return xmltvURL || (mode === 'xtream' && config.useProviderXmltv ? base + '/xmltv.php?username=' + encode(username) + '&password=' + encode(password) : ''); },
      hasCustomXmltv: function () { return !!xmltvURL; },

      /* opts.fresh: ignore the cached M3U playlist (Refresh catalog). The parsed playlist is cached
         in IndexedDB only when options.persistCache is true (credentials "saved on this TV"): M3U
         entries often embed the credentials, so a session-only or encrypted profile is never cached. */
      authenticate: function (progress, opts) {
        opts = opts || {};
        if (mode === 'm3u') return authenticateM3U(progress, opts);
        return call('', 'auth').then(function (data) {
          if (!Core.isObject(data) || !Core.isObject(data.user_info)) throw new Error('Invalid server response');
          var info = data.user_info;
          if (!Core.truthyFlag(info.auth)) throw new Error('Credentials rejected');
          var status = String(info.status || 'Active');
          if (!/^active$/i.test(status)) { var err = new Error('Account ' + status.toLowerCase()); err.status = status; throw err; }
          var exp = Number(info.exp_date);
          if (exp > 0 && exp * 1000 < Date.now()) { var e2 = new Error('Account expired'); e2.status = 'Expired'; throw e2; }
          readServerClock(Core.isObject(data.server_info) ? data.server_info : {});
          /* Live formats the account may use (some providers allow only "ts"). */
          outputs = Array.isArray(info.allowed_output_formats) ? info.allowed_output_formats.map(function (x) { return String(x).toLowerCase(); }).filter(function (x) { return x === 'm3u8' || x === 'ts'; }) : null;
          if (outputs && !outputs.length) outputs = null;
          return data;
        });
      },

      getCategories: function (kind) {
        if (mode === 'm3u') {
          var seen = Object.create(null), out = [];
          (catalog && catalog[kind] || []).forEach(function (item) {
            var id = String(item.category_id);
            if (!seen[id]) { seen[id] = true; out.push({ category_id: id, category_name: item.category_name || '' }); }
          });
          return Promise.resolve(out);
        }
        return call('action=' + endpoint(kind, false), 'cats-' + kind).then(cleanCategories);
      },
      getCategoryItems: function (kind, categoryId, tag) {
        if (mode === 'm3u') return Promise.resolve((catalog && catalog[kind] || []).filter(function (x) { return String(x.category_id) === String(categoryId); }));
        return call('action=' + endpoint(kind, true) + '&category_id=' + encode(categoryId), tag, 25000).then(function (rows) { return cleanRows(rows, kind); });
      },
      /* Every movie or series of the playlist, for the search in Movies and Series. */
      getAllItems: function (kind, tag) {
        if (mode === 'm3u') return Promise.resolve((catalog && catalog[kind] || []).slice());
        return call('action=' + endpoint(kind, true), tag, 90000, 96).then(function (rows) { return cleanRows(rows, kind, 300000); });
      },
      getSeriesInfo: function (id, tag) {
        if (mode === 'm3u') {
          var g = (catalog && catalog.series || []).filter(function (x) { return x.series_id === String(id); })[0];
          return Promise.resolve({ info: g ? { name: g.name, cover: g.cover } : {}, episodes: g ? g.episodes : {} });
        }
        return call('action=get_series_info&series_id=' + encode(id), tag).then(cleanSeries);
      },
      getVodInfo: function (id, tag) {
        if (mode === 'm3u') return Promise.resolve({});
        return call('action=get_vod_info&vod_id=' + encode(id), tag).then(function (d) { return Core.isObject(d) && Core.isObject(d.info) ? d.info : {}; });
      },
      getShortEpg: function (streamId, tag) {
        if (mode !== 'xtream') return Promise.resolve([]);
        return call('action=get_short_epg&stream_id=' + encode(streamId) + '&limit=8', tag).then(function (d) { return epgRows(d, 100); });
      },
      getFullEpg: function (streamId, tag) {
        if (mode !== 'xtream') return Promise.resolve([]);
        return call('action=get_simple_data_table&stream_id=' + encode(streamId), tag, 25000).then(function (d) { return epgRows(d, 5000); });
      },
      streamXMLTV: function (onText, tag) {
        var url = api.xmltvURL();
        if (!url) return Promise.reject(new Error('XMLTV unavailable'));
        var policy = url.indexOf(base) === 0 ? credentialPolicy : contentPolicy;
        return Net.stream(url, onText, { pool: pool, tag: tag || 'xmltv', max: (options.xmltvMiB || 200) * 1024 * 1024, timeout: 30000, policy: policy });
      },
      /* Replay (Xtream archive). A channel has an archive when tv_archive is set; the programme
         must have started within tv_archive_duration days and be over. */
      hasArchive: function (item) { return mode === 'xtream' && !!item && Core.truthyFlag(item.tv_archive) && Number(item.tv_archive_duration) > 0; },
      canReplay: function (item, prog, now) {
        now = now || Date.now();
        if (!api.hasArchive(item) || !prog || !(prog.end <= now)) return false;
        return prog.start >= now - Number(item.tv_archive_duration) * 86400000;
      },
      getReplayCandidates: function (item, prog) {
        if (!api.canReplay(item, prog)) return [];
        var minutes = Math.max(1, Math.ceil((prog.end - prog.start) / 60000));
        var raw = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(prog.startLocal || ''));
        var start = raw ? raw[1] + ':' + raw[2] + '-' + raw[3] : serverLocal(prog.start);
        var id = encode(item.stream_id), path = base + '/timeshift/' + encode(username) + '/' + encode(password) + '/' + minutes + '/' + start + '/' + id;
        /* HLS first: it starts quickly and can be moved forward and back; then MPEG-TS (the TV's
           player, then mpegts.js, which plays it without seeking) and timeshift.php. */
        return [
          { format: 'm3u8', url: path + '.m3u8' },
          { format: 'ts', url: path + '.ts' },
          { format: 'ts', engine: 'mse', url: path + '.ts' },
          { format: 'ts', url: base + '/streaming/timeshift.php?username=' + encode(username) + '&password=' + encode(password) + '&stream=' + id + '&start=' + start + '&duration=' + minutes }
        ];
      },
      /* Channels of an M3U playlist, so the XMLTV parser keeps only the guide of these channels. */
      epgWanted: function () {
        if (mode !== 'm3u' || !catalog) return null;
        var ids = new Set(), names = new Set();
        catalog.live.forEach(function (x) {
          if (x.epg_channel_id) ids.add(x.epg_channel_id);
          if (x.tvg_name) names.add(String(x.tvg_name).toLowerCase());
          if (x.name) names.add(String(x.name).toLowerCase());
        });
        return { ids: ids, names: names };
      },
      /* M3U: the channel with this number and the channels of its category (the zapping list). */
      lookupNumber: function (num) {
        if (mode !== 'm3u' || !catalog) return null;
        for (var i = 0; i < catalog.live.length; i++) {
          var x = catalog.live[i];
          if (String(x.num) === String(num)) return { item: x, list: catalog.live.filter(function (y) { return y.category_id === x.category_id; }) };
        }
        return null;
      },
      lookup: function (kind, id) {
        if (mode !== 'm3u') return null;
        return kind === 'live' ? liveIndex[String(id)] || null : mediaIndex[String(id)] || null;
      },
      /* Live candidates. MPEG-TS goes first through mpegts.js (engine 'mse') and then to the
         TV's own player; HLS (.m3u8) always to the TV's own player. */
      getLiveCandidates: function (streamId, formats) {
        if (mode === 'm3u') {
          var found = liveIndex[String(streamId)];
          return found && api.acceptsStream(found.url) ? liveSources(found.url) : [];
        }
        var want = (formats && formats.length ? formats : ['m3u8', 'ts']).filter(function (x) { return /^(m3u8|ts)$/i.test(x); }).map(function (x) { return x.toLowerCase(); });
        var use = outputs ? want.filter(function (x) { return outputs.indexOf(x) >= 0; }) : want.slice();
        if (!use.length && outputs) use = outputs.slice();
        /* HLS refused by allowed_output_formats is still tried as a last resort (a codec that MSE
           cannot decode may play through the TV's own HLS player), before TS to the TV's player. */
        if (use.indexOf('m3u8') < 0 && want.indexOf('m3u8') >= 0) use.push('m3u8');
        var out = [], url = function (ext) { return base + '/live/' + encode(username) + '/' + encode(password) + '/' + encode(streamId) + '.' + ext; };
        use.forEach(function (ext) { out.push(ext === 'ts' ? { format: 'ts', engine: 'mse', url: url('ts') } : { format: 'm3u8', url: url('m3u8') }); });
        if (use.indexOf('ts') >= 0) out.push({ format: 'ts', url: url('ts') });
        return out;
      },
      outputFormats: function () { return outputs ? outputs.slice() : null; },
      getMediaCandidates: function (item, kind, formats) {
        if (mode === 'm3u') {
          var known = item && (item.url ? item : mediaIndex[Core.idOf(item)]);
          return known && api.acceptsStream(known.url) ? [{ url: known.url }] : [];
        }
        var id = item && (item.stream_id != null ? item.stream_id : item.id);
        if (id == null || kind === 'series') return [];
        var folder = kind === 'movies' ? 'movie' : 'series';
        var exts = (formats && formats.length ? formats : ['mp4', 'mkv', 'm3u8']).slice();
        var ext = String(item.container_extension || '').replace(/^\./, '').toLowerCase();
        if (/^[a-z0-9]{1,8}$/.test(ext)) exts.unshift(ext);
        exts = exts.filter(function (x, i) { return /^[a-z0-9]{1,8}$/i.test(x) && exts.indexOf(x) === i; });
        return exts.map(function (e) { return { format: e, url: base + '/' + folder + '/' + encode(username) + '/' + encode(password) + '/' + encode(id) + '.' + e }; });
      }
    };
    return api;
  }

  window.VIPTVApi = {
    UNCATEGORIZED: UNCATEGORIZED, create: create, parseM3U: parseM3U, M3UParser: M3UParser, M3UTable: M3UTable, m3uCatalog: m3uCatalog,
    canonicalURL: canonicalURL, hashID: hashID, parseServer: parseServer, liveSources: liveSources, xtreamHLS: xtreamHLS,
    cleanRows: cleanRows, cleanCategories: cleanCategories, cleanSeries: cleanSeries
  };
}(window));
