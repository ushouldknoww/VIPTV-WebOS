/* Stream Health: local playback statistics. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, t = I18n.t, esc = Core.escapeHTML;

  function n(v, d, suffix) { return v == null || !isFinite(v) ? '—' : Number(v).toFixed(d) + suffix; }
  function healthText(h) {
    return t('health.score') + ': ' + n(h.score, 0, '/100') + '  ·  ' + t('health.availability') + ': ' + n(h.availability, 1, '%') + '\n' +
      t('health.meanBuffer') + ': ' + n(h.meanBuffer, 1, ' s') + '  ·  ' + t('health.rate') + ': ' + n(h.rate, 1, '') + '\n' +
      t('health.downtime') + ': ' + n(h.downtime / 1000, 1, ' s') + '  ·  ' + t('health.recovered') + ': ' + h.recovered + '/' + h.interruptions + '\n' +
      t('health.observed') + ': ' + n(h.observed / 1000, 0, ' s');
  }
  window.VIPTVHealthText = healthText;

  UI.register('health', {
    render: function (view) {
      var history = window.VIPTVHealth.get(Store.scopeKey());
      view.innerHTML = '<div class="page"><h1>' + esc(t('health.title')) + '</h1><p class="page-intro">' + esc(t('health.intro')) + '</p>' +
        '<div class="health"><div class="health-main"><pre id="healthSummary" class="health-summary"></pre><div id="healthTimeline" class="health-timeline"></div><p class="note">' + esc(t('health.legend')) + '</p>' +
        '<button id="healthApi" class="btn focusable">' + esc(t('health.checkApi')) + '</button> <span id="healthApiResult" class="note"></span></div>' +
        '<div class="health-side"><h2>' + esc(t('health.sessions')) + '</h2><div id="healthList" class="rows"></div></div></div></div>';
      function show(x) {
        $('healthSummary').textContent = healthText(x) + '\n' + t('health.format') + ': ' + (x.format || '—') + '  ·  ' + t('health.startup') + ': ' + (x.startupMs == null ? '—' : x.startupMs + ' ms');
        var last = Math.floor(x.at / 60000), bars = '';
        for (var i = 59; i >= 0; i--) { var m = x.minutes && x.minutes[last - i]; bars += '<span class="' + (!m ? 'unknown' : m.down ? 'down' : 'up') + '"></span>'; }
        $('healthTimeline').innerHTML = bars;
      }
      function $(id) { return document.getElementById(id); }
      if (history[0]) show(history[0]); else $('healthSummary').textContent = t('health.none');
      $('healthList').innerHTML = history.map(function (x, i) {
        var when;
        try { when = new Date(x.at).toLocaleString(I18n.locale()); } catch (e) { when = String(x.at); }
        return '<button class="list-row focusable" data-h="' + i + '"><span class="row-main">' + esc(when) + '</span><small>' + esc((x.format || '—') + ' · ' + n(x.availability, 1, '%')) + '</small></button>';
      }).join('') || '<div class="empty">' + esc(t('health.none')) + '</div>';
      Array.prototype.forEach.call(view.querySelectorAll('[data-h]'), function (b) { b.addEventListener('click', function () { show(history[Number(b.getAttribute('data-h'))]); }); });
      $('healthApi').addEventListener('click', function () {
        var out = $('healthApiResult');
        if (!App.api) { out.textContent = t('health.noProvider'); return; }
        if (App.api.type !== 'xtream') { out.textContent = t('health.apiM3u'); return; }
        var start = Date.now();
        out.textContent = t('common.loading');
        App.api.getCategories('live').then(function () { if ($('healthApiResult')) out.textContent = t('health.apiTime', { ms: Date.now() - start }); }, function () { if ($('healthApiResult')) out.textContent = t('health.apiDown'); });
      });
      setTimeout(function () { Nav.first(view, '#healthApi'); }, 0);
    }
  });
}(window, document));
