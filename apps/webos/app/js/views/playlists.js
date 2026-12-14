/* Playlists: provider profiles, guided setup, credential storage mode. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, t = I18n.t, esc = Core.escapeHTML;

  function $(id) { return document.getElementById(id); }
  function modeLabel(p) { return p.remember ? t('playlists.mode.remember') : p.vault ? t('playlists.mode.vault') : t('playlists.mode.session'); }
  function typeLabel(type) { return type === 'm3u' ? 'M3U' : type === 'xtream' ? 'Xtream Codes' : ''; }

  /* ---------- Guided form ---------- */
  function askType(current) {
    return UI.pick({ title: t('playlists.type'), options: [{ value: 'xtream', label: 'Xtream Codes', detail: t('playlists.typeXtream') }, { value: 'm3u', label: 'M3U / M3U8', detail: t('playlists.typeM3u') }], selected: current || 'xtream' });
  }
  function askFields(type, prefill) {
    prefill = prefill || {};
    var fields = [{ id: 'name', label: t('playlists.name'), value: prefill.name || '', placeholder: t('playlists.namePlaceholder'), maxlength: 80 },
      { id: 'url', label: type === 'm3u' ? t('playlists.m3uUrl') : t('playlists.server'), value: prefill.url || '', placeholder: type === 'm3u' ? 'https://…/playlist.m3u' : 'https://server:port' }];
    if (type === 'xtream') {
      fields.push({ id: 'username', label: t('playlists.username'), value: prefill.username || '' });
      fields.push({ id: 'password', label: t('playlists.password'), type: 'password', value: prefill.password || '', reveal: true });
    }
    fields.push({ id: 'xmltvUrl', label: t('playlists.xmltv'), value: prefill.xmltvUrl || '', placeholder: t('playlists.optional') });
    return UI.form({ title: type === 'm3u' ? t('playlists.formM3u') : t('playlists.formXtream'), text: type === 'xtream' ? t('playlists.formHint') : '', fields: fields, wide: true, ok: t('common.next'),
      validate: function (v) {
        if (!String(v.url || '').trim()) return t('playlists.err.url');
        if (type === 'xtream') {
          var parsed;
          try { parsed = window.VIPTVApi.parseServer(v.url); } catch (e) { return t('playlists.err.url'); }
          if (!(v.username || parsed.username) || !(v.password || parsed.password)) return t('playlists.err.credentials');
        } else {
          var u = String(v.url).trim();
          if (!Core.safeURL(/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u)) return t('playlists.err.url');
        }
        if (v.xmltvUrl && !Core.safeURL(v.xmltvUrl)) return t('playlists.err.xmltv');
        return '';
      } });
  }
  function askMode(current) {
    var crypto = Core.cryptoAvailable();
    var options = [{ value: 'remember', label: t('playlists.mode.remember'), detail: t('playlists.mode.rememberDetail') }];
    if (crypto) options.push({ value: 'vault', label: t('playlists.mode.vault'), detail: t('playlists.mode.vaultDetail') });
    options.push({ value: 'session', label: t('playlists.mode.session'), detail: t('playlists.mode.sessionDetail') });
    return UI.pick({ title: t('playlists.mode.title'), options: options, selected: current || 'remember', wide: true });
  }
  function askPassphrase() {
    return UI.form({ title: t('playlists.vaultTitle'), text: t('playlists.vaultText'), fields: [
      { id: 'a', label: t('playlists.passphrase'), type: 'password' }, { id: 'b', label: t('playlists.passphraseRepeat'), type: 'password' }],
      validate: function (v) { if (String(v.a || '').length < 10) return t('playlists.err.passLength'); if (v.a !== v.b) return t('playlists.err.passMatch'); return ''; } })
      .then(function (v) { return v ? v.a : null; });
  }
  function buildConfig(type, v) {
    var c = { type: type, xmltvUrl: String(v.xmltvUrl || '').trim() };
    if (type === 'xtream') {
      var parsed = window.VIPTVApi.parseServer(v.url);
      c.url = parsed.base; c.username = String(v.username || parsed.username).trim(); c.password = String(v.password || parsed.password);
    } else {
      var u = String(v.url).trim();
      c.url = Core.safeURL(/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u);
    }
    return c;
  }
  /* Full flow: type → fields → (storage mode, when editing) → (passphrase) → HTTP warning → connect. */
  function setup(existing, prefill) {
    var state = { type: prefill && prefill.type || existing && existing.type || '' };
    var typeStep = state.type ? Promise.resolve(state.type) : askType();
    return typeStep.then(function (type) {
      if (!type) return null;
      state.type = type;
      return askFields(type, Object.assign({ name: existing ? existing.name : '' }, prefill || {}));
    }).then(function (values) {
      if (!values) return null;
      state.values = values;
      state.config = buildConfig(state.type, values);
      /* A new playlist is remembered on the TV (the usual choice): the storage mode is asked only when
         an existing playlist is edited, so the first setup is the form and nothing else. */
      return existing ? askMode(existing.remember ? 'remember' : existing.vault ? 'vault' : 'session') : 'remember';
    }).then(function (mode) {
      if (!mode) return null;
      state.mode = mode;
      return mode === 'vault' ? askPassphrase() : '';
    }).then(function (pass) {
      if (pass === null || !state.mode) return null;
      state.pass = pass;
      if (/^http:\/\//i.test(state.config.url)) {
        return UI.confirm({ title: t('playlists.httpTitle'), text: t('playlists.httpText'), ok: t('playlists.httpOk'), danger: true }).then(function (ok) { if (ok) state.config.allowHttp = true; return ok; });
      }
      return true;
    }).then(function (go) {
      if (!go) return null;
      /* keep: an existing playlist keeps its profile (favorites, history, order) even if the address changes. */
      var opts = { id: existing ? existing.id : '', keep: !!existing, name: String(state.values.name || '').trim() || (state.type === 'm3u' ? 'M3U' : 'Xtream'), remember: state.mode === 'remember' };
      var sealed = state.mode === 'vault' ? (UI.busy(t('playlists.encrypting')), Store.prepareVault(state.config, state.pass)) : Promise.resolve(null);
      return sealed.then(function (vault) {
        if (vault) opts.vault = vault;
        if (state.mode !== 'vault' && existing && existing.vault) opts.removeVault = true;
        return App.connect(state.config, opts);
      }).then(function () {
        UI.busy('');
        UI.toast(t('playlists.connected'));
        UI.go('home', null, { root: true });
        return true;
      }, function (e) {
        UI.busy('');
        return UI.alert({ title: t('playlists.connectFailed'), text: App.connectMessage(e) }).then(function () { return false; });
      });
    });
  }

  /* ---------- Actions on an existing profile ---------- */
  function connectProfile(p) {
    var remembered = Store.remembered(p.id);
    if (remembered) {
      return App.connect(remembered, { id: p.id, remember: true }).then(function () { UI.toast(t('playlists.connected')); UI.go('home', null, { root: true }); }, function (e) { UI.alert({ title: t('playlists.connectFailed'), text: App.connectMessage(e) }); });
    }
    if (p.vault) return App.unlockAndConnect(p.id, p.name).then(function (ok) { if (ok) { UI.toast(t('playlists.connected')); UI.go('home', null, { root: true }); } }, function (e) { UI.alert({ title: t('playlists.connectFailed'), text: App.connectMessage(e) }); });
    return setup(p);
  }
  function editProfile(p) {
    var known = Store.remembered(p.id) || (p.connected ? Store.getProvider() : null);
    if (!known && p.vault) {
      return UI.prompt({ title: t('unlock.title'), text: t('unlock.text', { name: p.name }), type: 'password', label: t('unlock.passphrase') }).then(function (pass) {
        if (pass === null) return null;
        UI.busy(t('unlock.working'));
        return Store.unlock(p.id, pass).then(function (c) { UI.busy(''); return setup(p, Object.assign({}, c, { name: p.name })); }, function () { UI.busy(''); UI.toast(t('unlock.wrong')); });
      });
    }
    return setup(p, known ? Object.assign({}, known, { name: p.name }) : { name: p.name });
  }
  function actions(p) {
    var opts = [{ value: 'connect', label: p.connected ? t('playlists.reconnect') : p.vault && !p.remember ? t('playlists.unlock') : t('playlists.connect') },
      { value: 'edit', label: t('playlists.edit') }, { value: 'rename', label: t('playlists.rename') }, { value: 'duplicate', label: t('playlists.duplicate') }];
    if (p.remember) opts.push({ value: 'forget', label: t('playlists.forget') });
    if (p.vault) opts.push({ value: 'vault', label: t('playlists.removeVault') });
    opts.push({ value: 'delete', label: t('playlists.delete') });
    UI.pick({ title: p.name, text: typeLabel(p.type) + (p.type ? '  ·  ' : '') + modeLabel(p), options: opts }).then(function (a) {
      if (!a) return;
      if (a === 'connect') connectProfile(p);
      else if (a === 'edit') editProfile(p);
      else if (a === 'rename') UI.prompt({ title: t('playlists.rename'), value: p.name, maxlength: 80 }).then(function (v) { if (v !== null && Store.renameProvider(p.id, v)) UI.refresh(); else if (v !== null) UI.toast(t('err.storage')); });
      else if (a === 'duplicate') { if (Store.duplicateProvider(p.id)) UI.refresh(); else UI.toast(t('err.storage')); }
      else if (a === 'forget') UI.confirm({ title: t('playlists.forget'), text: t('playlists.forgetText') }).then(function (ok) { if (ok) { Store.forgetCredentials(p.id); UI.refresh(); } });
      else if (a === 'vault') UI.confirm({ title: t('playlists.removeVault'), text: t('playlists.removeVaultText'), danger: true }).then(function (ok) { if (ok) { Store.removeVault(p.id); UI.refresh(); } });
      else if (a === 'delete') UI.confirm({ title: t('playlists.delete'), text: t('playlists.deleteText', { name: p.name }), ok: t('playlists.delete'), danger: true }).then(function (ok) {
        if (!ok) return;
        if (p.connected || Store.activeId() === p.id) App.disconnect();
        if (!Store.removeProvider(p.id)) UI.toast(t('err.storage'));
        UI.refresh();
      });
    });
  }

  UI.register('playlists', {
    render: function (view) {
      var profiles = Store.getProfiles(), activeId = App.demo ? '' : Store.activeId();
      view.innerHTML = '<div class="page page-narrow"><h1>' + esc(t('nav.playlists')) + '</h1><p class="page-intro">' + esc(App.demo ? t('playlists.introDemo') : t('playlists.intro')) + '</p>' +
        '<div class="rows" id="plList">' + profiles.map(function (p, i) {
          return '<button class="list-row pl-row focusable' + (p.id === activeId ? ' active' : '') + '" data-p="' + i + '"><span class="row-main">' + esc(p.name) + '</span><small>' + esc([typeLabel(p.type), modeLabel(p), p.id === activeId ? t('playlists.active') : ''].filter(Boolean).join('  ·  ')) + '</small></button>';
        }).join('') + '</div>' +
        '<div class="button-row" data-nav-group="pl-actions"><button id="plAdd" class="btn btn-primary focusable">' + esc(t('playlists.add')) + '</button>' +
        (App.demo ? '' : '<button id="plDisconnect" class="btn focusable">' + esc(t('playlists.disconnect')) + '</button>') + '</div>' +
        '<p class="note">' + esc(t('playlists.legal')) + '</p></div>';
      Array.prototype.forEach.call(view.querySelectorAll('[data-p]'), function (b) { b.addEventListener('click', function () { actions(profiles[Number(b.getAttribute('data-p'))]); }); });
      $('plAdd').addEventListener('click', function () { setup(null); });
      if ($('plDisconnect')) $('plDisconnect').addEventListener('click', function () { App.disconnect(); UI.toast(t('playlists.demoOn')); UI.refresh(); });
      setTimeout(function () { Nav.first(view, profiles.length ? '.pl-row.active' : '#plAdd'); }, 0);
    }
  });
  App.setupProvider = setup;
}(window, document));
