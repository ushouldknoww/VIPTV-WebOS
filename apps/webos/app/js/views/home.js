/* Home dashboard. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Net = window.VIPTVNet, Nav = window.VIPTVNav, t = I18n.t, esc = Core.escapeHTML;
  var clockTimer = 0, weatherCache = null, weatherPool = new Net.Pool(1), lastFocus = 'live';

  /* ---------- Weather (optional, Open-Meteo, no API key) ---------- */
  var ICONS = {
    sun: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="9" fill="#ffd34d"/><g stroke="#ffd34d" stroke-width="3" stroke-linecap="round"><path d="M24 5v6M24 37v6M5 24h6M37 24h6M10.6 10.6l4.2 4.2M33.2 33.2l4.2 4.2M10.6 37.4l4.2-4.2M33.2 14.8l4.2-4.2"/></g></svg>',
    cloud: '<svg viewBox="0 0 48 48"><path d="M14 36h21a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 0 18z" fill="#a9b2bc"/></svg>',
    partly: '<svg viewBox="0 0 48 48"><circle cx="17" cy="17" r="7" fill="#ffd34d"/><path d="M16 38h19a7 7 0 0 0 0-14 10 10 0 0 0-19-1 7.5 7.5 0 0 0 0 15z" fill="#a9b2bc"/></svg>',
    rain: '<svg viewBox="0 0 48 48"><path d="M14 30h21a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 0 18z" fill="#a9b2bc"/><g stroke="#4f9be0" stroke-width="3" stroke-linecap="round"><path d="M17 35l-2 6M25 35l-2 6M33 35l-2 6"/></g></svg>',
    snow: '<svg viewBox="0 0 48 48"><path d="M14 30h21a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 0 18z" fill="#a9b2bc"/><g fill="#8c97a3"><circle cx="16" cy="38" r="2.5"/><circle cx="24" cy="41" r="2.5"/><circle cx="32" cy="38" r="2.5"/></g></svg>',
    storm: '<svg viewBox="0 0 48 48"><path d="M14 28h21a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 0 18z" fill="#aab6c9"/><path d="M25 28l-6 9h6l-3 8 9-11h-6l3-6z" fill="#ffd34d"/></svg>',
    fog: '<svg viewBox="0 0 48 48"><g stroke="#a9b2bc" stroke-width="3.5" stroke-linecap="round"><path d="M9 18h30M6 25h36M10 32h28"/></g></svg>'
  };
  function iconFor(code) {
    if (code === 0) return 'sun';
    if (code <= 2) return 'partly';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 71 && code <= 77 || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'rain';
  }
  function loadWeather() {
    var w = Store.getSettings().weather;
    if (!w || !w.enabled || w.lat == null || w.lon == null) return Promise.resolve(null);
    var key = w.lat + ',' + w.lon;
    if (weatherCache && weatherCache.key === key && Date.now() - weatherCache.at < 1800000) return Promise.resolve(weatherCache.data);
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(w.lat) + '&longitude=' + encodeURIComponent(w.lon) + '&current_weather=true&timezone=auto';
    return Net.request(url, { pool: weatherPool, tag: 'weather', timeout: 10000, max: 65536 }).then(function (d) {
      var c = d && d.current_weather;
      if (!c || !isFinite(c.temperature)) return null;
      var data = { temp: Math.round(c.temperature), icon: iconFor(Number(c.weathercode)), name: w.name };
      weatherCache = { key: key, at: Date.now(), data: data };
      return data;
    }, function () { return null; });
  }
  window.VIPTVWeather = { geocode: function (name) {
    var url = 'https://geocoding-api.open-meteo.com/v1/search?count=5&language=' + I18n.lang + '&name=' + encodeURIComponent(name);
    return Net.request(url, { pool: weatherPool, tag: 'geocode', timeout: 10000, max: 131072 }).then(function (d) {
      return (d && Array.isArray(d.results) ? d.results : []).filter(function (r) { return isFinite(r.latitude) && isFinite(r.longitude); }).map(function (r) {
        return { name: String(r.name || ''), detail: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude };
      });
    });
  }, reset: function () { weatherCache = null; } };

  function updateClock() {
    var d = new Date(), time = document.getElementById('homeTime'), date = document.getElementById('homeDate');
    if (time) time.textContent = Core.clock(d.getTime());
    if (date) {
      var text;
      try { text = d.toLocaleDateString(I18n.locale(), { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { text = d.toDateString(); }
      date.textContent = Core.capitalize(text);
    }
    clearTimeout(clockTimer);
    if (time) clockTimer = setTimeout(updateClock, 60000 - (Date.now() % 60000) + 50);
  }
  function tile(id, cls, title, sub) {
    return '<button class="tile ' + cls + ' focusable" data-home="' + id + '"><span class="tile-icon tile-icon-' + id + '"></span><span class="tile-title">' + esc(title) + '</span>' + (sub ? '<span class="tile-sub">' + esc(sub) + '</span>' : '') + '</button>';
  }

  var Home = {
    fullscreen: true,
    render: function (view) {
      var exp = App.expiry(), profile = Store.activeProfile(), w = Store.getSettings().weather;
      var connecting = App.demo && App.startupPending;
      var status = connecting ? t('home.connecting', { name: App.startupName || (profile ? profile.name : '') }) : App.demo ? t('home.demoNotice') : t('home.connectedTo', { name: profile ? profile.name : '' });
      view.innerHTML = '<div class="home">' +
        '<header class="home-head">' +
          '<div class="home-brand">' + window.VIPTVLogo.word('logo-home', 460) + '</div>' +
          '<div class="home-panel home-clock"><span id="homeDate"></span><strong id="homeTime"></strong></div>' +
          (w && w.enabled ? '<div class="home-panel home-weather" id="homeWeather"><span class="weather-icon"></span><span class="weather-text">' + esc(w.name || '') + '</span></div>' : '') +
          '<div class="home-expiry"><span>' + esc(exp.label) + '</span><strong>' + esc(exp.value) + '</strong></div>' +
          '<div class="home-tools" data-nav-group="home-tools">' +
            '<button class="round focusable" data-home="refresh" title="' + esc(t('home.refresh')) + '"><span class="ico ico-refresh"></span></button>' +
            '<button class="round focusable" data-home="settings" title="' + esc(t('nav.settings')) + '"><span class="ico ico-gear"></span></button>' +
          '</div>' +
        '</header>' +
        '<div class="home-grid">' +
          '<div class="home-col home-col-main">' + tile('live', 'tile-live', t('nav.live')) + '</div>' +
          '<div class="home-col home-col-side">' +
            '<div class="home-row" data-nav-group="row1">' + tile('movies', 'tile-movies', t('nav.movies')) + tile('series', 'tile-series', t('nav.series')) + '</div>' +
            '<div class="home-row home-row-small" data-nav-group="row2">' + tile('history', 'tile-small', t('nav.history')) + tile('guide', 'tile-small', t('nav.guide')) + '</div>' +
          '</div>' +
        '</div>' +
        '<footer class="home-status' + (connecting ? ' is-connecting' : App.demo ? ' is-demo' : '') + '">' + esc(status) + '</footer>' +
      '</div>';
      updateClock();
      Array.prototype.forEach.call(view.querySelectorAll('[data-home]'), function (b) {
        b.addEventListener('click', function () { Home.action(b.getAttribute('data-home')); });
        b.addEventListener('focus', function () { lastFocus = b.getAttribute('data-home'); });
      });
      if (w && w.enabled) loadWeather().then(function (data) {
        var el = document.getElementById('homeWeather');
        if (!el || !data) return;
        el.innerHTML = '<span class="weather-icon">' + ICONS[data.icon] + '</span><span class="weather-text"><strong>' + data.temp + '°</strong>' + esc(data.name) + '</span>';
      });
      setTimeout(function () { Nav.first(view, '[data-home="' + lastFocus + '"]'); }, 0);
    },
    action: function (id) {
      if (id === 'refresh') {
        UI.busy(t('home.refreshing'));
        App.refreshCatalog().then(function () { UI.busy(''); UI.toast(t('home.refreshed')); UI.refresh(); }, function (e) {
          UI.busy('');
          if (!/cancel/i.test(e && e.message)) UI.toast(t('home.refreshFailed') + ' ' + App.connectMessage(e));
        });
        return;
      }
      UI.go(id);
    },
    leave: function () { clearTimeout(clockTimer); weatherPool.cancel(); }
  };
  UI.register('home', Home);
}(window, document));
