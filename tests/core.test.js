/* Unit tests for the non-UI modules. Run with Node >= 18: node tests/core.test.js */
'use strict';
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const nodeCrypto = require('node:crypto'), { webcrypto } = nodeCrypto;
const root = path.join(__dirname, '../apps/webos/app/js');

/* ---------- Sandbox: fake timers, storage, XHR ---------- */
const disk = new Map(); let storageFail = false;
const timers = new Map(), delays = new Map(); let seq = 0;
function later(fn, ms) { timers.set(++seq, fn); delays.set(seq, ms); return seq; }
function fire(id) { const f = timers.get(id); timers.delete(id); if (f) f(); }
function fireAll(filter) { for (const [id, ms] of [...delays]) if (timers.has(id) && (!filter || filter(ms))) fire(id); }
class Media {
  constructor() { this.handlers = {}; this.currentTime = 0; this.duration = 100; this.paused = true; this.buffered = { length: 0 }; this.attrs = {}; }
  setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; } load() {} pause() { this.paused = true; }
  play() { this.paused = false; return Promise.resolve(); } addEventListener(k, f) { (this.handlers[k] ??= []).push(f); } emit(k) { (this.handlers[k] || []).forEach((f) => f()); }
}
let xhrHandler = null; const xhrLog = [];
class FakeXHR {
  constructor() { this.readyState = 0; this.status = 0; this.responseText = ''; this.responseURL = ''; this.headers = {}; }
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader(k, v) { this.headers[k] = v; }
  getResponseHeader(k) { return (this.resHeaders || {})[k] || null; }
  send(body) { this.body = body; xhrLog.push(this); if (xhrHandler) xhrHandler(this); }
  abort() { if (this.aborted) return; this.aborted = true; this.onabort && this.onabort(); }
  respond(status, text, extra) {
    extra = extra || {}; this.resHeaders = extra.headers || {}; this.readyState = 2; this.onreadystatechange && this.onreadystatechange();
    if (this.aborted) return;
    this.status = status; this.responseURL = extra.url || this.url;
    if (extra.chunks) { let acc = ''; for (const c of extra.chunks) { acc += c; this.responseText = acc; this.onprogress && this.onprogress({ loaded: acc.length }); if (this.aborted) return; } }
    else { this.responseText = text; this.onprogress && this.onprogress({ loaded: text.length }); if (this.aborted) return; }
    this.readyState = 4; this.onload && this.onload();
  }
}
const docEl = { setAttribute() {} };
const doc = { readyState: 'loading', documentElement: docEl, addEventListener() {}, createElement() { return new Media(); }, getElementById() { return null; }, hidden: false };
const ctx = {
  console, navigator: { onLine: true, language: 'it-IT' }, URL, TextEncoder, TextDecoder, crypto: webcrypto, Uint8Array, WeakSet, btoa, atob, document: doc,
  localStorage: { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => { if (storageFail) throw Error('quota'); disk.set(k, String(v)); }, removeItem: (k) => disk.delete(k), get length() { return disk.size; }, key: (i) => [...disk.keys()][i] },
  addEventListener() {}, setTimeout: later, clearTimeout: (i) => { timers.delete(i); }, setInterval: later, clearInterval: (i) => { timers.delete(i); },
  XMLHttpRequest: FakeXHR, Blob, ReadableStream: undefined, fetch: undefined
};
ctx.window = ctx; vm.createContext(ctx);
function load(n) { vm.runInContext(fs.readFileSync(path.join(root, n + '.js'), 'utf8'), ctx, { filename: n + '.js' }); }
for (const n of ['core', 'i18n']) load(n);
const LANG_FILES = fs.readdirSync(path.join(root, 'lang')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
for (const n of LANG_FILES) load('lang/' + n);
/* Theme and accent lists come from boot.js (it touches the DOM, so the lists are read from its source). */
const bootSrc = fs.readFileSync(path.join(root, 'boot.js'), 'utf8');
const listOf = (name) => JSON.parse(new RegExp(name + ':\\s*(\\[[^\\]]*\\])').exec(bootSrc)[1].replace(/'/g, '"'));
ctx.VIPTVBoot = { NAME: 'VIPTV WebOS', VERSION: '1.0.0', VERSION_NAME: '1.0', THEMES: listOf('THEMES'), DEFAULT_THEME: 'graphite', ACCENTS: listOf('ACCENTS'), DEFAULT_ACCENT: 'teal' };
for (const n of ['net', 'cache', 'api', 'guide', 'health', 'store', 'player', 'mock-data']) load(n);
const C = ctx.VIPTVCore, Net = ctx.VIPTVNet, Api = ctx.VIPTVApi, G = ctx.VIPTVGuide, S = ctx.VIPTVStore, I18n = ctx.VIPTVI18n;

let count = 0;
/* Values created inside the vm realm have other prototypes: compare through JSON. */
const eq = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a === undefined ? null : a)), b, m);
async function check(name, fn) { await fn(); count++; console.log('PASS', name); }
const flush = () => new Promise((r) => setImmediate(r));

/* Reference implementation with URLSearchParams.sort (not available in Chromium 53). */
function referenceKey(url) {
  const u = new URL(url); u.hash = '';
  Array.from(u.searchParams.keys()).forEach((k) => { if (/^(token|access_token|auth|signature|sig|expires|expiry|exp|password|username|session|sessionid|key|hdnts|hdnea)$/i.test(k)) u.searchParams.delete(k); });
  u.searchParams.sort(); return u.href;
}

(async () => {
  await check('Canonical URL identical to the URLSearchParams reference (without searchParams.sort)', () => {
    ['https://a.test/live/1.ts?token=x&b=2&a=1', 'https://a.test/x?q=hello world&z=(1)!~*\'', 'https://A.test:443/p?username=u&password=p', 'https://a.test/p?x=%2F&y=a+b#frag',
      'https://a.test/p?', 'https://a.test/p?only=1', 'https://a.test/p?b=1&a=2&b=0&a=1', 'http://a.test/p?é=ü&k=%E2%82%AC', 'https://a.test/p?token=1'].forEach((u) => assert.equal(Api.canonicalURL(u), referenceKey(u), u));
  });

  await check('M3U: quoted commas, relative URLs, EXTGRP before or after EXTINF, stable IDs', () => {
    const a = '#EXTINF:-1 tvg-id="one" group-title="News, HD",Channel, one\n/one.m3u8', b = '#EXTINF:-1 group-title="News",Channel 2\nhttps://example.test/two.ts?token=abc';
    const rows = Api.parseM3U('#EXTM3U\n' + a + '\n' + b, 'https://example.test/list.m3u');
    assert.equal(rows[0].name, 'Channel, one'); assert.equal(rows[0].category_id, 'News, HD'); assert.equal(rows[0].url, 'https://example.test/one.m3u8');
    assert.equal(rows[1].stream_id, Api.hashID('Channel 2|News|' + referenceKey('https://example.test/two.ts?token=abc')));
    const g = Api.parseM3U('#EXTM3U\n#EXTINF:-1,No group\n#EXTGRP:Sport\nhttps://e.test/s.ts\n#EXTINF:-1,\nhttps://e.test/u.ts\n#EXTGRP:News\n#EXTINF:-1,Before\nhttps://e.test/b.ts\n#EXTINF:-1,After\nhttps://e.test/a.ts');
    assert.equal(g[0].category_id, 'Sport'); assert.equal(g[1].category_id, '__uncategorized'); assert.equal(g[1].category_name, ''); assert.equal(g[1].name, '');
    assert.equal(g[2].category_id, 'News'); assert.equal(g[3].category_id, '__uncategorized'); /* EXTGRP applies to the next entry only */
  });

  await check('M3U incremental parsing equals whole parsing, HLS rejected, size limit, HTTP filter', () => {
    let text = '#EXTM3U x-tvg-url="https://e.test/epg.xml"\n';
    for (let i = 0; i < 300; i++) text += '#EXTINF:-1 tvg-id="c' + i + '" group-title="G' + (i % 7) + '",Channel ' + i + '\r\n' + (i % 50 === 0 ? 'http' : 'https') + '://e.test/live/' + i + '.ts\n';
    const whole = Api.parseM3U(text, null);
    const p = new Api.M3UParser(null); for (let i = 0; i < text.length; i += 37) p.push(text.slice(i, i + 37));
    eq(JSON.stringify(p.end()), JSON.stringify(whole)); assert.equal(whole.length, 300);
    assert.throws(() => Api.parseM3U('#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nseg.ts'), /HLS/);
    assert.throws(() => Api.parseM3U(text, null, { maxBytes: 5000 }), /too large/);
    const strict = new Api.M3UParser(null, { accept: C.isHTTPS }); strict.push(text); assert.equal(strict.end().length, 294); assert.equal(strict.rejectedHttp, 6);
  });

  await check('M3U compact entries: shared address prefixes, getters, cache round trip, limit on parsed memory', () => {
    let text = '#EXTM3U\n';
    for (let i = 0; i < 2000; i++) text += '#EXTINF:-1 tvg-id="c' + i + '" tvg-name="Film ' + i + '" tvg-logo="https://img.test/t/p/w600/' + i + 'abc.jpg" group-title="Film | ' + (i % 3) + '",Film ' + i + '\nhttp://host.test:8080/movie/user/pass/' + i + '.mkv\n';
    const p = new Api.M3UParser(null); p.push(text); const rows = p.end();
    assert.equal(rows.length, 2000); assert.equal(p.table.prefixes.length, 3, 'one prefix per distinct path, plus the empty one');
    assert.equal(rows[42].url, 'http://host.test:8080/movie/user/pass/42.mkv'); assert.equal(rows[42].stream_icon, 'https://img.test/t/p/w600/42abc.jpg');
    assert.equal(rows[42].tvg_name, '', 'tvg-name equal to the title is not stored twice');
    assert.equal(rows[42].category_id, rows[45].category_id); assert.equal(Object.keys(rows[42]).indexOf('url'), -1);
    const cloned = JSON.parse(JSON.stringify({ prefixes: p.table.prefixes, rows: rows }));
    const back = Api.M3UTable.restore(cloned.prefixes, cloned.rows).rows;
    assert.equal(back[1999].url, rows[1999].url); assert.equal(back[7].stream_icon, rows[7].stream_icon); assert.equal(back[7].name, 'Film 7');
    const noLogo = Api.parseM3U('#EXTM3U\n#EXTINF:-1,Bare\nhttps://e.test/a.ts'); assert.equal(noLogo[0].stream_icon, '');
    noLogo[0].url = 'https://e.test/b.ts'; assert.equal(noLogo[0].url, 'https://e.test/b.ts', 'url stays writable');
    assert.ok(p.bytes < text.length * 2, 'estimate well below the size of the text: ' + p.bytes + ' / ' + text.length);
  });

  await check('M3U catalog separates live, movies and sorted episodes', () => {
    const rows = Api.parseM3U('#EXTM3U\n#EXTINF:-1 tvg-type="live",Live\nhttps://e.test/a.ts\n#EXTINF:-1 group-title="Film",Movie\nhttps://e.test/movie/u/p/1.mp4\n#EXTINF:-1 group-title="TV",Show S02E03\nhttps://e.test/series/u/p/2.mkv\n#EXTINF:-1 group-title="TV",Show S01E02\nhttps://e.test/series/u/p/4.mkv\n#EXTINF:-1 group-title="TV",Show S01E01\nhttps://e.test/series/u/p/3.mkv');
    const cat = Api.m3uCatalog(rows);
    assert.equal(cat.live.length, 1); assert.equal(cat.movies.length, 1); assert.equal(cat.series.length, 1);
    eq(cat.series[0].episodes['1'].map((e) => e.episode_num), [1, 2]); assert.equal(cat.series[0].episodes['2'][0].episode_num, 3);
  });

  await check('Server parsing accepts pasted get.php links and builds candidate URLs', () => {
    const p = Api.parseServer('http://host.test:8080/get.php?username=me&password=s%26cret&type=m3u_plus');
    assert.equal(p.base, 'http://host.test:8080'); assert.equal(p.username, 'me'); assert.equal(p.password, 's&cret');
    assert.equal(Api.parseServer('host.test/player_api.php').base, 'https://host.test');
    const api = Api.create({ type: 'xtream', url: 'https://host.test/get.php?username=u&password=p' });
    assert.match(api.getLiveCandidates(7, ['m3u8', 'ts', 'mp4'])[0].url, /\/live\/u\/p\/7\.m3u8$/);
    eq(api.getLiveCandidates(7, ['m3u8', 'ts', 'mp4']).map((c) => c.format + ':' + (c.engine || 'native')), ['m3u8:native', 'ts:mse', 'ts:native']);
    assert.match(api.getMediaCandidates({ stream_id: 5, container_extension: 'mkv' }, 'movies', ['mp4'])[0].url, /\/movie\/u\/p\/5\.mkv$/);
    assert.equal(api.getMediaCandidates({ series_id: 1 }, 'series').length, 0);
    assert.throws(() => Api.create({ type: 'xtream', url: 'http://host.test', username: 'u', password: 'p' }), /HTTPS/);
    assert.equal(Api.create({ type: 'xtream', url: 'http://host.test', username: 'u', password: 'p', allowHttp: true }).acceptsStream('http://host.test/x'), true);
  });

  await check('Tolerant validation keeps good rows and drops only invalid ones; only used fields are kept', () => {
    const rows = Api.cleanRows([{ stream_id: 1, name: null }, { stream_id: {}, name: 'bad' }, null, { stream_id: '2', name: 'Two', category_id: {} }], 'live');
    assert.equal(rows.length, 2); assert.equal(rows[0].name, '#1'); assert.equal(rows[1].category_id, '');
    const slim = Api.cleanRows([{ stream_id: 5, name: 'Ch', num: 5, stream_icon: 'https://l.test/x.png', tv_archive: 1, tv_archive_duration: '3', stream_type: 'live', custom_sid: 'x', added: '1', category_ids: [1] }], 'live')[0];
    eq(Object.keys(slim).sort(), ['category_id', 'name', 'num', 'stream_icon', 'stream_id', 'tv_archive', 'tv_archive_duration']);
    eq(Object.keys(Api.cleanRows([{ series_id: 9, name: 'S', cover: 'c', plot: 'p', last_modified: '0', backdrop_path: ['x'] }], 'series')[0]).sort(), ['category_id', 'cover', 'name', 'plot', 'series_id']);
    const cats = Api.cleanCategories([{ category_id: 3, category_name: null }, { category_id: 3, category_name: 'dup' }, { category_name: 'x' }]);
    eq(cats, [{ category_id: '3', category_name: '#3' }]);
    eq(Api.cleanSeries({ episodes: [] }).episodes, {});
    assert.equal(Api.cleanSeries({ episodes: { 1: [{ id: 9, title: 'A' }, { id: null }], x: { id: 10 } } }).episodes['1'].length, 2);
  });

  await check('Xtream authentication rejects disabled and expired accounts', async () => {
    const api = Api.create({ type: 'xtream', url: 'https://host.test', username: 'u', password: 'p' });
    const reply = (info) => { xhrHandler = (x) => x.respond(200, JSON.stringify({ user_info: info, server_info: {} })); };
    reply({ auth: 1, status: 'Active', exp_date: String(Math.floor(Date.now() / 1000) + 86400) }); assert.equal((await api.authenticate()).user_info.status, 'Active');
    reply({ auth: 1, status: 'Banned' }); await assert.rejects(api.authenticate(), /banned/);
    reply({ auth: 1, status: 'Active', exp_date: '1000' }); await assert.rejects(api.authenticate(), /expired/);
    reply({ auth: 0 }); await assert.rejects(api.authenticate(), /rejected/);
    xhrHandler = null;
  });

  await check('Network queue: requests beyond the pool wait instead of failing; cancel by tag', async () => {
    xhrLog.length = 0; xhrHandler = null;
    const pool = new Net.Pool(2), results = [];
    const ps = [1, 2, 3, 4].map((i) => Net.request('https://e.test/' + i, { pool, tag: i === 4 ? 'drop' : 'keep' }).then((v) => results.push(v), (e) => results.push(e.message)));
    assert.equal(xhrLog.length, 2); assert.equal(pool.size(), 4);
    pool.cancel('drop');
    xhrLog[0].respond(200, '{"n":1}'); await flush(); assert.equal(xhrLog.length, 3);
    xhrLog[1].respond(200, '[2]'); xhrLog[2].respond(200, 'text'); await Promise.all(ps);
    eq(results.map((r) => JSON.stringify(r)).sort(), ['"Request cancelled"', '"text"', '[2]', '{"n":1}'].sort());
  });

  await check('Network limits: size, timeout, HTTP status, redirect policy, 204', async () => {
    xhrHandler = (x) => x.respond(200, '', { chunks: ['x'.repeat(10), 'x'.repeat(10)] });
    await assert.rejects(Net.request('https://e.test/a', { max: 15 }), /too large/);
    xhrHandler = (x) => x.respond(200, '', { headers: { 'Content-Length': '999' } });
    await assert.rejects(Net.request('https://e.test/a', { max: 100 }), /too large/);
    xhrHandler = (x) => { x.ontimeout(); }; await assert.rejects(Net.request('https://e.test/a'), /Timeout/);
    xhrHandler = (x) => x.respond(404, 'no'); await assert.rejects(Net.request('https://e.test/a'), /HTTP 404/);
    xhrHandler = (x) => x.respond(200, 'ok', { url: 'http://evil.test/' }); await assert.rejects(Net.request('https://e.test/a', { policy: C.isHTTPS }), /redirect/);
    xhrHandler = (x) => x.respond(200, 'ok', { url: 'https://lb.test/a' }); assert.equal(await Net.request('https://e.test/a', { policy: C.isHTTPS }), 'ok');
    xhrHandler = (x) => x.respond(204, ''); assert.equal(await Net.request('https://e.test/a', { allow204: true }), null);
    await assert.rejects(Net.request('http://e.test/a', { policy: C.isHTTPS }), /HTTPS required/);
    await assert.rejects(Net.request('https://user:pw@e.test/a'), /Invalid URL/);
    await assert.rejects(Net.request('not a url'), /Invalid URL/);
    assert.equal(C.errorKey(new Error('Invalid URL')).key, 'err.url'); assert.equal(C.errorKey(new Error('HTTPS required')).key, 'err.https');
    xhrHandler = (x) => x.respond(404, '<html>not found</html>', { chunks: ['<html>', 'not found</html>'] });
    const seen = []; await assert.rejects(Net.stream('https://e.test/s', (t) => seen.push(t), { forceXHR: true }), /HTTP 404/); eq(seen, []);
    xhrHandler = null;
  });

  await check('Streaming download: XHR fallback and fetch reader deliver ordered chunks, limit enforced', async () => {
    const parts = [];
    xhrHandler = (x) => x.respond(200, '', { chunks: ['ab', 'cd', 'ef'] });
    const r = await Net.stream('https://e.test/s', (t) => parts.push(t), { forceXHR: true });
    assert.equal(parts.join(''), 'abcdef'); assert.equal(r.bytes, 6);
    const enc = new TextEncoder(), chunks = ['grü', 'ße', ' ok'].map((s) => enc.encode(s));
    ctx.ReadableStream = function () {};
    ctx.fetch = async (url, init) => { assert.equal(init.credentials, 'omit'); let i = 0; return { ok: true, status: 200, url, headers: { get: () => null }, body: { getReader: () => ({ read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }), cancel: async () => {} }) } }; };
    let out = ''; await Net.stream('https://e.test/f', (t) => { out += t; }); assert.equal(out, 'grüße ok');
    await assert.rejects(Net.stream('https://e.test/f', () => {}, { max: 4 }), /too large/);
    await assert.rejects(Net.stream('https://e.test/f', () => { throw new Error('Playlist too large'); }), /too large/);
    ctx.fetch = undefined; ctx.ReadableStream = undefined; xhrHandler = null;
  });

  await check('XMLTV incremental parser: offsets, entities, CDATA, window, names, no entity expansion', () => {
    const now = Date.UTC(2026, 11, 3, 12), fmt = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
    let xml = '<?xml version="1.0"?><!DOCTYPE tv SYSTEM "xmltv.dtd"><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><tv>' +
      '<channel id="rai1.it"><display-name lang="it">Rai 1</display-name></channel>';
    for (let h = -6; h < 48; h++) xml += '<programme start="' + fmt(now + h * 3600000) + '" stop="' + fmt(now + (h + 1) * 3600000) + '" channel="rai1.it"><title>Show &amp; Co &#233; &e;</title><desc><![CDATA[<b>Bold</b> text]]></desc></programme>';
    xml += '<programme start="20261203130000 +0100" stop="20261203140000 +0100" channel="other"/></tv>';
    const opts = { from: now - 3600000, to: now + 24 * 3600000 };
    const whole = G.parse(xml, opts), p = new G.XMLTVParser(opts);
    for (let i = 0; i < xml.length; i += 53) p.push(xml.slice(i, i + 53));
    const inc = p.end();
    assert.equal(JSON.stringify(inc.programmes), JSON.stringify(whole.programmes));
    const rows = whole.programmes['rai1.it'];
    assert.equal(rows.length, 25); assert.equal(rows[0].title, 'Show & Co é &e;'); assert.equal(rows[0].description, 'Bold text');
    assert.equal(whole.names['rai 1'], 'rai1.it'); assert.ok(!JSON.stringify(whole).includes('passwd'));
    assert.equal(G.date('20261203150000 +0100'), Date.UTC(2026, 11, 3, 14)); assert.equal(G.date('202612031500 -05:00'), Date.UTC(2026, 11, 3, 20));
    assert.throws(() => new G.XMLTVParser().push('\x1f�\b\0'), /Compressed/);
  });

  await check('Xtream EPG normalization decodes base64 titles and drops invalid ranges', () => {
    const rows = G.fromXtream([{ start_timestamp: '100', stop_timestamp: '200', title: Buffer.from('Notiziario è').toString('base64') }, { start_timestamp: '300', stop_timestamp: '200', title: 'x' }]);
    assert.equal(rows.length, 1); assert.equal(rows[0].title, 'Notiziario è'); assert.equal(rows[0].start, 100000);
    const s = G.Service.split([{ start: 0, end: 10, title: 'a' }, { start: 10, end: 20, title: 'b' }, { start: 20, end: 30, title: 'c' }], 15);
    assert.equal(s.current.title, 'b'); assert.equal(s.next[0].title, 'c');
  });

  const cfg = { type: 'xtream', url: 'https://secret.test', username: 'secret-user', password: 'secret-password' };
  let pid;
  await check('Remember mode: credentials in a separate key, never in state or backups; automatic start', async () => {
    const o = await S.identify(cfg, { remember: true });
    pid = S.saveProvider(cfg, o);
    assert.ok(!disk.get('viptv.state').includes('secret-password'));
    assert.ok(disk.get('viptv.credentials').includes('secret-password'));
    assert.equal(S.startup().action, 'connect'); assert.equal(S.startup().config.password, 'secret-password');
    assert.ok(!S.exportPayload().includes('secret'));
    const env = await S.exportBackup(''); assert.ok(!env.includes('secret-password'));
  });

  await check('Vault mode: AES-GCM, unlock prompt at start, wrong passphrase rejected, no secret persisted', async () => {
    const c2 = { ...cfg, url: 'https://vault.test' }, o = await S.identify(c2, {});
    o.vault = await S.prepareVault(c2, 'long-test-passphrase'); o.remember = false;
    const vid = S.saveProvider(c2, o);
    assert.ok(![...disk.values()].join('').includes('vault.test'));
    S.clearProvider(); S.activate(vid);
    eq(S.startup(), { action: 'unlock', id: vid, name: S.activeProfile().name });
    await assert.rejects(S.unlock(vid, 'incorrect-passphrase'), /Wrong passphrase/);
    assert.equal((await S.unlock(vid, 'long-test-passphrase')).url, 'https://vault.test');
    await assert.rejects(S.prepareVault(c2, 'short'), /Passphrase/);
    S.activate(pid);
  });

  await check('Profile identity: same provider reuses its profile, another URL creates a new one, editing keeps it', async () => {
    S.clearProvider(); S.activate(pid);
    assert.equal((await S.identify(cfg, { id: pid })).id, pid);
    assert.equal((await S.identify({ ...cfg, url: 'https://other.test' }, { id: pid })).id, '');
    const kept = await S.identify({ ...cfg, url: 'https://new-domain.test' }, { id: pid, keep: true });
    assert.equal(kept.id, pid); assert.ok(kept.identity.hash);
    S.saveProvider({ ...cfg, url: 'https://new-domain.test' }, Object.assign(kept, { remember: true }));
    assert.equal(S.getProfiles().filter((p) => p.id === pid).length, 1); assert.equal(S.remembered(pid).url, 'https://new-domain.test');
    S.saveProvider(cfg, Object.assign(await S.identify(cfg, { id: pid, keep: true }), { remember: true }));
  });

  await check('Fresh install: menu language from the TV, welcome screen pending, reconnection on, live history off', () => {
    disk.clear(); load('store'); const F = ctx.VIPTVStore, s = F.getSettings();
    assert.equal(s.language, 'it'); assert.equal(s.onboarded, false); assert.equal(s.continuousReconnect, true);
    assert.equal(s.liveHistory, false); assert.equal(s.theme, 'graphite'); assert.equal(s.aspect, 'contain');
    ctx.navigator.language = 'ja-JP'; disk.clear(); load('store'); assert.equal(ctx.VIPTVStore.getSettings().language, 'en'); ctx.navigator.language = 'it-IT';
  });

  let St;
  await check('Backup v2: plain and encrypted roundtrip, tamper detection, wrong passphrase', async () => {
    disk.clear(); load('store'); St = ctx.VIPTVStore;
    const o = await St.identify(cfg, { remember: true }); const id = St.saveProvider(cfg, o);
    St.toggleFavorite({ stream_id: 7, name: 'Seven', stream_icon: 'https://logo.test/7.png', num: '7' }, 'live');
    const plain = await St.exportBackup('');
    assert.equal(JSON.parse(await St.readBackup(plain, '')).profiles[0].id, id);
    const bad = JSON.parse(plain); bad.payload = bad.payload.replace('Seven', 'Sevem');
    await assert.rejects(St.readBackup(JSON.stringify(bad), ''), /integrity/);
    const enc = await St.exportBackup('backup-pass-123');
    assert.ok(!enc.includes('Seven')); assert.equal(St.describeBackup(enc).encrypted, true);
    await assert.rejects(St.readBackup(enc, ''), /Passphrase required/);
    await assert.rejects(St.readBackup(enc, 'wrong-pass-123'), /Wrong passphrase/);
    assert.ok((await St.readBackup(enc, 'backup-pass-123')).includes('Seven'));
    await assert.rejects(St.readBackup('{"a":1}', ''), /Invalid envelope/);
  });

  await check('Backup excludes PIN; import keeps local PIN, downgrades child roles without PIN, keeps remembered credentials', async () => {
    const rec = await St.newPinRecord('1234'); assert.ok(St.saveSettings({ parental: Object.assign(rec, { blockAll: false, categories: [] }) }));
    const fid = St.addFamily('Kids'); assert.ok(St.setFamilyRole(fid, 'child'));
    const payload = await St.readBackup(await St.exportBackup(''), '');
    assert.ok(!payload.includes('parental')); assert.ok(!payload.includes('pinLock'));
    St.saveSettings({ parental: null });
    St.importConfig(payload);
    assert.ok(St.getFamilies().every((f) => f.role === 'admin'));
    assert.equal(St.startup().action, 'connect');
    const st = JSON.parse(payload); st.profiles[0].id = 'BAD';
    assert.throws(() => St.importConfig(JSON.stringify(st)), /Invalid backup/);
  });

  await check('Backup validation rejects unknown themes, accents and picture formats', () => {
    const x = JSON.parse(St.exportPayload());
    assert.ok(St._validateBackup(x));
    ['theme', 'accent', 'aspect'].forEach((k) => { const y = JSON.parse(JSON.stringify(x)); y.settings[k] = 'unknown'; assert.throws(() => St._validateBackup(y), /Invalid backup/); });
  });

  await check('Local snapshots: max 3, listed newest first, restorable and removable', async () => {
    for (let i = 0; i < 4; i++) assert.ok(St.saveSnapshot(await St.exportBackup('')));
    const list = St.snapshots(); assert.equal(list.length, 3);
    assert.ok(St.getSnapshot(0).includes('viptv-backup')); assert.ok(St.removeSnapshot(2)); assert.equal(St.snapshots().length, 2);
  });

  await check('Favorites keep metadata, can be reordered, quota errors roll back', () => {
    const start = St.startup(); St.saveProvider(start.config, { id: start.id }); /* reconnect after the import */
    const f = St.favorites('live')[0]; assert.equal(f.stream_icon, 'https://logo.test/7.png'); assert.equal(f.num, '7');
    St.toggleFavorite({ stream_id: 8, name: 'Eight' }, 'live');
    assert.ok(St.reorderFavorites('live', ['8'])); assert.equal(St.favorites('live')[0].id, '8');
    storageFail = true; assert.equal(St.toggleFavorite({ stream_id: 9, name: 'Nine' }, 'live'), null); storageFail = false;
    assert.equal(St.isFavorite('live', '9'), false);
  });

  await check('Resume and history writes are debounced and flushed', () => {
    const before = disk.get('viptv.state');
    St.saveResume('movies:1', 120); St.addRecent({ stream_id: 1, name: 'M' }, 'movies');
    assert.equal(disk.get('viptv.state'), before);
    St.flush(); assert.ok(disk.get('viptv.state').includes('"movies:1":120'));
    assert.ok(St.saveResume('movies:1', 130, true)); assert.ok(disk.get('viptv.state').includes('"movies:1":130'));
  });

  await check('Watched films and episodes and the Up next time: saved, kept in backups, validated, cleared with the history', () => {
    assert.equal(St.getPreferences().upNext, 90);
    assert.ok(!St.isWatched('episode:3001'));
    assert.ok(St.markWatched('episode:3001')); assert.ok(St.markWatched('movies:7'));
    assert.ok(St.isWatched('episode:3001') && St.isWatched('movies:7'));
    assert.ok(St.savePreferences({ upNext: 150 }));
    const x = JSON.parse(St.exportPayload());
    const y = St._validateBackup(x);
    const sc = Object.keys(y.scopes).map((k) => y.scopes[k]).find((v) => v.watched && v.watched['movies:7']);
    assert.ok(sc && sc.watched['episode:3001'] === 1);
    assert.ok(y.families.some((f) => f.preferences.upNext === 150));
    const bad1 = JSON.parse(JSON.stringify(x)); bad1.families[0].preferences.upNext = 45; assert.throws(() => St._validateBackup(bad1), /Invalid backup/);
    const bad2 = JSON.parse(JSON.stringify(x)); const k2 = Object.keys(bad2.scopes).find((k) => bad2.scopes[k].watched && bad2.scopes[k].watched['movies:7']); bad2.scopes[k2].watched['movies:7'] = 'yes'; assert.throws(() => St._validateBackup(bad2), /Invalid backup/);
    assert.ok(St.clearHistory()); assert.ok(!St.isWatched('movies:7'));
    assert.ok(St.savePreferences({ upNext: 90 }));
  });

  await check('PIN hashing: WebCrypto and pure-JS fallback match PBKDF2-SHA256', async () => {
    const salt = Array.from(nodeCrypto.randomBytes(16)), expected = Array.from(nodeCrypto.pbkdf2Sync('2468', Buffer.from(salt), 100000, 32, 'sha256')).join(',');
    assert.equal(await St.pinHash('2468', salt, 100000), expected);
    const jsPromise = St.pinHash('2468', salt, 4000); fireAll((ms) => ms === 0); const js = await jsPromise;
    assert.equal(js, Array.from(nodeCrypto.pbkdf2Sync('2468', Buffer.from(salt), 4000, 32, 'sha256')).join(','));
    assert.equal(Buffer.from(C.sha256('abc')).toString('hex'), nodeCrypto.createHash('sha256').update('abc').digest('hex'));
  });

  /* ---------- Player engine ---------- */
  function host() { return { firstChild: null, insertBefore(v) { this.firstChild = v; v.parentNode = this; }, removeChild(v) { if (this.firstChild === v) this.firstChild = null; v.parentNode = null; } }; }
  const P = ctx.VIPTVPlayer, media = [{ url: 'https://e.test/a.ts' }, { url: 'https://e.test/b.ts' }];
  await check('Player: resume position, no native controls, fallback after errors', () => {
    let saved = 0; const e = new P(host(), { resume: 42, save: (x) => { saved = x; } });
    e.start([{ url: 'https://e.test/a.mp4' }, { url: 'https://e.test/b.mkv' }]);
    assert.equal(e.video.controls, false);
    e.video.emit('loadedmetadata'); assert.equal(e.video.currentTime, 42);
    const v = e.video; v.error = { code: 4 }; v.emit('error'); v.emit('error'); assert.equal(e.index, 1);
    fire(e.timer); assert.equal(e.video.src, 'https://e.test/b.mkv'); assert.ok(saved >= 42); e.stop();
  });
  await check('Player: retries the same live source twice after playback, then falls back; one owner at a time', () => {
    const a = new P(host(), { live: true }), b = new P(host(), { live: true });
    a.start(media); a.video.emit('playing'); a.video.emit('error'); assert.equal(a.index, 0); fire(a.timer);
    a.video.emit('playing'); a.video.emit('error'); assert.equal(a.index, 0); fire(a.timer); a.video.emit('error'); assert.equal(a.index, 1);
    b.start(media); assert.equal(a.state, 'stopped'); assert.equal(P.owner(), b); b.stop();
  });
  await check('Player: paused VOD stays paused across suspend/resume; seek within bounds', () => {
    const e = new P(host(), {}); e.start(media); e.video.emit('playing'); e.video.currentTime = 47; e.video.pause(); e.video.emit('pause');
    e.suspend(); e.resume(); assert.equal(e.video.autoplay, false); e.video.emit('loadedmetadata'); assert.equal(e.video.currentTime, 47); assert.equal(e.state, 'paused');
    e.video.duration = 100; e.video.currentTime = 95; assert.ok(e.seekBy(30)); assert.equal(e.video.currentTime, 99.5); e.stop();
  });
  await check('Player: offline does not consume retries; continuous reconnect is opt-in with capped backoff', () => {
    const e = new P(host(), { live: true }); ctx.navigator.onLine = false; e.start(media); assert.equal(e.state, 'offline'); assert.equal(e.stats.attempts, 0);
    ctx.navigator.onLine = true; fire(e.timer); assert.equal(e.state, 'connecting'); e.stop();
    const c = new P(host(), { live: true, continuous: true }); c.start([media[0]]);
    for (let n = 0; n < 6; n++) { c.video.emit('error'); fire(c.timer); assert.equal(c.state, 'retry-wait'); assert.equal(delays.get(c.timer), Math.min(60000, 5000 * 2 ** Math.min(4, n))); if (n < 5) fire(c.timer); }
    const pending = timers.get(c.timer); c.stop(); pending && pending(); assert.equal(c.state, 'stopped');
    const f = new P(host(), { live: true }); f.start([media[0]]); f.video.emit('error'); fire(f.timer); assert.equal(f.state, 'failed');
  });

  await check('Player: the full player takes over the running preview (same <video>, unmuted, new callbacks, playing again if the move paused it); stalled is not buffering', () => {
    const states = [], box = host(), full = host();
    const e = new P(box, { preview: true, live: true }); e.start(media); const v = e.video; v.emit('playing');
    assert.equal(v.muted, true);
    let played = 0; v.play = () => { played++; v.paused = false; return Promise.resolve(); }; v.paused = true; // paused by the move
    e.adopt(full, { live: true, state: (st) => states.push(st) });
    assert.equal(e.video, v); assert.equal(full.firstChild, v); assert.equal(v.muted, false); eq(states, ['playing']); assert.ok(e.health);
    assert.equal(played, 1, 'a video paused by the move goes on');
    v.emit('stalled'); assert.equal(e.state, 'playing'); v.emit('waiting'); assert.equal(e.state, 'buffering');
    e.addBlob('blob:x'); e.stop(); eq(e.blobs, []);
  });
  await check('Core helpers: debounce.flush keeps its arguments; TMDB posters use the 342 px rendition; image names with spaces', () => {
    assert.equal(C.imageURL('http://h.test/img/Episodio 1.jpg'), 'http://h.test/img/Episodio%201.jpg'); assert.equal(C.imageURL('javascript:alert(1)'), '');
    const got = []; const d = C.debounce(function (x) { got.push(x); }, 1000); d('a'); d('b'); d.flush(); eq(got, ['b']);
    assert.equal(C.thumb('https://image.tmdb.org/t/p/original/abc.jpg'), 'https://image.tmdb.org/t/p/w342/abc.jpg');
    assert.equal(C.thumb('https://image.tmdb.org/t/p/w600_and_h900_bestv2/abc.jpg'), 'https://image.tmdb.org/t/p/w342/abc.jpg');
    assert.equal(C.thumb('https://other.test/t/p/original/abc.jpg'), 'https://other.test/t/p/original/abc.jpg');
  });
  await check('Health summary: observed time, pause excluded, interruptions recovered', () => {
    let t = 0; const H = new ctx.VIPTVHealth.Session(() => t);
    H.transition('connecting'); t = 1000; H.transition('playing'); t = 31000; H.sample(6, 'playing'); H.transition('buffering'); t = 41000; H.transition('retry-wait'); t = 51000; H.transition('playing'); t = 81000; H.sample(8, 'playing'); H.transition('paused'); t = 181000;
    const h = H.summary(); assert.equal(h.observed, 80000); assert.equal(h.downtime, 20000); assert.equal(h.availability, 75); assert.equal(h.meanBuffer, 7); assert.equal(h.recovered, 1);
  });

  /* ---------- App services (with a minimal UI stub) ---------- */
  const toasts = [];
  ctx.VIPTVUI = { toast: (m) => toasts.push(m), busy() {}, go() {}, refresh() {}, alert: () => Promise.resolve(true), dialog: () => Promise.resolve('resume'), prompt: () => Promise.resolve(ctx.__pin), player: { open() {}, close() {}, isOpen: () => false } };
  load('app'); const A = ctx.VIPTVApp;
  await check('App cache: LRU by count and by estimated bytes; an oversized category is shown without being cached', async () => {
    St.saveSettings({ cacheLimit: 2, cacheMiB: 4 }); A.demo = false; A.api = { type: 'xtream', cancel() {}, getCategoryItems: (k, id) => Promise.resolve([{ stream_id: id, name: 'Item ' + id, plot: id === 'huge' ? 'x'.repeat(2300000) : '' }]) }; A.invalidate();
    await A.loadCategory('movies', '1'); await A.loadCategory('movies', '2'); await A.loadCategory('movies', '1'); await A.loadCategory('movies', '3');
    assert.equal(A.cache.movies['2'], undefined); assert.ok(A.cache.movies['1']);
    const huge = await A.loadCategory('movies', 'huge'); assert.equal(huge.length, 1); assert.equal(A.cache.movies.huge, undefined); assert.ok(A.cache.movies['1']);
    let resolve; A.api.getCategoryItems = () => new Promise((r) => { resolve = r; }); const p = A.loadCategory('movies', '9'); A.invalidate(); resolve([{ stream_id: 9 }]);
    await assert.rejects(p, /cancel/); assert.equal(A.cache.movies['9'], undefined);
  });
  await check('App categories: user order applied, Favorites first and fixed, M3U entries without group localized', () => {
    A.setCategories('live', [{ category_id: '1', category_name: 'A' }, { category_id: '2', category_name: 'B' }, { category_id: '3', category_name: 'C' }]);
    A.saveOrder('live', ['3', '1']);
    eq(A.categoriesFor('live').map((c) => c.category_id), ['__fav', '3', '1', '2']);
    A.setCategories('movies', [{ category_id: '__uncategorized', category_name: '' }]);
    I18n.setLang('it'); assert.equal(A.categoriesFor('movies')[1].category_name, 'Senza categoria'); assert.equal(A.categoryName('movies', '__uncategorized'), 'Senza categoria'); I18n.setLang('en');
  });
  await check('Parental: chosen categories (kind-scoped) or everything; PIN lock after 5 errors', async () => {
    const rec = await St.newPinRecord('4321'); St.saveSettings({ parental: Object.assign(rec, { blockAll: false, categories: ['movies:77', '12'] }), pinLock: { failures: 0, until: 0 } });
    assert.ok(A.isRestricted({ name: 'x', category_id: 77 }, 'movies'));
    assert.ok(!A.isRestricted({ name: 'x', category_id: 77 }, 'live')); assert.ok(A.isRestricted({ name: 'x', category_id: 12 }, 'live')); assert.ok(A.isRestricted({ name: 'x', category_id: 12 }, 'replay'));
    assert.ok(!A.isRestricted({ name: 'x', category_id: 5 }, 'movies'));
    St.saveSettings({ parental: Object.assign(St.getSettings().parental, { blockAll: true }) }); assert.ok(A.isRestricted({ name: 'x', category_id: 5 }, 'movies'));
    St.saveSettings({ parental: Object.assign(St.getSettings().parental, { blockAll: false }) });
    assert.equal(await A.verifyPin('4321'), true);
    for (let i = 0; i < 5; i++) assert.equal(await A.verifyPin('0000'), false);
    assert.equal(await A.verifyPin('4321'), false); assert.ok(St.getSettings().pinLock.until > Date.now());
    St.saveSettings({ parental: null, pinLock: { failures: 0, until: 0 } });
  });
  await check('Zapping skips protected channels and wraps around; channel number by own number only, across categories', async () => {
    const rec = await St.newPinRecord('1111'); St.saveSettings({ parental: Object.assign(rec, { blockAll: false, categories: ['live:9'] }) });
    A.zapList = [{ stream_id: 1, num: '101', name: 'One' }, { stream_id: 2, num: '102', name: 'Two', category_id: 9 }, { stream_id: 3, num: '103', name: 'Three' }];
    assert.equal(A.zap(1, A.zapList[0]).stream_id, 3); assert.equal(A.zap(1, A.zapList[2]).stream_id, 1); assert.equal(A.byNumber('103').name, 'Three');
    assert.equal(A.byNumber('2'), null); /* no positional fallback: "2" is not the second channel */
    A.cache.live.sport = [{ stream_id: 50, num: '500', name: 'Sport 1', category_id: 'sport' }];
    const f = A.findNumber('500'); assert.equal(f.item.name, 'Sport 1'); assert.equal(f.catId, 'sport');
    assert.equal(A.byNumber('500').name, 'Sport 1'); assert.equal(A.zapList, A.cache.live.sport);
    St.saveSettings({ parental: null });
  });

  await check('Candidates: provider URLs first, direct_source last, duplicates removed', () => {
    const api = Api.create({ type: 'xtream', url: 'https://host.test', username: 'u', password: 'p' }), saved = A.api; A.api = api;
    const live = A.liveCandidates({ stream_id: 7, direct_source: 'https://direct.test/7.ts' }, []);
    eq(live.map((c) => c.url), ['https://host.test/live/u/p/7.m3u8', 'https://host.test/live/u/p/7.ts', 'https://host.test/live/u/p/7.ts', 'https://direct.test/7.ts']);
    eq(live.map((c) => c.engine || 'native'), ['native', 'mse', 'native', 'native']);
    const vod = A.mediaCandidates({ stream_id: 5, container_extension: 'mkv', direct_source: 'https://host.test/movie/u/p/5.mkv' }, 'movies');
    assert.equal(vod[0].url, 'https://host.test/movie/u/p/5.mkv'); assert.equal(vod.filter((c) => /5\.mkv$/.test(c.url)).length, 1);
    A.api = saved;
  });

  await check('Live: allowed output formats respected, MPEG-TS through MSE first, M3U sources, the way that worked comes first', async () => {
    xhrHandler = (x) => x.respond(200, JSON.stringify({ user_info: { auth: 1, status: 'Active', allowed_output_formats: ['ts'] }, server_info: {} }));
    const api = Api.create({ type: 'xtream', url: 'https://host.test', username: 'u', password: 'p' });
    await api.authenticate(null);
    eq(api.outputFormats(), ['ts']);
    eq(api.getLiveCandidates(7, ['m3u8', 'ts']).map((c) => c.format + ':' + (c.engine || 'native')), ['ts:mse', 'm3u8:native', 'ts:native'], 'HLS not allowed: only as a last resort before TS to the TV player');
    eq(api.getLiveCandidates(7, ['ts']).map((c) => c.format + ':' + (c.engine || 'native')), ['ts:mse', 'ts:native'], 'TS only (user setting): no HLS');
    eq(api.getLiveCandidates(7, ['m3u8']).map((c) => c.format), ['ts', 'm3u8', 'ts'], 'a format the account refuses falls back to the allowed one');
    xhrHandler = null;
    eq(Api.liveSources('http://h.test:8080/u/p/123').map((c) => (c.engine || 'native') + ' ' + c.url), ['mse http://h.test:8080/u/p/123', 'native http://h.test:8080/live/u/p/123.m3u8', 'native http://h.test:8080/u/p/123'], 'Xtream-style M3U entry: HLS of the same panel as fallback');
    eq(Api.liveSources('http://h.test/live/u/p/123.ts').map((c) => c.format + ':' + (c.engine || 'native')), ['ts:mse', 'm3u8:native', 'ts:native']);
    eq(Api.liveSources('http://h.test/stream/abc.ts?x=1').map((c) => c.engine || 'native'), ['mse', 'native']);
    eq(Api.liveSources('http://h.test/live/index.m3u8').map((c) => c.engine || 'native'), ['native']);
    const saved = A.api, x = Api.create({ type: 'xtream', url: 'https://host.test', username: 'u', password: 'p' }); A.api = x;
    ctx.VIPTVStore.reset();
    eq(A.liveCandidates({ stream_id: 9 }, []).map((c) => c.format + ':' + (c.engine || 'native')), ['m3u8:native', 'ts:mse', 'ts:native']);
    A.liveWorked({ format: 'ts', engine: 'mse', url: 'x' });
    assert.equal(ctx.VIPTVStore.liveEngine(), 'mse|ts');
    eq(A.liveCandidates({ stream_id: 9 }, []).map((c) => c.format + ':' + (c.engine || 'native')), ['ts:mse', 'm3u8:native', 'ts:native']);
    A.mseRefused({ stream_id: 9 });
    eq(A.liveCandidates({ stream_id: 9 }, []).map((c) => c.format + ':' + (c.engine || 'native')), ['m3u8:native', 'ts:native', 'ts:mse'], 'a channel whose codec MSE refused tries MSE last');
    eq(A.liveCandidates({ stream_id: 10 }, []).map((c) => c.engine || 'native')[0], 'mse', 'other channels unchanged');
    ctx.VIPTVStore.reset(); assert.equal(ctx.VIPTVStore.liveEngine(), '');
    A.api = saved;
  });

  await check('Player: codecs described and those MSE refuses detected (H.265, Dolby audio)', () => {
    const P = ctx.VIPTVPlayer, saved = ctx.MediaSource;
    ctx.MediaSource = { isTypeSupported: (t) => /avc1|mp4a|audio\/mpeg/.test(t) };
    assert.equal(P.describeCodecs({ hasVideo: true, videoCodec: 'hvc1.1.6.L120.90', width: 1920, height: 1080, hasAudio: true, audioCodec: 'ac-3' }), 'H.265/HEVC 1920×1080 · Dolby AC-3');
    eq(P.unsupportedCodecs({ hasVideo: true, videoCodec: 'hvc1.1.6.L120.90', hasAudio: true, audioCodec: 'mp4a.40.2' }), ['H.265/HEVC']);
    eq(P.unsupportedCodecs({ hasVideo: true, videoCodec: 'avc1.640028', hasAudio: true, audioCodec: 'ec-3' }), ['Dolby E-AC-3']);
    eq(P.unsupportedCodecs({ hasVideo: true, videoCodec: 'avc1.640028', hasAudio: true, audioCodec: 'mp3' }), []);
    ctx.MediaSource = saved;
  });

  await check('Compact custom order: only the prefix that differs from the provider order is stored', () => {
    const natural = Array.from({ length: 5000 }, (_, i) => 'c' + i);
    const moved = natural.slice(); const x = moved.splice(300, 1)[0]; moved.unshift(x);
    const prefix = C.orderPrefix(moved, natural); eq(prefix, ['c300']);
    eq(C.sortBySaved(natural.map((id) => ({ id })), prefix, (o) => o.id).map((o) => o.id), moved);
    const swap = natural.slice(); [swap[10], swap[11]] = [swap[11], swap[10]];
    const p2 = C.orderPrefix(swap, natural); assert.ok(p2.length <= 12); eq(C.sortBySaved(natural.map((id) => ({ id })), p2, (o) => o.id).map((o) => o.id), swap);
    eq(C.orderPrefix(natural, natural), []);
    for (let r = 0; r < 200; r++) {
      const n = natural.slice(0, 40), d = n.slice();
      for (let k = 0; k < 3; k++) { const a = Math.floor(Math.random() * 40), b = Math.floor(Math.random() * 40), y = d.splice(a, 1)[0]; d.splice(b, 0, y); }
      eq(C.sortBySaved(n.map((id) => ({ id })), C.orderPrefix(d, n), (o) => o.id).map((o) => o.id), d);
    }
    A.demo = false; A.api = { type: 'xtream', cancel() {}, getCategoryItems: () => Promise.resolve(natural.map((id) => ({ stream_id: id, name: id }))) }; A.invalidate();
    return A.loadCategory('live', 'big').then((rows) => {
      const d = rows.map(C.idOf); const y = d.splice(4000, 1)[0]; d.unshift(y);
      assert.ok(A.saveOrder('live', null, 'big', d)); eq(St.getOrder('live').ch.big, ['c4000']);
      return A.loadCategory('live', 'big');
    }).then((rows) => { assert.equal(rows[0].stream_id, 'c4000'); assert.equal(rows[1].stream_id, 'c0'); });
  });

  await check('Favorites: complete reorder from move mode', () => {
    ['a', 'b', 'c'].forEach((id) => { if (!St.isFavorite('movies', id)) St.toggleFavorite({ stream_id: id, name: id }, 'movies'); });
    assert.ok(St.reorderFavorites('movies', ['c', 'a']));
    eq(St.favorites('movies').map((f) => f.id).filter((id) => ['a', 'b', 'c'].includes(id)), ['c', 'a', 'b']);
  });

  await check('Replay: archive window, timeshift URLs in server time (offset or provider start), not for M3U', async () => {
    const api = Api.create({ type: 'xtream', url: 'https://host.test', username: 'u', password: 'p' });
    const nowS = Math.floor(Date.UTC(2026, 11, 4, 12, 0) / 1000);
    xhrHandler = (x) => x.respond(200, JSON.stringify({ user_info: { auth: 1, status: 'Active' }, server_info: { timestamp_now: nowS, time_now: '2026-12-04 13:00:00', timezone: 'Europe/Rome' } }));
    await api.authenticate(); xhrHandler = null;
    const ch = { stream_id: 42, tv_archive: 1, tv_archive_duration: 2 }, now = Date.now();
    const prog = { start: now - 3 * 3600000, end: now - 2 * 3600000, title: 'News' };
    assert.ok(api.hasArchive(ch)); assert.ok(!api.hasArchive({ stream_id: 1, tv_archive: 0 }));
    assert.ok(api.canReplay(ch, prog)); assert.ok(!api.canReplay(ch, { start: now - 3600000, end: now + 3600000 })); assert.ok(!api.canReplay(ch, { start: now - 4 * 86400000, end: now - 4 * 86400000 + 3600000 }));
    const fixed = { start: Date.UTC(2026, 11, 4, 8, 0), end: Date.UTC(2026, 11, 4, 9, 30) };
    const c = api.getReplayCandidates({ ...ch, tv_archive_duration: 3650 }, fixed);
    eq(c.map((x) => x.format + ':' + (x.engine || 'native')), ['m3u8:native', 'ts:native', 'ts:mse', 'ts:native'], 'HLS archive first, then MPEG-TS (TV player, mpegts.js), then timeshift.php');
    assert.equal(c[0].url, 'https://host.test/timeshift/u/p/90/2026-12-04:09-00/42.m3u8'); assert.equal(c[1].url, 'https://host.test/timeshift/u/p/90/2026-12-04:09-00/42.ts');
    assert.match(c[3].url, /timeshift\.php\?username=u&password=p&stream=42&start=2026-12-04:09-00&duration=90$/);
    assert.match(api.getReplayCandidates({ ...ch, tv_archive_duration: 3650 }, { ...fixed, startLocal: '2026-12-04 10:15:00' })[1].url, /\/90\/2026-12-04:10-15\/42\.ts$/);
    const m3u = Api.create({ type: 'm3u', url: 'https://e.test/list.m3u' }); assert.equal(m3u.hasArchive(ch), false); eq(m3u.getReplayCandidates(ch, prog), []);
    assert.equal(G.fromXtream([{ start: '2026-12-04 10:15:00', start_timestamp: '100', stop_timestamp: '200', title: 'x' }])[0].startLocal, '2026-12-04 10:15:00');
  });

  await check('M3U: parsed playlist cached only for remembered credentials; Refresh downloads again', async () => {
    const store = new Map(); let downloads = 0;
    ctx.VIPTVCache = { get: (k) => Promise.resolve(store.has(k) ? store.get(k) : null), put: (k, v) => { store.set(k, v); return Promise.resolve(true); }, remove: (k) => { store.delete(k); return Promise.resolve(true); }, clear: () => { store.clear(); return Promise.resolve(true); } };
    xhrHandler = (x) => { downloads++; x.respond(200, '', { chunks: ['#EXTM3U\n#EXTINF:-1 tvg-chno="7" group-title="G",Seven\nhttps://e.test/7.ts\n'] }); };
    const mk = (persist) => Api.create({ type: 'm3u', url: 'https://e.test/list.m3u' }, { persistCache: persist });
    const sess = mk(false); await sess.authenticate(null); assert.equal(downloads, 1); assert.equal(store.size, 0);
    const a = mk(true); await a.authenticate(null); assert.equal(downloads, 2); assert.equal(store.size, 1); await flush();
    const b = mk(true); await b.authenticate(null); assert.equal(downloads, 2); assert.equal(b.stats.fromCache, true); assert.equal(b.lookupNumber('7').item.name, 'Seven');
    await b.authenticate(null, { fresh: true }); assert.equal(downloads, 3); assert.equal(b.stats.fromCache, false);
    xhrHandler = null; ctx.VIPTVCache = undefined;
  });

  await check('XMLTV: only the playlist channels are kept (by id or display-name); a failed download is not retried for 15 minutes', async () => {
    const now = Date.now(), fmt = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
    let xml = '<tv><channel id="a.id"><display-name>Alpha</display-name></channel><channel id="z.id"><display-name>Zeta</display-name></channel><channel id="b.id"><display-name>Beta HD</display-name></channel>';
    ['a.id', 'z.id', 'b.id'].forEach((c) => { xml += '<programme start="' + fmt(now) + '" stop="' + fmt(now + 3600000) + '" channel="' + c + '"><title>T</title><desc>' + 'd'.repeat(900) + '</desc></programme>'; });
    const r = G.parse(xml + '</tv>', { wanted: { ids: new Set(['a.id']), names: new Set(['beta hd']) } });
    eq(Object.keys(r.programmes).sort(), ['a.id', 'b.id']); assert.equal(r.programmes['a.id'][0].description.length, 300);
    let calls = 0;
    const svc = new G.Service({ type: 'm3u', xmltvURL: () => 'https://e.test/epg.xml', epgWanted: () => null, streamXMLTV: () => { calls++; return Promise.reject(new Error('HTTP 404')); } });
    await svc.loadXMLTV(); await svc.loadXMLTV(); await svc.now({ stream_id: 1, epg_channel_id: 'x' }); await svc.now({ stream_id: 2, epg_channel_id: 'y' });
    assert.equal(calls, 1); assert.equal(svc.xmlState, 'error');
    svc.xmlFailedAt = Date.now() - 16 * 60000; await svc.loadXMLTV(); assert.equal(calls, 2);
  });

  await check('History: live channels are capped at 20 and never push movies out', () => {
    St.addRecent({ stream_id: 900, name: 'Film' }, 'movies');
    for (let i = 0; i < 25; i++) St.addRecent({ stream_id: 1000 + i, name: 'Ch ' + i }, 'live');
    const rec = St.getState().recent;
    assert.equal(rec.filter((r) => r.kind === 'live').length, 20); assert.ok(rec.some((r) => r.kind === 'movies' && r.id === '900'));
    assert.equal(rec[0].id, '1024'); assert.ok(!rec.some((r) => r.id === '1004'));
  });

  /* ---------- Translations ---------- */
  await check('Translations: same keys in Italian and English, every key used by the interface exists', () => {
    const k = I18n.keys(); eq([...k.it].sort(), [...k.en].sort());
    const files = ['app.js', 'player-ui.js', 'ui.js', ...fs.readdirSync(path.join(root, 'views')).map((f) => 'views/' + f)];
    const ns = /^(common|nav|hint|unit|err|cat|item|fav|order|exit|start|demo|home|live|catalog|detail|series|favorites|history|guide|player|health|connect|unlock|pin|parental|family|playlists|settings|weather|backup|theme|welcome|accent|move|replay|aspect|sleep)\./;
    const missing = new Set();
    files.forEach((f) => { const src = fs.readFileSync(path.join(root, f), 'utf8'); for (const m of src.matchAll(/'([a-z]+\.[a-zA-Z0-9.]+)'/g)) if (ns.test(m[1]) && !m[1].endsWith('.') && !I18n.has(m[1])) missing.add(f + ': ' + m[1]); });
    ['connecting', 'buffering', 'reconnecting', 'offline', 'cycle', 'unavailable', 'pressPlay', 'ended'].forEach((m) => { if (!I18n.has('player.msg.' + m)) missing.add('player.msg.' + m); });
    ['idle', 'connecting', 'playing', 'buffering', 'paused', 'retry-wait', 'offline', 'failed', 'stopped', 'suspended', 'ended', 'awaiting-play'].forEach((s) => { if (!I18n.has('health.st.' + s)) missing.add('health.st.' + s); });
    ['home', 'live', 'movies', 'series', 'favorites', 'history', 'guide', 'playlists', 'settings'].forEach((n) => { if (!I18n.has('nav.' + n)) missing.add('nav.' + n); });
    ['contain', 'cover', 'fill'].forEach((a) => { if (!I18n.has('aspect.' + a)) missing.add('aspect.' + a); });
    ctx.VIPTVBoot.THEMES.forEach((th) => { if (!I18n.has('theme.' + th) || !I18n.has('theme.' + th + 'Detail')) missing.add('theme.' + th); });
    eq([...missing], []);
    I18n.setLang('it'); assert.equal(I18n.plural('unit.channels', 1), '1 canale'); assert.equal(I18n.plural('unit.channels', 12345), '12.345 canali');
    I18n.setLang('en'); assert.equal(I18n.plural('unit.results', 1), '1 result'); assert.equal(I18n.t('player.resumeFrom', { time: '1:00' }), 'Resume from 1:00');
  });

  await check('Translations: ES, DE, FR, NL, AR, SQ cover every English key with the same placeholders and plural forms', () => {
    eq(LANG_FILES, ['ar', 'de', 'es', 'fr', 'nl', 'sq']);
    eq(I18n.languages().map((l) => l.code), ['en', 'it', 'es', 'de', 'fr', 'nl', 'ar', 'sq']);
    const en = I18n.dictionary('en'), vars = (x) => JSON.stringify((String(x).match(/\{\w+\}/g) || []).sort());
    const forms = { ar: ['zero', 'one', 'two', 'few', 'many', 'other'] }, problems = [];
    for (const code of LANG_FILES) {
      const d = I18n.dictionary(code);
      Object.keys(d).forEach((k) => { if (!(k in en)) problems.push(code + ' extra ' + k); });
      Object.keys(en).forEach((k) => {
        const e = en[k], v = d[k];
        if (v == null) return problems.push(code + ' missing ' + k);
        if (typeof e === 'object') {
          if (typeof v !== 'object') return problems.push(code + ' not plural ' + k);
          (forms[code] || ['one', 'other']).forEach((f) => { if (!v[f]) problems.push(code + ' form ' + f + ' ' + k); });
          Object.keys(v).forEach((f) => { if (vars(v[f]) !== vars(e.other)) problems.push(code + ' vars ' + k + '.' + f); });
        } else if (typeof v !== 'string' || !v.trim() || vars(v) !== vars(e)) problems.push(code + ' text ' + k);
      });
    }
    eq(problems, []);
    I18n.setLang('ar');
    eq([0, 1, 2, 5, 11, 100, 103].map((n) => I18n.plural('unit.channels', n)), ['0 قناة', '1 قناة', '2 قناتان', '5 قنوات', '11 قناة', '100 قناة', '103 قنوات']);
    I18n.setLang('fr'); assert.equal(I18n.plural('unit.channels', 0), '0 chaîne'); assert.equal(I18n.plural('unit.channels', 2), '2 chaînes');
    I18n.setLang('de'); assert.equal(I18n.plural('unit.channels', 2), '2 Kanäle'); assert.equal(I18n.t('nav.settings'), 'Einstellungen');
    I18n.setLang('sq'); assert.equal(I18n.plural('unit.playlists', 3), '3 lista');
    I18n.setLang('xx'); assert.equal(I18n.lang, 'en');
  });

  /* ---------- Synchronisation between devices (js/sync.js) ---------- */
  load('sync'); const Y = ctx.VIPTVSync, SS = ctx.VIPTVStore; // the Store instance sync.js uses
  await check('Sync merge: newest change wins, removals and Clear history are kept, order-independent, idempotent', () => {
    const a = { recent: [{ kind: 'movies', id: '1', at: 100, name: 'A' }], resume: { 'movies:1': [300, 100] }, watched: { 'episode:5': 50 }, removed: {}, clearedAt: 0 };
    const b = { recent: [{ kind: 'movies', id: '1', at: 200, name: 'A2' }, { kind: 'episode', id: '7', at: 150, name: 'E7' }, { kind: 'live', id: '3', at: 999 }],
      resume: { 'movies:1': [600, 200], 'episode:7': [50, 150], 'live:3': [1, 1] }, watched: { 'episode:6': 60 }, removed: { 'movies:9': 300 }, clearedAt: 0 };
    const m = Y.merge(a, b);
    eq(m.recent.map((e) => e.kind + ':' + e.id + ':' + e.name), ['movies:1:A2', 'episode:7:E7'], 'channels are not synchronised');
    eq(m.resume, { 'episode:7': [50, 150], 'movies:1': [600, 200] }); eq(m.watched, { 'episode:5': 50, 'episode:6': 60 });
    eq(JSON.stringify(Y.merge(b, a)), JSON.stringify(m)); eq(JSON.stringify(Y.merge(m, m)), JSON.stringify(m));
    const removed = Y.merge(m, { removed: { 'episode:7': 160 } });
    eq(removed.recent.map((e) => e.id), ['1'], 'removed with BLUE on the other device'); assert.ok(!removed.resume['episode:7']);
    const again = Y.merge(removed, { recent: [{ kind: 'episode', id: '7', at: 170 }], resume: { 'episode:7': [80, 170] } });
    eq(again.recent.map((e) => e.id), ['1', '7'], 'watched again after the removal: back (newest first)');
    const cleared = Y.merge(again, { clearedAt: 175 });
    eq([cleared.recent.length, Object.keys(cleared.resume).length, Object.keys(cleared.watched).length, cleared.clearedAt], [1, 1, 0, 175], 'Clear history wins over older entries');
    eq(Y.normal({ recent: [{ kind: 'live', id: 1 }, 'x', { kind: 'movies', id: 'a b'.repeat(40) }], resume: { 'bad key': [1, 2] }, watched: { 'movies:2': 'x' } }).recent.length, 0);
  });

  await check('Sync store: snapshot with the time of every change, merged history applied (channels kept)', () => {
    SS.reset();
    SS.addRecent({ stream_id: 3, name: 'Canale' }, 'live');
    SS.addRecent({ stream_id: 11, name: 'Film', stream_icon: 'http://i.test/f.jpg' }, 'movies');
    SS.saveResume('movies:11', 600, true); SS.markWatched('episode:40');
    const snap = SS.syncSnapshot();
    eq(snap.recent.map((e) => e.kind + ':' + e.id), ['movies:11']); assert.equal(snap.resume['movies:11'][0], 600); assert.ok(snap.resume['movies:11'][1] > 0 && snap.watched['episode:40'] > 0);
    const merged = Y.merge(snap, { recent: [{ kind: 'episode', id: '41', at: Date.now() + 5000, name: 'Ep 41', series_name: 'Serie' }], resume: { 'episode:41': [900, Date.now() + 5000] }, watched: { 'movies:12': Date.now() } });
    assert.equal(SS.syncApply(merged), true);
    eq(SS.getState().recent.map((e) => e.kind + ':' + e.id), ['episode:41', 'movies:11', 'live:3']);
    assert.equal(SS.getResume('episode:41'), 900); assert.ok(SS.isWatched('movies:12') && SS.isWatched('episode:40'));
    assert.equal(SS.syncApply(merged), false, 'nothing new: nothing written');
    assert.equal(SS.syncApply(merged, 'other:scope'), false, 'the profile changed meanwhile: not applied');
    SS.removeRecent('movies', '11'); assert.ok(SS.syncSnapshot().removed['movies:11'] > 0);
    SS.clearHistory(); assert.ok(SS.syncSnapshot().clearedAt > 0);
    SS.reset();
  });

  await check('Sync with Supabase: project from Settings (or config.js) checked before saving, account and device token, server clock, part-by-part merge on the server, incremental pull, second device with the same account, offline queue', async () => {
    /* Fake Supabase with the same rules as supabase/viptv_sync.sql. */
    const SKEW = 100000, users = { 'a@b.it': { id: 'u1', pw: 'segreta1' } }, devices = new Map(), items = new Map(); let seq = 0, offline = false;
    const serverNow = () => Date.now() + SKEW, sha = (x) => nodeCrypto.createHash('sha256').update(x).digest('hex');
    const userOf = (tok) => { const d = devices.get(sha(tok || '')); if (!d) throw Object.assign(new Error('invalid device'), { http: 400 }); return d.user; };
    const mergeRow = (o, n, now) => {
      o = o || {}; n = n || {}; const r = {};
      if (n.e && Math.min(n.e.at || 0, now) > ((o.e && o.e.at) ?? -1)) r.e = { ...n.e, at: Math.min(n.e.at, now) }; else if (o.e) r.e = o.e;
      if (Array.isArray(n.p) && Math.min(n.p[1] || 0, now) > ((o.p && o.p[1]) ?? -1)) r.p = [n.p[0], Math.min(n.p[1], now)]; else if (o.p) r.p = o.p;
      for (const k of ['w', 'r', 'c']) r[k] = Math.max(o[k] || 0, Math.min(n[k] || 0, now));
      return r;
    };
    const newDevice = (user, name) => { const tok = nodeCrypto.randomBytes(32).toString('hex'); devices.set(sha(tok), { user, name }); return tok; };
    const pullBodies = [];
    xhrHandler = (x) => {
      if (offline) { x.status = 0; return x.onerror && x.onerror(); }
      const u = new URL(x.url), b = JSON.parse(x.body || '{}'), now = serverNow(), send = (o, st) => x.respond(st || 200, JSON.stringify(o));
      assert.equal(x.headers.apikey, 'sb_publishable_test');
      try {
        if (u.pathname === '/auth/v1/token') {
          const usr = users[b.email]; if (!usr || usr.pw !== b.password) return send({ code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
          return send({ access_token: 'jwt-' + usr.id, user: { email: b.email } });
        }
        const fn = u.pathname.replace('/rest/v1/rpc/', '');
        if (fn === 'viptv_device_register') { assert.match(x.headers.Authorization, /^Bearer jwt-/); return send({ token: newDevice(x.headers.Authorization.slice(11), b.p_name), now }); }
        if (fn === 'viptv_push') {
          const uid = userOf(b.p_token); let accepted = 0;
          for (const it of b.p_items) {
            const k = uid + '|' + b.p_scope + '|' + it.item, old = items.get(k), merged = mergeRow(old && old.data, it.data, now);
            if (old && JSON.stringify(merged) === JSON.stringify(old.data)) continue;
            items.set(k, { uid, scope: b.p_scope, item: it.item, data: merged, seq: ++seq }); accepted++;
          }
          return send({ now, accepted });
        }
        if (fn === 'viptv_pull') {
          pullBodies.push(b); const uid = userOf(b.p_token);
          const rows = [...items.values()].filter((r) => r.uid === uid && r.scope === b.p_scope && r.seq > b.p_since).sort((p, q) => p.seq - q.seq);
          return send({ now, items: rows.map((r) => ({ item: r.item, data: r.data, seq: r.seq })), more: false });
        }
        if (fn === 'viptv_device_revoke') { devices.delete(sha(b.p_token)); return send(true); }
        return send({ code: 'PGRST202' }, 404);
      } catch (e) { return send({ code: 'P0001', message: e.message }, e.http || 400); }
    };
    const App = ctx.VIPTVApp, wasDemo = App.demo;
    const cfg = { type: 'xtream', url: 'https://iptv.test/', username: 'mario', password: 'segreta' };
    /* Without the project in config.js the synchronisation is hidden and does nothing. */
    ctx.VIPTVConfig = { supabaseUrl: '', supabaseKey: '' };
    assert.equal(Y.configured(), false); await assert.rejects(Y.signIn('a@b.it', 'segreta1'), /config/); await Y.now(); eq(Y.status().status, 'off');
    ctx.VIPTVConfig = { supabaseUrl: 'http://abcd.supabase.co', supabaseKey: 'sb_publishable_test' }; assert.equal(Y.configured(), false, 'https only');
    ctx.VIPTVConfig = { supabaseUrl: 'https://abcd.supabase.co/rest/v1/', supabaseKey: 'sb_publishable_test' }; assert.equal(Y.configured(), true);
    const setup = () => { SS.reset(); App.demo = false; App.syncConfig = cfg; };
    setup();
    eq(Y.status().status, 'off'); await Y.now(); eq(Y.status().status, 'signedOut');
    SS.saveSettings({ sync: { enabled: true, url: 'https://old.test', key: 'k', linkPage: 'https://x' } }); eq(SS.getSettings().sync, { url: 'https://old.test', key: 'k' }, 'fields of older versions dropped');
    /* Project typed in Settings: short address accepted, takes the place of config.js. */
    eq(['abcd', 'ABCD.supabase.co', 'https://abcd.supabase.co/rest/v1/', ' abcd '].map(Y.projectURL), ['https://abcd.supabase.co', 'https://ABCD.supabase.co', 'https://abcd.supabase.co', 'https://abcd.supabase.co']);
    assert.equal(Y.validURL(Y.projectURL('http://abcd.supabase.co')), false);
    SS.saveSettings({ sync: { url: 'https://abcd.supabase.co', key: 'sb_publishable_test' } }); ctx.VIPTVConfig = undefined;
    assert.equal(Y.configured(), true); assert.equal(Y.project(), 'abcd.supabase.co');
    assert.equal(await Y.test('abcd', 'sb_publishable_test'), true, 'functions reached: an unknown token is refused');
    await assert.rejects(Y.test('abcd.supabase.co/x?', 'k'), /url/);
    const realHandler = xhrHandler; xhrHandler = (x) => x.respond(404, JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }));
    await assert.rejects(Y.test('abcd', 'sb_publishable_test'), /HTTP 404/, 'SQL script not run'); xhrHandler = realHandler;
    SS.saveSettings({ sync: { url: '', key: '' } }); ctx.VIPTVConfig = { supabaseUrl: 'https://abcd.supabase.co', supabaseKey: 'sb_publishable_test' };
    /* Device A: wrong password, then sign in. */
    await assert.rejects(Y.signIn('a@b.it', 'sbagliata'), /invalid_credentials|Invalid login/);
    assert.equal(await Y.signIn('a@b.it', 'segreta1'), 'a@b.it'); await flush();
    assert.equal(Y.account().email, 'a@b.it');
    assert.ok(Math.abs(SS.now() - serverNow()) < 2000, 'times are on the server clock');
    const scope = Y.scopeId(); assert.match(scope, /^[0-9a-f]{64}$/);
    App.syncConfig = Object.assign({}, cfg, { url: 'https://IPTV.test', password: 'altra' }); assert.equal(Y.scopeId(), scope, 'same playlist: same profile (the password is not part of it)'); App.syncConfig = cfg;
    SS.addRecent({ stream_id: 77, name: 'Film' }, 'movies'); SS.saveResume('movies:77', 1234, true); SS.markWatched('movies:5');
    await Y.now(); eq(Y.status().status, 'ok');
    const row = items.get('u1|' + scope + '|movies:77'); assert.equal(row.data.p[0], 1234); assert.equal(row.data.e.name, 'Film');
    /* A device that was offline sends an older position late: the server keeps the newer one. */
    const tokA = JSON.parse(ctx.localStorage.getItem('viptv.syncDevice')).token;
    const lateAt = row.data.p[1] - 60000;
    xhrHandler({ url: 'https://abcd.supabase.co/rest/v1/rpc/viptv_push', headers: { apikey: 'sb_publishable_test' }, body: JSON.stringify({ p_token: tokA, p_scope: scope, p_items: [{ item: 'movies:77', data: { p: [10, lateAt] } }] }), respond() {} });
    assert.equal(items.get('u1|' + scope + '|movies:77').data.p[0], 1234);
    /* A time in the future is clamped to the server clock. */
    xhrHandler({ url: 'https://abcd.supabase.co/rest/v1/rpc/viptv_push', headers: { apikey: 'sb_publishable_test' }, body: JSON.stringify({ p_token: tokA, p_scope: scope, p_items: [{ item: 'movies:5', data: { w: 9e15 } }] }), respond() {} });
    assert.ok(items.get('u1|' + scope + '|movies:5').data.w <= serverNow());
    /* Incremental: the next pull asks only for what came after the last seq. */
    await Y.now(); await Y.now(); assert.ok(pullBodies[pullBodies.length - 1].p_since >= 2, 'after the first download only new changes are asked for');
    /* Device B: another TV signed in with the same account finds the history. */
    setup();
    assert.equal(Y.account(), null);
    assert.equal(await Y.signIn('a@b.it', 'segreta1'), 'a@b.it'); await Y.now(); await flush();
    eq(Y.status().status, 'ok');
    eq(SS.getState().recent.map((e) => e.kind + ':' + e.id), ['movies:77']); assert.equal(SS.getResume('movies:77'), 1234); assert.ok(SS.isWatched('movies:5'));
    assert.equal(Y.account().email, 'a@b.it');
    /* Offline: the change stays here and is sent when the network is back. */
    offline = true;
    SS.addRecent({ series_id: 9, stream_id: 501, name: 'Episodio 1' }, 'episode'); SS.saveResume('episode:501', 300, true);
    await Y.now(); eq(Y.status().status, 'error'); assert.equal(SS.getResume('episode:501'), 300, 'the local history keeps working');
    offline = false;
    await Y.now(); eq(Y.status().status, 'ok');
    assert.equal(items.get('u1|' + scope + '|episode:501').data.p[0], 300);
    /* Sign out: the token stops working on the server. */
    await Y.signOut(); assert.equal(Y.account(), null); assert.equal(devices.size, 1, 'only the token of this device is revoked');
    await Y.now(); eq(Y.status().status, 'signedOut');
    xhrHandler = null; App.syncConfig = null; App.demo = wasDemo; ctx.VIPTVConfig = undefined; SS.reset();
  });

  console.log('TOTAL ' + count + ' tests passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });
