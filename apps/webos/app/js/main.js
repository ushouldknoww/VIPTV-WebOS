/* Entry point: starts the app once every module is loaded. */
(function (window, document) {
  'use strict';
  function start() {
    try { window.VIPTVApp.init(); }
    catch (e) {
      if (window.VIPTVBoot) {
        window.VIPTVBoot.errors.push('App.init: ' + (e && e.message ? e.message : e));
        window.VIPTVBoot.showDiagnostic();
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 0);
}(window, document));
