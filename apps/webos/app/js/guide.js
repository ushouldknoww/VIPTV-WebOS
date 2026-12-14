/* EPG: incremental XMLTV parser and a single EPG service for Live, Guide and player.
   The XMLTV is processed while downloading and only a time window is kept, so large
   guides do not have to fit in TV memory as a single string or DOM. Entities are never
   expanded beyond the five XML predefined ones and numeric references (no XXE). */
(function (window) {
  'use strict';
  var Core = window.VIPTVCore;

  function date(s) {
    var m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-])(\d{2}):?(\d{2})|\s*Z)?$/.exec(String(s || '').trim());
    if (!m) return NaN;
    var n = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    return n - (m[7] ? (m[7] === '+' ? 1 : -1) * (+m[8] * 60 + +m[9]) * 60000 : 0);
  }
  function decodeXML(s) {
    return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (all, e) {
      var l = e.toLowerCase();
      if (l === 'amp') return '&'; if (l === 'lt') return '<'; if (l === 'gt') return '>';
      if (l === 'quot') return '"'; if (l === 'apos') return "'";
      var code = l.charAt(1) === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint ? String.fromCodePoint(code) : String.fromCharCode(code) : '';
    }).replace(/<[^>]*>/g, '').trim();
  }
  var ATTR_RE = Object.create(null), TEXT_RE = Object.create(null);
  function attr(tag, name) {
    if (!tag) return '';
    var re = ATTR_RE[name] || (ATTR_RE[name] = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i'));
    var m = re.exec(tag);
    return m ? decodeXML(m[2] != null ? m[2] : m[3]) : '';
  }
  function firstText(body, tag) {
    var re = TEXT_RE[tag] || (TEXT_RE[tag] = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'i'));
    var m = re.exec(body);
    return m ? decodeXML(m[1]) : '';
  }

  /* XMLTV incremental parser. options: from, to (ms window), maxProgrammes,
     wanted: {ids: Set, names: Set} of the playlist's channels, or null to keep every channel.
     Channels are matched by id or by display-name (<channel> elements precede the programmes). */
  var DESC_MAX = 300;
  function XMLTVParser(options) {
    options = options || {};
    this.from = options.from || (Date.now() - 3 * 3600000);
    this.to = options.to || (Date.now() + 36 * 3600000);
    this.wanted = options.wanted || null;
    /* Without a channel filter the cap is lower: every channel of a large guide would be kept. */
    this.max = options.maxProgrammes || (this.wanted ? 120000 : 60000);
    this.byName = Object.create(null);
    this.buffer = ''; this.count = 0; this.started = false;
    this.programmes = Object.create(null);
    this.names = Object.create(null);
  }
  XMLTVParser.prototype.push = function (text) {
    if (!this.started) {
      var head = (this.buffer + text).slice(0, 4);
      /* gzip magic 1F 8B (8B decodes to U+FFFD through a UTF-8 TextDecoder). */
      if (head.charCodeAt(0) === 0x1f && (head.charCodeAt(1) === 0x8b || head.charCodeAt(1) === 0xfffd)) throw new Error('Compressed XMLTV');
    }
    this.started = true;
    this.buffer += text;
    var re = /<(programme|channel)\b([^>]*[^\/>])?>([\s\S]*?)<\/\1>|<(?:programme|channel)\b[^>]*\/>/g, m, last = 0;
    while ((m = re.exec(this.buffer))) {
      last = re.lastIndex;
      if (m[1] === 'channel') this.channel(m[2], m[3]);
      else if (m[1] === 'programme') this.programme(m[2], m[3]);
    }
    this.buffer = this.buffer.slice(last);
    /* Keep the tail bounded: a single element should never exceed 256 KiB. */
    if (this.buffer.length > 262144) {
      var cut = this.buffer.lastIndexOf('<programme');
      this.buffer = cut > 0 ? this.buffer.slice(cut) : '';
    }
  };
  XMLTVParser.prototype.channel = function (tag, body) {
    var id = attr(tag, 'id');
    if (!id) return;
    var re = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi, m;
    while ((m = re.exec(body))) {
      var name = decodeXML(m[1]).toLowerCase();
      if (name && !this.names[name]) this.names[name] = id;
      if (name && this.wanted && this.wanted.names && this.wanted.names.has(name)) this.byName[id] = true;
    }
  };
  XMLTVParser.prototype.programme = function (tag, body) {
    var id = attr(tag, 'channel');
    if (!id || (this.wanted && !this.wanted.ids.has(id) && !this.byName[id])) return;
    var a = date(attr(tag, 'start')), b = date(attr(tag, 'stop'));
    if (!isFinite(a) || !isFinite(b) || b <= a || a >= this.to || b <= this.from) return;
    if (this.count >= this.max) return;
    var rows = this.programmes[id] || (this.programmes[id] = []);
    if (rows.length >= 400) return;
    rows.push({ start: a, end: b, title: firstText(body, 'title').slice(0, 200), description: firstText(body, 'desc').slice(0, DESC_MAX) });
    this.count++;
  };
  XMLTVParser.prototype.end = function () {
    var p = this.programmes;
    Object.keys(p).forEach(function (k) { p[k] = Core.stableSort(p[k], function (a, b) { return a.start - b.start; }); });
    this.buffer = '';
    return { programmes: p, names: this.names, count: this.count, from: this.from, to: this.to };
  };
  function parse(xml, options) {
    var p = new XMLTVParser(options);
    p.push(String(xml || ''));
    return p.end();
  }

  function fromXtream(entries) {
    return (entries || []).map(function (e) {
      var start = Number(e.start_timestamp) * 1000 || Date.parse(String(e.start || '').replace(' ', 'T')) || NaN;
      var end = Number(e.stop_timestamp || e.end_timestamp) * 1000 || Date.parse(String(e.end || e.stop || '').replace(' ', 'T')) || NaN;
      /* startLocal: the provider's own start time (server time zone), used to build Replay URLs. */
      return { start: start, end: end, startLocal: typeof e.start === 'string' ? e.start.slice(0, 19) : '', title: Core.decodeEpgText(e.title).slice(0, 200), description: Core.decodeEpgText(e.description).slice(0, DESC_MAX), archive: Core.truthyFlag(e.has_archive) };
    }).filter(function (e) { return isFinite(e.start) && isFinite(e.end) && e.end > e.start; })
      .sort(function (a, b) { return a.start - b.start; });
  }

  /* EPG service bound to one API instance. */
  function Service(api) {
    this.api = api;
    this.cache = Object.create(null); this.order = [];
    this.full = Object.create(null);
    this.xml = null; this.xmlPromise = null; this.xmlState = 'idle'; this.xmlAt = 0; this.xmlFailedAt = 0;
  }
  /* After a failed download the guide is not requested again for 15 minutes (a compressed guide
     is not retried at all): otherwise every channel focus would start a new full download. */
  Service.RETRY_MS = 15 * 60000;
  Service.prototype.useXMLTV = function () { return !!(this.api && (this.api.type === 'm3u' ? this.api.xmltvURL() : this.api.hasCustomXmltv())); };
  Service.prototype.loadXMLTV = function () {
    var self = this;
    if (!this.useXMLTV()) return Promise.resolve(null);
    if (this.xml && Date.now() - this.xmlAt < 6 * 3600000) return Promise.resolve(this.xml);
    if (this.xmlPromise) return this.xml ? Promise.resolve(this.xml) : this.xmlPromise;
    if (this.xmlState === 'compressed' || (this.xmlState === 'error' && Date.now() - this.xmlFailedAt < Service.RETRY_MS)) return Promise.resolve(this.xml);
    var parser = new XMLTVParser({ wanted: this.api.epgWanted ? this.api.epgWanted() : null });
    if (!this.xml) this.xmlState = 'loading';
    this.xmlPromise = this.api.streamXMLTV(function (chunk) { parser.push(chunk); }, 'xmltv').then(function () {
      self.xml = parser.end(); self.xmlAt = Date.now(); self.xmlState = 'ready'; self.xmlPromise = null;
      return self.xml;
    }, function (e) {
      self.xmlPromise = null;
      if (/cancel/i.test(e && e.message)) { if (!self.xml) self.xmlState = 'idle'; return self.xml; }
      self.xmlState = /Compressed/.test(e && e.message) ? 'compressed' : 'error'; self.xmlFailedAt = Date.now();
      return self.xml;
    });
    /* A guide older than 6 hours stays in use while the new one downloads. */
    return this.xml ? Promise.resolve(this.xml) : this.xmlPromise;
  };
  Service.prototype.fromXML = function (item) {
    if (!this.xml) return null;
    var id = item.epg_channel_id || '';
    var rows = id && this.xml.programmes[id];
    if (!rows) {
      var byName = this.xml.names[String(item.tvg_name || item.name || '').toLowerCase()];
      rows = byName && this.xml.programmes[byName];
    }
    return rows || [];
  };
  Service.prototype.remember = function (key, rows) {
    if (!this.cache[key]) this.order.push(key);
    this.cache[key] = { at: Date.now(), rows: rows };
    while (this.order.length > 200) delete this.cache[this.order.shift()];
  };
  /* Short listing around now (Live panel, player info). */
  Service.prototype.now = function (item, tag) {
    var self = this, key = String(item.stream_id), hit = this.cache[key];
    if (hit && Date.now() - hit.at < 300000) return Promise.resolve(hit.rows);
    if (this.useXMLTV()) return this.loadXMLTV().then(function () { return self.fromXML(item) || []; });
    if (!this.api || this.api.type !== 'xtream') return Promise.resolve([]);
    return this.api.getShortEpg(item.stream_id, tag).then(function (rows) {
      var list = fromXtream(rows);
      self.remember(key, list);
      return list;
    }, function () { return []; });
  };
  /* Full listing (Guide). Cached for 10 minutes per channel. */
  Service.prototype.day = function (item, tag) {
    var self = this, key = String(item.stream_id), hit = this.full[key];
    if (hit && Date.now() - hit.at < 600000) return Promise.resolve(hit.rows);
    if (this.useXMLTV()) return this.loadXMLTV().then(function () { return self.fromXML(item) || []; });
    if (!this.api || this.api.type !== 'xtream') return Promise.resolve([]);
    return this.api.getFullEpg(item.stream_id, tag).then(function (rows) {
      var list = fromXtream(rows), keys = Object.keys(self.full);
      if (keys.length > 120) delete self.full[keys[0]];
      self.full[key] = { at: Date.now(), rows: list };
      return list;
    });
  };
  Service.split = function (rows, now) {
    now = now || Date.now();
    var current = null, next = [];
    for (var i = 0; i < rows.length; i++) {
      var e = rows[i];
      if (!current && e.start <= now && e.end > now) current = e;
      else if (e.start >= (current ? current.end : now) && next.length < 4) next.push(e);
    }
    return { current: current, next: next };
  };

  window.VIPTVGuide = { date: date, parse: parse, XMLTVParser: XMLTVParser, fromXtream: fromXtream, decodeXML: decodeXML, Service: Service };
}(window));
