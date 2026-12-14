/* Network layer compatible with webOS 4.0 (Chromium 53, no AbortController).
   - request(): XMLHttpRequest with timeout, byte limit, cancellation and a queue.
   - stream(): incremental download (fetch + ReadableStream reader when available,
     XHR progress events otherwise) so large M3U/XMLTV files are parsed chunk by chunk.
   Redirects are followed (many Xtream servers redirect to load balancers); the final
   URL is then checked against the caller's policy. Note: neither XHR nor fetch lets a web app
   stop a redirect before it is followed, so the check refuses to *use* a response that arrived
   through a disallowed redirect, but cannot stop the redirected request itself from being sent. */
(function (window) {
  'use strict';
  var Core = window.VIPTVCore;
  var DEFAULT_MAX = 16 * 1024 * 1024;

  function Pool(max) { this.max = max || 6; this.active = []; this.queue = []; }
  Pool.prototype.run = function (entry) {
    if (this.active.length < this.max) { this.active.push(entry); entry.start(); }
    else this.queue.push(entry);
  };
  Pool.prototype.done = function (entry) {
    var i = this.active.indexOf(entry);
    if (i >= 0) this.active.splice(i, 1);
    i = this.queue.indexOf(entry);
    if (i >= 0) this.queue.splice(i, 1);
    while (this.active.length < this.max && this.queue.length) {
      var next = this.queue.shift();
      this.active.push(next);
      next.start();
    }
  };
  Pool.prototype.cancel = function (tag) {
    this.queue.concat(this.active).forEach(function (e) { if (tag === undefined || e.tag === tag) e.abort(); });
  };
  Pool.prototype.size = function () { return this.active.length + this.queue.length; };

  function makeEntry(pool, tag, starter, reject) {
    var entry = { tag: tag, finished: false };
    entry.finish = function () { if (entry.finished) return false; entry.finished = true; if (pool) pool.done(entry); return true; };
    entry.start = function () { starter(entry); };
    entry.abort = function () {
      if (entry.cancelImpl) { try { entry.cancelImpl(); } catch (_) {} }
      if (entry.finish()) reject(new Error('Request cancelled'));
    };
    return entry;
  }

  /* Returns '' when allowed, otherwise the error message: a malformed address and an address
     refused by the HTTPS rule are reported differently. */
  function checkURL(url, policy) {
    if (!Core.safeURL(url)) return 'Invalid URL';
    return !policy || policy(url) ? '' : 'HTTPS required';
  }

  function parseBody(text, raw) {
    if (raw) return text;
    var c = /^\s*([\[{])/.exec(text || '');
    if (c) { try { return JSON.parse(text); } catch (_) {} }
    return text;
  }

  /* opts: pool, tag, timeout, max, method, body, contentType, raw, allow204, policy */
  function request(url, opts) {
    opts = opts || {};
    var max = opts.max || DEFAULT_MAX, pool = opts.pool || null;
    var refused = checkURL(url, opts.policy);
    if (refused) return Promise.reject(new Error(refused));
    if (!window.XMLHttpRequest) return Promise.reject(new Error('Network unavailable'));
    return new Promise(function (resolve, reject) {
      var entry = makeEntry(pool, opts.tag, function (self) {
        var xhr = new window.XMLHttpRequest();
        self.cancelImpl = function () { xhr.abort(); };
        function fail(message) { if (self.finish()) { try { xhr.abort(); } catch (_) {} reject(new Error(message)); } }
        try {
          xhr.open(opts.method || 'GET', url, true);
          xhr.timeout = opts.timeout || 18000;
          xhr.withCredentials = false;
          if (opts.contentType) xhr.setRequestHeader('Content-Type', opts.contentType);
          if (opts.headers) Object.keys(opts.headers).forEach(function (h) { xhr.setRequestHeader(h, opts.headers[h]); });
        } catch (e) { fail('Network error'); return; }
        xhr.onreadystatechange = function () {
          if (xhr.readyState === 2) {
            var length = Number(xhr.getResponseHeader('Content-Length'));
            if (length > max) fail('Response too large');
          }
        };
        xhr.onprogress = function (e) { if (e.loaded > max) fail('Response too large'); };
        xhr.ontimeout = function () { fail('Timeout'); };
        xhr.onerror = function () { fail('Network error'); };
        xhr.onabort = function () { fail('Request cancelled'); };
        xhr.onload = function () {
          if (self.finished) return;
          var finalURL = xhr.responseURL || url;
          if (opts.allow204 && xhr.status === 204) { if (self.finish()) resolve(null); return; }
          if (xhr.status < 200 || xhr.status >= 300) {
            /* The body of an error answer is kept (e.g. the reason given by Supabase). */
            if (self.finish()) { var err = new Error('HTTP ' + (xhr.status || 0)); err.body = String(xhr.responseText || '').slice(0, 2000); reject(err); }
            return;
          }
          if (checkURL(finalURL, opts.policy)) { fail('HTTPS redirect required'); return; }
          var text = xhr.responseText || '';
          if (text.length > max) { fail('Response too large'); return; }
          if (self.finish()) resolve(opts.raw ? { text: text, url: finalURL } : parseBody(text, false));
        };
        try { xhr.send(opts.body == null ? null : opts.body); } catch (e) { fail('Network error'); }
      }, reject);
      if (pool) pool.run(entry); else entry.start();
    });
  }

  /* Incremental download. onText(chunk) receives decoded text pieces in order.
     opts: pool, tag, max (bytes), timeout (idle ms), policy. Resolves with {bytes, url}. */
  function stream(url, onText, opts) {
    opts = opts || {};
    var max = opts.max || DEFAULT_MAX, pool = opts.pool || null, idle = opts.timeout || 25000;
    var refused = checkURL(url, opts.policy);
    if (refused) return Promise.reject(new Error(refused));
    /* fetch + body reader keeps only one chunk in memory at a time; the XHR fallback keeps the whole
       text in responseText, so it is used only when fetch is missing. */
    var useFetch = !!(window.fetch && window.TextDecoder && !opts.forceXHR);
    return new Promise(function (resolve, reject) {
      var entry = makeEntry(pool, opts.tag, function (self) {
        var timer = 0, bytes = 0;
        function fail(message) { clearTimeout(timer); if (self.finish()) { try { if (self.cancelImpl) self.cancelImpl(); } catch (_) {} reject(new Error(message)); } }
        function touch() { clearTimeout(timer); timer = setTimeout(function () { fail('Timeout'); }, idle); }
        function deliver(text) {
          try { onText(text); } catch (e) { fail(e && /too large|limit/i.test(e.message) ? 'Response too large' : (e && e.message) || 'Parse error'); return false; }
          return true;
        }
        touch();
        if (useFetch) {
          var reader = null, controller = window.AbortController ? new window.AbortController() : null;
          self.cancelImpl = function () { if (controller) controller.abort(); if (reader) reader.cancel().catch(function () {}); };
          var init = { method: 'GET', credentials: 'omit' };
          if (controller) init.signal = controller.signal;
          window.fetch(url, init).then(function (r) {
            if (self.finished) { if (r.body && r.body.cancel) r.body.cancel().catch(function () {}); return; }
            if (!r.ok) { fail('HTTP ' + r.status); return; }
            var finalURL = r.url || url;
            if (checkURL(finalURL, opts.policy)) { fail('HTTPS redirect required'); return; }
            if (Number(r.headers.get('Content-Length')) > max) { fail('Response too large'); return; }
            if (!r.body || !r.body.getReader) {
              return r.text().then(function (text) {
                if (self.finished) return;
                if (text.length > max) { fail('Response too large'); return; }
                if (deliver(text)) { clearTimeout(timer); if (self.finish()) resolve({ bytes: text.length, url: finalURL }); }
              });
            }
            reader = r.body.getReader();
            var decoder = new window.TextDecoder();
            function pump() {
              return reader.read().then(function (x) {
                if (self.finished) return;
                if (x.done) {
                  var tail = decoder.decode();
                  if (tail && !deliver(tail)) return;
                  clearTimeout(timer);
                  if (self.finish()) resolve({ bytes: bytes, url: finalURL });
                  return;
                }
                touch();
                bytes += x.value.byteLength;
                if (bytes > max) { fail('Response too large'); return; }
                if (!deliver(decoder.decode(x.value, { stream: true }))) return;
                return pump();
              });
            }
            return pump();
          }).catch(function () { fail('Network error'); });
        } else {
          var xhr = new window.XMLHttpRequest(), offset = 0;
          self.cancelImpl = function () { xhr.abort(); };
          var flush = function () {
            var text = xhr.responseText || '';
            if (text.length > offset) { var part = text.slice(offset); offset = text.length; return deliver(part); }
            return true;
          };
          try { xhr.open('GET', url, true); xhr.withCredentials = false; } catch (e) { fail('Network error'); return; }
          xhr.onprogress = function (e) {
            touch();
            if (e.loaded > max) { fail('Response too large'); return; }
            /* An error page (404, 500…) is never handed to the parser. */
            if (xhr.status && (xhr.status < 200 || xhr.status >= 300)) { fail('HTTP ' + xhr.status); return; }
            if (xhr.responseURL && checkURL(xhr.responseURL, opts.policy)) { fail('HTTPS redirect required'); return; }
            flush();
          };
          xhr.onerror = function () { fail('Network error'); };
          xhr.onabort = function () { fail('Request cancelled'); };
          xhr.onload = function () {
            if (self.finished) return;
            if (xhr.status < 200 || xhr.status >= 300) { fail('HTTP ' + xhr.status); return; }
            if (checkURL(xhr.responseURL || url, opts.policy)) { fail('HTTPS redirect required'); return; }
            if (!flush()) return;
            clearTimeout(timer);
            if (self.finish()) resolve({ bytes: offset, url: xhr.responseURL || url });
          };
          try { xhr.send(null); } catch (e) { fail('Network error'); }
        }
      }, reject);
      if (pool) pool.run(entry); else entry.start();
    });
  }

  window.VIPTVNet = { Pool: Pool, request: request, stream: stream };
}(window));
