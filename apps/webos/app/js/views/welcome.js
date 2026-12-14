/* First start: add an Xtream or M3U playlist, or skip. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, t = I18n.t, esc = Core.escapeHTML;

  var refocus = null;
  function done() { Store.saveSettings({ onboarded: true }); }
  function skip() { done(); UI.go('home', null, { root: true }); }
  function add(type) {
    App.setupProvider(null, { type: type }).then(function (ok) { if (ok) done(); });
  }
  function chooseLanguage() {
    UI.pick({ title: t('settings.language'), options: I18n.languages().map(function (l) { return { value: l.code, label: l.name }; }), selected: I18n.lang }).then(function (code) {
      if (!code) return;
      Store.saveSettings({ language: code });
      I18n.setLang(code);
      refocus = '[data-w="lang"]';
      UI.refresh();
    });
  }

  UI.register('welcome', {
    fullscreen: true,
    render: function (view) {
      var current = I18n.languages().filter(function (l) { return l.code === I18n.lang; })[0];
      view.innerHTML = '<div class="welcome"><div class="welcome-card">' +
        '<div class="welcome-brand">' + window.VIPTVLogo.word('logo-welcome', 460) + '</div>' +
        '<h1>' + esc(t('welcome.title')) + '</h1><p class="welcome-text">' + esc(t('welcome.text')) + '</p>' +
        '<div class="welcome-actions" data-nav-group="welcome">' +
          '<button class="welcome-btn focusable" data-w="xtream"><strong>Xtream Codes</strong><small>' + esc(t('welcome.xtream')) + '</small></button>' +
          '<button class="welcome-btn focusable" data-w="m3u"><strong>M3U / M3U8</strong><small>' + esc(t('welcome.m3u')) + '</small></button>' +
        '</div>' +
        '<div class="welcome-foot" data-nav-group="welcome-foot">' +
          '<button class="btn focusable" data-w="lang">' + esc(t('welcome.language')) + ': ' + esc(current ? current.name : I18n.lang) + '</button>' +
          '<button class="btn focusable" data-w="skip">' + esc(t('welcome.skip')) + '</button>' +
        '</div><p class="note">' + esc(t('welcome.later')) + '</p><p class="welcome-version">' + esc(App.appName) + '  ·  ' + esc(t('app.version', { v: App.versionName })) + '</p>' +
      '</div></div>';
      Array.prototype.forEach.call(view.querySelectorAll('[data-w]'), function (b) {
        b.addEventListener('click', function () {
          var a = b.getAttribute('data-w');
          if (a === 'xtream' || a === 'm3u') add(a);
          else if (a === 'lang') chooseLanguage();
          else if (a === 'skip') skip();
        });
      });
      var preferred = refocus || '[data-w="xtream"]';
      refocus = null;
      setTimeout(function () { Nav.first(view, preferred); }, 0);
    },
    onBack: function () { skip(); return true; }
  });
}(window, document));
