/* Boot: on-screen diagnostics, splash and resolution scaling.
   The interface is laid out at 1920×1080 (appinfo.json "resolution"). On other window
   sizes (emulator, browser) the stage is scaled uniformly and centred. */
(function (window, document) {
  'use strict';
  /* Single source for the version (appinfo.json is checked against it by tests/compat-check.js)
     and for the theme/accent lists used by the store, the backup validation and the settings. */
  var errors = [], Boot = {
    NAME: 'VIPTV WebOS', VERSION: '1.0.0', VERSION_NAME: '1.0', APP_ID: 'com.viptv.app', scale: 1, errors: errors,
    THEMES: ['graphite', 'slate', 'sage', 'mocha', 'plum', 'black', 'pearl', 'light', 'sand'], DEFAULT_THEME: 'graphite',
    ACCENTS: ['teal', 'violet', 'green', 'coral', 'red', 'pink', 'orange', 'mono'], DEFAULT_ACCENT: 'teal'
  };
  window.VIPTVBoot = Boot;

  /* Colour theme: applied before the first paint, read straight from the saved state. */
  Boot.applyTheme = function (name, accent) {
    if (Boot.THEMES.indexOf(name) < 0) name = Boot.DEFAULT_THEME;
    if (Boot.ACCENTS.indexOf(accent) < 0) accent = Boot.DEFAULT_ACCENT;
    var el = document.documentElement;
    el.className = (el.className || '').replace(/\b(theme|accent)-[a-z]+\b/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') + ' theme-' + name + ' accent-' + accent;
    Boot.theme = name; Boot.accent = accent;
  };
  (function () {
    var theme = Boot.DEFAULT_THEME, accent = Boot.DEFAULT_ACCENT;
    try {
      var s = JSON.parse(window.localStorage.getItem('viptv.state') || 'null');
      if (s && s.settings && s.settings.theme) theme = s.settings.theme;
      if (s && s.settings && typeof s.settings.accent === 'string') accent = s.settings.accent;
    } catch (e) {}
    Boot.applyTheme(theme, accent);
  }());

  function clean(s) {
    return String(s == null ? '' : s).replace(/https?:\/\/[^\s'")]+/gi, function (u) { var m = /\/([^\/?#]+\.js)(?:[?#].*)?$/.exec(u); return m ? m[1] : '[URL]'; })
      .replace(/(username|password|token|key)=[^\s&]+/gi, '$1=…').slice(0, 300);
  }
  function record(message, file, line) {
    var where = file ? ' (' + clean(file).split('/').pop() + (line ? ':' + line : '') + ')' : '';
    errors.push(clean(message || 'JavaScript error') + where);
    if (errors.length > 8) errors.shift();
  }
  window.addEventListener('error', function (e) {
    if (e && e.target && e.target !== window && e.target.tagName) {
      if (e.target.tagName === 'SCRIPT' || e.target.tagName === 'LINK') record('Resource not loaded: ' + e.target.tagName.toLowerCase(), e.target.src || e.target.href);
      return;
    }
    record(e && e.message, e && e.filename, e && e.lineno);
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    if (r && /cancel/i.test(String(r.message || r))) return;
    record('Unhandled promise: ' + (r && r.message ? r.message : r));
  });
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  Boot.showDiagnostic = function (title) {
    var app = document.getElementById('app');
    if (!app) return;
    var it = String(navigator.language || '').toLowerCase().indexOf('it') === 0;
    var lines = errors.length ? errors.slice(-6) : [it ? 'L’interfaccia non è stata disegnata.' : 'The interface was not rendered.'];
    app.innerHTML = '<main class="boot-error"><div class="boot-card">' + (window.VIPTVLogo ? window.VIPTVLogo.word('', 280) : '') + '<p class="boot-kicker">VIPTV · ' + (it ? 'DIAGNOSTICA' : 'DIAGNOSTICS') + '</p>' +
      '<h1>' + esc(title || (it ? 'Avvio non completato' : 'Startup not completed')) + '</h1><p>' + (it ? 'Fotografa questa schermata per segnalare il problema.' : 'Take a photo of this screen to report the problem.') + '</p>' +
      '<ul>' + lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul><p class="boot-foot">' + Boot.APP_ID + ' · ' + Boot.VERSION + ' · ' + esc(navigator.userAgent.slice(0, 160)) + '</p></div></main>';
  };

  function fit() {
    var stage = document.getElementById('stage');
    if (!stage) return;
    var w = window.innerWidth || 1920, h = window.innerHeight || 1080, s = Math.min(w / 1920, h / 1080);
    if (Math.abs(s - 1) < 0.005) { s = 1; stage.style.transform = ''; stage.style.left = '0px'; stage.style.top = '0px'; }
    else {
      stage.style.transformOrigin = '0 0';
      stage.style.transform = 'scale(' + s + ')';
      stage.style.left = Math.round((w - 1920 * s) / 2) + 'px';
      stage.style.top = Math.round((h - 1080 * s) / 2) + 'px';
    }
    Boot.scale = 1 / s;
  }
  window.addEventListener('resize', fit);
  document.addEventListener('DOMContentLoaded', function () {
    fit();
    setTimeout(function () {
      var splash = document.getElementById('splash');
      if (splash) { splash.className += ' is-hidden'; setTimeout(function () { if (splash.parentNode) splash.parentNode.removeChild(splash); }, 400); }
    }, 600);
    setTimeout(function () {
      var app = document.getElementById('app');
      if (app && !app.querySelector('.shell, .home, .view')) Boot.showDiagnostic();
    }, 3500);
  });
}(window, document));
