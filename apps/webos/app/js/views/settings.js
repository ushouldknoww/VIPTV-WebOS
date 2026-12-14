/* Settings: remote-friendly rows (no native <select>/<checkbox>). */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Store = window.VIPTVStore, UI = window.VIPTVUI, App = window.VIPTVApp;
  var I18n = window.VIPTVI18n, Nav = window.VIPTVNav, Boot = window.VIPTVBoot, t = I18n.t, esc = Core.escapeHTML;
  var unlockedUntil = 0, lastFocus = '';

  function yes(v) { return v ? t('common.on') : t('common.off'); }
  function row(id, label, value, detail) {
    return '<button class="set-row focusable" data-set="' + id + '"><span class="set-label">' + esc(label) + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span><b class="set-value">' + esc(value == null ? '' : value) + '</b></button>';
  }
  function section(title, rows) { return '<section class="set-section"><h2>' + esc(title) + '</h2>' + rows + '</section>'; }
  function locked() { return !!App.parentalPolicy() && Date.now() >= unlockedUntil; }
  function saved(ok) { if (ok) { UI.toast(t('settings.saved')); UI.refresh(); } else UI.toast(t('err.storage')); return ok; }
  function needPin() { return App.parentalPolicy() ? App.askPin() : Promise.resolve(true); }

  var THEMES = Boot.THEMES, ACCENTS = Boot.ACCENTS, ASPECTS = ['contain', 'cover', 'fill'];
  var LIVE_FORMATS = [['m3u8,ts', 'settings.liveHlsFirst'], ['ts,m3u8', 'settings.liveTsFirst'], ['m3u8', 'settings.liveHlsOnly'], ['ts', 'settings.liveTsOnly']];
  var VOD_FORMATS = [['mp4,mkv,m3u8', 'settings.vodMp4'], ['m3u8,mp4,mkv', 'settings.vodHls'], ['mkv,mp4,m3u8', 'settings.vodMkv']];
  /* ---------- Synchronisation (js/sync.js) ---------- */
  var Sync = window.VIPTVSync;
  function syncError(e) {
    var m = String(e && (e.message || e) || ''), c = String(e && e.code || '');
    if (/confirm/.test(c + m) || /email_not_confirmed|Email not confirmed/i.test(m + c)) return t('sync.err.confirm');
    if (/invalid_credentials|Invalid login credentials|^auth$/i.test(m + ' ' + c)) return t('sync.err.auth');
    if (/user_already_exists|already registered/i.test(m + ' ' + c)) return t('sync.err.exists');
    if (/weak_password|at least 6/i.test(m + ' ' + c)) return t('sync.err.password');
    if (/invalid device/i.test(m)) return t('sync.err.device');
    if (/^url$/.test(m)) return t('sync.err.url');
    if (/HTTP 404|PGRST202/.test(m + c)) return t('sync.err.setup');
    if (/HTTP 40[13]|Invalid API key/i.test(m)) return t('sync.err.key');
    if (/network|timeout|offline|HTTP 0/i.test(m)) return t('sync.err.network');
    return t('sync.err.other');
  }
  function syncStatusText() {
    var st = Sync.status();
    if (st.status === 'ok') return t('sync.st.ok', { time: Core.clock(st.at) });
    if (st.status === 'error') return syncError(st.error);
    if (st.status === 'waiting') return t('sync.st.waiting');
    return st.status === 'syncing' ? t('sync.st.syncing') : '';
  }
  /* Sign-in with email and password. Wrong data: the account can be created with the same data. */
  function syncLogin(email) {
    UI.form({ title: t('sync.login'), ok: t('sync.signIn'),
      fields: [{ id: 'email', label: t('sync.email'), type: 'email', inputmode: 'email', maxlength: 200, value: email || '' }, { id: 'password', label: t('sync.password'), type: 'password', reveal: true, maxlength: 200 }],
      /* A message blocks the dialog. */
      validate: function (v) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email || '').trim()) ? t('sync.err.email') : String(v.password || '').length < 6 ? t('sync.err.password') : ''; }
    }).then(function (v) {
      if (!v) return;
      function done(mail) { UI.busy(''); UI.toast(t('sync.signedIn', { email: mail })); UI.refresh(); }
      UI.busy(t('sync.signingIn'));
      Sync.signIn(v.email, v.password).then(done, function (e) {
        UI.busy('');
        if (syncError(e) !== t('sync.err.auth')) { UI.toast(syncError(e)); return; }
        UI.dialog({ title: t('sync.err.auth'), text: t('sync.noAccount'), buttons: [{ label: t('sync.signUp'), value: 'up', primary: true }, { label: t('sync.retry'), value: 'retry' }, { label: t('common.cancel'), value: null }] }).then(function (a) {
          if (a === 'retry') syncLogin(v.email);
          else if (a === 'up') {
            UI.busy(t('sync.signingIn'));
            Sync.signIn(v.email, v.password, true).then(done, function (e2) { UI.busy(''); UI.toast(syncError(e2)); });
          }
        });
      });
    });
  }
  /* Supabase project: address and public key in one form, checked before saving; then the sign-in.
     Both fields emptied: the project is removed. */
  function syncSetup() {
    var sy = Store.getSettings().sync;
    UI.form({ title: t('sync.setup'), text: t('sync.setupText'), ok: t('common.ok'),
      fields: [{ id: 'url', label: t('sync.url'), value: sy.url.replace(/^https:\/\//, ''), placeholder: 'abcd.supabase.co', inputmode: 'url', maxlength: 300 },
        { id: 'key', label: t('sync.key'), value: sy.key, placeholder: 'sb_publishable_…', maxlength: 1000 }],
      validate: function (v) {
        var url = String(v.url || '').trim(), key = String(v.key || '').trim();
        if (!url && !key) return '';
        if (!Sync.validURL(Sync.projectURL(url))) return t('sync.err.url');
        return key ? '' : t('sync.err.keyMissing');
      }
    }).then(function (v) {
      if (!v) return;
      var url = Sync.projectURL(v.url), key = String(v.key || '').trim();
      if (!url) { saved(Store.saveSettings({ sync: { url: '', key: '' } })); return; }
      UI.busy(t('sync.checking'));
      Sync.test(url, key).then(function () {
        UI.busy('');
        if (!Store.saveSettings({ sync: { url: url, key: key } })) { UI.toast(t('err.storage')); return; }
        UI.toast(t('sync.connected')); UI.refresh();
        if (!Sync.account()) syncLogin();
      }, function (e) { UI.busy(''); UI.toast(syncError(e)); });
    });
  }
  function syncAction(id) {
    if (id === 'syncSetup') syncSetup();
    else if (id === 'syncLogin') syncLogin();
    else if (id === 'syncAccount') {
      UI.confirm({ title: t('sync.signOut'), text: t('sync.signOutText', { email: (Sync.account() || {}).email || '' }), ok: t('sync.signOut'), danger: true }).then(function (ok) {
        if (ok) Sync.signOut().then(function () { UI.refresh(); });
      });
    } else if (id === 'syncNow') {
      Sync.now().then(function () { var st = Sync.status(); UI.toast(st.status === 'ok' ? t('sync.done') : syncStatusText() || t('sync.err.other')); });
    }
  }

  /* The status row follows the synchronisation while Settings is open. */
  if (window.VIPTVSync) window.VIPTVSync.onStatus(function (st) {
    var cell = document.querySelector('[data-set="syncNow"] .set-value');
    if (cell) cell.textContent = syncStatusText();
    /* This device was signed out on the server: back to the sign-in row. */
    if (cell && st.status === 'signedOut' && st.error === 'device' && !(UI.dialogs && UI.dialogs.length)) { UI.toast(t('sync.err.device')); UI.refresh(); }
  });
  function labelOf(list, value) { var f = list.filter(function (x) { return x[0] === value; })[0]; return f ? t(f[1]) : value; }

  function familyName(fid) { var f = Store.getFamilies().filter(function (x) { return x.id === fid; })[0]; return f ? (f.id === 'default' ? t('family.default') : f.name) : ''; }

  /* ---------- Backup ---------- */
  function restorePayload(raw) {
    var info = Store.describeBackup(raw);
    if (!info) { UI.toast(t('backup.invalid')); return Promise.resolve(false); }
    var askPass = info.encrypted ? UI.prompt({ title: t('backup.passTitle'), text: t('backup.passText'), type: 'password' }) : Promise.resolve('');
    return askPass.then(function (pass) {
      if (pass === null) return false;
      UI.busy(t('backup.verifying'));
      return Store.readBackup(raw, pass).then(function (payload) {
        UI.busy('');
        return UI.confirm({ title: t('backup.restoreTitle'), text: t('backup.restoreText'), ok: t('backup.restoreOk'), danger: true }).then(function (ok) {
          if (!ok) return false;
          return needPin().then(function (pinOk) {
            if (!pinOk) return false;
            App.disconnect();
            Store.importConfig(payload);
            I18n.setLang(Store.getSettings().language || 'en');
            UI.toast(t('backup.restored'));
            UI.go('home', null, { root: true });
            return true;
          });
        });
      }, function (e) {
        UI.busy('');
        var s = String(e && e.message || '');
        UI.toast(/Wrong passphrase|authentication failure/.test(s) ? t('backup.wrongPass') : /integrity/.test(s) ? t('backup.corrupt') : /required/.test(s) ? t('backup.passRequired') : t('backup.invalid'));
        return false;
      });
    }).catch(function () { UI.busy(''); UI.toast(t('backup.invalid')); return false; });
  }
  function askBackupPass() {
    return UI.prompt({ title: t('backup.passTitle'), text: t('backup.passOptionalText'), type: 'password',
      validate: function (v) { if (!v) return ''; return String(v).length < 10 ? t('playlists.err.passLength') : ''; } });
  }
  function snapshotCreate() {
    askBackupPass().then(function (pass) {
      if (pass === null) return;
      if (pass && !Core.cryptoAvailable()) { UI.toast(t('err.crypto')); return; }
      UI.busy(t('backup.creating'));
      Store.exportBackup(pass).then(function (env) {
        UI.busy('');
        UI.toast(Store.saveSnapshot(env) ? t('backup.created') : t('backup.noSpace'));
      }, function () { UI.busy(''); UI.toast(t('backup.failed')); });
    });
  }
  function snapshotRestore() {
    var list = Store.snapshots();
    if (!list.length) { UI.toast(t('backup.noSnapshots')); return; }
    UI.pick({ title: t('backup.snapshots'), options: list.map(function (s) {
      var when; try { when = new Date(s.at).toLocaleString(I18n.locale()); } catch (e) { when = String(s.at); }
      return { value: s.index, label: when, detail: (s.encrypted ? t('backup.encrypted') : t('backup.plain')) + ' · ' + Math.ceil(s.size / 1024) + ' KB' };
    }) }).then(function (i) {
      if (i === null || i === undefined) return;
      UI.pick({ title: t('backup.snapshot'), options: [{ value: 'restore', label: t('backup.restoreOk') }, { value: 'delete', label: t('backup.deleteSnapshot') }] }).then(function (a) {
        if (a === 'restore') restorePayload(Store.getSnapshot(i));
        else if (a === 'delete') { Store.removeSnapshot(i); UI.toast(t('backup.deleted')); }
      });
    });
  }
  /* ---------- Parental ---------- */
  function setPin() {
    var policy = App.parentalPolicy();
    (policy ? App.askPin(t('pin.current')) : Promise.resolve(true)).then(function (ok) {
      if (!ok) return;
      UI.form({ title: t('pin.newTitle'), text: t('pin.newText'), fields: [
        { id: 'a', label: t('pin.new'), type: 'password', inputmode: 'numeric', maxlength: 8 }, { id: 'b', label: t('pin.repeat'), type: 'password', inputmode: 'numeric', maxlength: 8 }],
        validate: function (v) { if (!/^\d{4,8}$/.test(v.a || '')) return t('pin.format'); if (v.a !== v.b) return t('pin.mismatch'); return ''; } }).then(function (v) {
        if (!v) return;
        UI.busy(t('pin.saving'));
        Store.newPinRecord(v.a).then(function (rec) {
          UI.busy('');
          var old = App.parentalPolicy() || {};
          rec.blockAll = !!old.blockAll; rec.categories = old.categories || [];
          if (Store.saveSettings({ parental: rec, pinLock: { failures: 0, until: 0 } })) { App.lockParental(); unlockedUntil = Date.now() + 300000; UI.toast(t('pin.set')); UI.refresh(); }
          else UI.toast(t('err.storage'));
        }, function () { UI.busy(''); UI.toast(t('err.crypto')); });
      });
    });
  }
  function removePin() {
    if (Store.getFamilies().some(function (f) { return f.role === 'child'; })) { UI.toast(t('pin.removeChildFirst')); return; }
    App.askPin(t('pin.current')).then(function (ok) {
      if (!ok) return;
      if (Store.saveSettings({ parental: null, pinLock: { failures: 0, until: 0 } })) { App.lockParental(); UI.toast(t('pin.removed')); UI.refresh(); }
      else UI.toast(t('err.storage'));
    });
  }
  function blockedCategories() {
    var policy = App.parentalPolicy();
    if (!policy) { UI.toast(t('pin.needPin')); return; }
    if (App.demo || !App.api) { UI.toast(t('parental.needProvider')); return; }
    UI.pick({ title: t('parental.kind'), options: [{ value: 'live', label: t('nav.live') }, { value: 'movies', label: t('nav.movies') }, { value: 'series', label: t('nav.series') }] }).then(function (kind) {
      if (!kind) return;
      UI.busy(t('common.loading'));
      App.categories(kind).then(function (cats) {
        UI.busy('');
        var current = policy.categories || [];
        var real = cats.filter(function (c) { return !c.virtual; });
        var selected = real.filter(function (c) { return current.indexOf(kind + ':' + c.category_id) >= 0 || current.indexOf(c.category_id) >= 0; }).map(function (c) { return c.category_id; });
        return UI.pick({ title: t('parental.blocked'), text: t('parental.blockedText'), multi: true, wide: true, selected: selected, options: real.map(function (c) { return { value: c.category_id, label: c.category_name }; }) }).then(function (chosen) {
          if (!chosen) return;
          var ids = real.map(function (c) { return c.category_id; });
          var keep = current.filter(function (v) { var plain = v.indexOf(':') < 0 ? v : null; return v.indexOf(kind + ':') !== 0 && !(plain && ids.indexOf(plain) >= 0); });
          var next = keep.concat(chosen.map(function (id) { return kind + ':' + id; }));
          var p = Object.assign({}, App.parentalPolicy(), { categories: next.slice(0, 1000) });
          saved(Store.saveSettings({ parental: p }));
        });
      }, function (e) { UI.busy(''); UI.error(e); });
    });
  }

  /* ---------- Families ---------- */
  function familyActions() {
    var families = Store.getFamilies();
    var options = families.map(function (f) { return { value: f.id, label: familyName(f.id), detail: (f.role === 'child' ? t('family.child') : t('family.admin')) + (f.id === Store.activeFamily() ? ' · ' + t('family.current') : '') }; });
    options.push({ value: '@add', label: t('family.add') });
    UI.pick({ title: t('family.title'), options: options, selected: Store.activeFamily() }).then(function (fid) {
      if (!fid) return;
      if (fid === '@add') {
        UI.prompt({ title: t('family.add'), label: t('family.name'), maxlength: 60 }).then(function (name) {
          if (!name) return;
          var id = Store.addFamily(name);
          if (!id) { UI.toast(t('err.storage')); return; }
          App.lockParental(); App.invalidateScope(); UI.toast(t('family.added')); UI.refresh();
        });
        return;
      }
      var f = families.filter(function (x) { return x.id === fid; })[0], acts = [];
      if (fid !== Store.activeFamily()) acts.push({ value: 'use', label: t('family.use') });
      if (fid !== 'default') {
        acts.push({ value: 'rename', label: t('family.rename') });
        acts.push({ value: 'role', label: f.role === 'child' ? t('family.makeAdmin') : t('family.makeChild') });
        acts.push({ value: 'delete', label: t('family.delete') });
      }
      if (!acts.length) return;
      UI.pick({ title: familyName(fid), options: acts }).then(function (a) {
        if (a === 'use') { if (Store.switchFamily(fid)) { App.lockParental(); App.invalidateScope(); UI.toast(t('family.switched', { name: familyName(fid) })); UI.go('home', null, { root: true }); } else UI.toast(t('err.storage')); }
        else if (a === 'rename') UI.prompt({ title: t('family.rename'), value: f.name, maxlength: 60 }).then(function (v) { if (v !== null) saved(Store.renameFamily(fid, v)); });
        else if (a === 'role') {
          var role = f.role === 'child' ? 'admin' : 'child';
          if (role === 'child' && !App.parentalPolicy()) { UI.toast(t('pin.needPin')); return; }
          needPin().then(function (ok) { if (ok) saved(Store.setFamilyRole(fid, role)); });
        } else if (a === 'delete') UI.confirm({ title: t('family.delete'), text: t('family.deleteText', { name: familyName(fid) }), danger: true }).then(function (ok) { if (ok) { saved(Store.removeFamily(fid)); App.invalidateScope(); } });
      });
    });
  }

  /* ---------- Weather ---------- */
  function weatherLocation() {
    UI.prompt({ title: t('weather.city'), text: t('weather.cityText'), value: Store.getSettings().weather.name || '' }).then(function (name) {
      if (!name) return;
      UI.busy(t('common.loading'));
      window.VIPTVWeather.geocode(name).then(function (results) {
        UI.busy('');
        if (!results.length) { UI.toast(t('weather.notFound')); return; }
        UI.pick({ title: t('weather.choose'), options: results.map(function (r, i) { return { value: i, label: r.name, detail: r.detail }; }) }).then(function (i) {
          if (i === null || i === undefined) return;
          var r = results[i];
          window.VIPTVWeather.reset();
          saved(Store.saveSettings({ weather: { enabled: true, name: r.name, lat: Math.round(r.lat * 1000) / 1000, lon: Math.round(r.lon * 1000) / 1000 } }));
        });
      }, function () { UI.busy(''); UI.toast(t('weather.failed')); });
    });
  }

  function choose(title, list, current, apply) {
    UI.pick({ title: title, options: list.map(function (x) { return { value: x[0], label: x[1] }; }), selected: current }).then(function (v) { if (v !== null && v !== undefined) apply(v); });
  }
  function numbers(from, to, step, unit) { var out = []; for (var n = from; n <= to; n += step) out.push([n, n + (unit ? ' ' + unit : '')]); return out; }

  function action(id) {
    var s = Store.getSettings();
    lastFocus = id;
    switch (id) {
      case 'language': choose(t('settings.language'), I18n.languages().map(function (l) { return [l.code, l.name]; }), s.language || 'en', function (v) { Store.saveSettings({ language: v }); I18n.setLang(v); UI.refresh(); }); break;
      case 'playlists': UI.go('playlists'); break;
      case 'liveHistory': saved(Store.saveSettings({ liveHistory: !s.liveHistory })); break;
      case 'theme':
        UI.pick({ title: t('settings.theme'), options: THEMES.map(function (x) { return { value: x, label: t('theme.' + x), detail: t('theme.' + x + 'Detail') }; }), selected: s.theme, wide: true }).then(function (v) {
          if (v) { Store.saveSettings({ theme: v }); UI.refresh(); }
        });
        break;
      case 'accent':
        UI.pick({ title: t('settings.accent'), options: ACCENTS.map(function (x) { return { value: x, label: t('accent.' + x) }; }), selected: s.accent }).then(function (v) {
          if (v !== null && v !== undefined) { Store.saveSettings({ accent: v }); UI.refresh(); }
        });
        break;
      case 'liveFormats': choose(t('settings.liveFormat'), LIVE_FORMATS.map(function (x) { return [x[0], t(x[1])]; }), s.liveFormats.join(','), function (v) { saved(Store.saveSettings({ liveFormats: v.split(',') })); }); break;
      case 'aspect': choose(t('settings.aspect'), ASPECTS.map(function (x) { return [x, t('aspect.' + x)]; }), s.aspect || 'contain', function (v) { saved(Store.saveSettings({ aspect: v })); }); break;
      case 'vodFormats': choose(t('settings.vodFormat'), VOD_FORMATS.map(function (x) { return [x[0], t(x[1])]; }), s.vodFormats.join(','), function (v) { saved(Store.saveSettings({ vodFormats: v.split(',') })); }); break;
      case 'continuous': saved(Store.saveSettings({ continuousReconnect: !s.continuousReconnect })); break;
      case 'alternative': saved(Store.saveSettings({ autoAlternative: !s.autoAlternative })); break;
      case 'preview': saved(Store.saveSettings({ preview: !s.preview })); break;
      case 'autoNext': saved(Store.savePreferences({ autoNext: !Store.getPreferences().autoNext })); break;
      case 'upNext': choose(t('settings.upNext'), Store.UP_NEXT.map(function (n) { return [n, t('settings.upNextValue', { n: n })]; }), Store.getPreferences().upNext, function (v) { saved(Store.savePreferences({ upNext: v })); }); break;
      case 'family': familyActions(); break;
      case 'pin': setPin(); break;
      case 'pinRemove': removePin(); break;
      case 'blockAll': if (!App.parentalPolicy()) { UI.toast(t('pin.needPin')); break; } saved(Store.saveSettings({ parental: Object.assign({}, App.parentalPolicy(), { blockAll: !App.parentalPolicy().blockAll }) })); break;
      case 'blocked': blockedCategories(); break;
      case 'cacheLimit': choose(t('settings.cacheLimit'), numbers(1, 12, 1), s.cacheLimit, function (v) { saved(Store.saveSettings({ cacheLimit: v })); }); break;
      case 'cacheMiB': choose(t('settings.cacheMiB'), numbers(4, 24, 4, 'MiB'), s.cacheMiB, function (v) { saved(Store.saveSettings({ cacheMiB: v })); }); break;
      case 'm3uMiB': choose(t('settings.m3uMiB'), [[64, '64 MiB'], [96, '96 MiB'], [128, '128 MiB'], [192, '192 MiB'], [256, '256 MiB']], s.m3uMiB, function (v) { saved(Store.saveSettings({ m3uMiB: v })); }); break;
      case 'https': saved(Store.saveSettings({ blockHttpContent: !s.blockHttpContent })); UI.toast(t('settings.reconnectNeeded')); break;
      case 'history': UI.confirm({ title: t('settings.clearHistory'), text: t('settings.clearHistoryText'), danger: true }).then(function (ok) { if (ok) saved(Store.clearHistory()); }); break;
      case 'weather': saved(Store.saveSettings({ weather: Object.assign({}, s.weather, { enabled: !s.weather.enabled }) })); if (!s.weather.enabled && s.weather.lat == null) weatherLocation(); break;
      case 'weatherCity': weatherLocation(); break;
      case 'syncNow': case 'syncLogin': case 'syncAccount': case 'syncSetup': syncAction(id); break;
      case 'snapCreate': snapshotCreate(); break;
      case 'snapRestore': snapshotRestore(); break;
      case 'health': UI.go('health'); break;
      case 'reset':
        UI.confirm({ title: t('settings.reset'), text: t('settings.resetText'), ok: t('settings.resetOk'), danger: true }).then(function (ok) {
          if (!ok) return;
          needPin().then(function (pinOk) {
            if (!pinOk) return;
            App.disconnect(); Store.reset(); I18n.setLang('en');
            UI.toast(t('settings.resetDone')); UI.go('welcome', null, { root: true });
          });
        });
        break;
    }
  }

  UI.register('settings', {
    render: function (view) {
      if (locked() || Store.familyRole() === 'child') {
        view.innerHTML = '<div class="page page-narrow"><h1>' + esc(t('nav.settings')) + '</h1><p class="page-intro">' + esc(t('settings.locked')) + '</p><button id="setUnlock" class="btn btn-primary focusable">' + esc(t('settings.unlock')) + '</button></div>';
        document.getElementById('setUnlock').addEventListener('click', function () {
          App.askPin().then(function (ok) {
            if (!ok) return;
            unlockedUntil = Date.now() + 300000;
            if (Store.familyRole() === 'child') { Store.switchFamily('default'); App.invalidateScope(); }
            UI.refresh();
          });
        });
        return;
      }
      var s = Store.getSettings(), prefs = Store.getPreferences(), p = App.parentalPolicy(), w = s.weather, acc = Sync && Sync.account();
      var size = 0;
      try { for (var i = 0; i < window.localStorage.length; i++) { var k = window.localStorage.key(i); size += (window.localStorage.getItem(k) || '').length + k.length; } } catch (e) {}
      var res = Math.round(window.innerWidth * (window.VIPTVBoot ? window.VIPTVBoot.scale : 1)) + '×' + Math.round(window.innerHeight * (window.VIPTVBoot ? window.VIPTVBoot.scale : 1));
      view.innerHTML = '<div class="page settings" id="settingsRoot"><h1>' + esc(t('nav.settings')) + '</h1>' +
        section(t('settings.general'), row('playlists', t('settings.playlists'), I18n.plural('unit.playlists', Store.getProfiles().length), t('settings.playlistsDetail')) +
          row('language', t('settings.language'), I18n.languageName(s.language || 'en')) +
          row('theme', t('settings.theme'), t('theme.' + s.theme)) +
          row('accent', t('settings.accent'), t('accent.' + s.accent)) +
          row('family', t('family.title'), familyName(Store.activeFamily()), t('family.detail'))) +
        section(t('settings.playback'), row('liveFormats', t('settings.liveFormat'), labelOf(LIVE_FORMATS.map(function (x) { return [x[0], x[1]]; }), s.liveFormats.join(','))) +
          row('vodFormats', t('settings.vodFormat'), labelOf(VOD_FORMATS, s.vodFormats.join(','))) +
          row('aspect', t('settings.aspect'), t('aspect.' + (s.aspect || 'contain')), t('settings.aspectDetail')) +
          row('preview', t('settings.preview'), yes(s.preview), t('settings.previewDetail')) +
          row('autoNext', t('settings.autoNext'), yes(prefs.autoNext)) +
          row('upNext', t('settings.upNext'), t('settings.upNextValue', { n: prefs.upNext }), t('settings.upNextDetail')) +
          row('liveHistory', t('settings.liveHistory'), yes(s.liveHistory), t('settings.liveHistoryDetail')) +
          row('continuous', t('settings.continuous'), yes(s.continuousReconnect), t('settings.continuousDetail')) +
          row('alternative', t('settings.alternative'), yes(s.autoAlternative), t('settings.alternativeDetail'))) +
        section(t('parental.title'), row('pin', p ? t('pin.change') : t('pin.setup'), p ? t('pin.active') : t('pin.notSet'), t('parental.detail')) +
          (p ? row('blockAll', t('parental.blockAll'), yes(p.blockAll)) + row('blocked', t('parental.blocked'), I18n.plural('unit.categories', (p.categories || []).length)) + row('pinRemove', t('pin.remove'), '') : '')) +
        section(t('settings.home'), row('weather', t('weather.show'), yes(w.enabled), t('weather.detail')) + (w.enabled ? row('weatherCity', t('weather.city'), w.name || t('weather.notSet')) : '')) +
        section(t('settings.memory'), row('cacheLimit', t('settings.cacheLimit'), s.cacheLimit, t('settings.cacheLimitDetail')) + row('cacheMiB', t('settings.cacheMiB'), s.cacheMiB + ' MiB', t('settings.cacheMiBDetail')) +
          row('m3uMiB', t('settings.m3uMiB'), s.m3uMiB + ' MiB', t('settings.m3uDetail')) + row('https', t('settings.httpsOnly'), yes(s.blockHttpContent), t('settings.httpsDetail')) +
          row('history', t('settings.clearHistory'), '')) +
        (Sync ? section(t('sync.title'), acc && Sync.configured()
          ? row('syncAccount', t('sync.account'), acc.email, t('sync.accountDetail')) + row('syncNow', t('sync.now'), syncStatusText())
          : '<p class="note">' + esc(t('sync.intro')) + '</p>' + (Sync.configured()
            ? row('syncLogin', t('sync.login'), '', t('sync.loginDetail')) + row('syncSetup', t('sync.project'), Sync.project(), t('sync.projectDetail'))
            : row('syncSetup', t('sync.setup'), '', t('sync.setupDetail')))) : '') +
        section(t('backup.title'), '<p class="note">' + esc(t('backup.intro')) + '</p>' + row('snapCreate', t('backup.createLocal'), '') + row('snapRestore', t('backup.restoreLocal'), I18n.plural('unit.copies', Store.snapshots().length)) +
          '') +
        section(t('settings.about'), row('health', t('health.title'), '') +
          '<div class="about"><p>' + esc(App.appName) + '  ·  ' + esc(t('app.version', { v: App.versionName })) + '  ·  ' + esc(App.demo ? t('home.demo') : t('settings.connected')) + '</p>' +
          '<p>' + esc(t('settings.resolution')) + ': ' + esc(res) + '  ·  WebCrypto: ' + esc(yes(Core.cryptoAvailable())) + '  ·  ' + esc(t('settings.storage')) + ': ' + Math.ceil(size / 1024) + ' KB</p>' +
          '<p class="note">' + esc(t('settings.legal')) + '</p></div>' + row('reset', t('settings.reset'), '')) +
        '</div>';
      Array.prototype.forEach.call(view.querySelectorAll('[data-set]'), function (b) { b.addEventListener('click', function () { action(b.getAttribute('data-set')); }); });
      setTimeout(function () { Nav.first(view, lastFocus ? '[data-set="' + lastFocus + '"]' : null); }, 0);
    }
  });
}(window, document));
