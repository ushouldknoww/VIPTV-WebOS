/* Shell, router, key dispatcher, toast and in-app dialogs.
   One keydown listener for the whole app: dialog → player → view → global defaults. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore, Nav = window.VIPTVNav, I18n = window.VIPTVI18n;
  var t = I18n.t, esc = Core.escapeHTML;
  var UI = { views: Object.create(null), stack: [], current: null, player: null, dialogs: [] };
  /* Top bar links per section. Settings are reachable only from the Home gear button. */
  var NAV = {
    live: ['home', 'favorites', 'guide', 'playlists'],
    movies: ['home', 'favorites', 'history', 'playlists'],
    series: ['home', 'favorites', 'history', 'playlists'],
    favorites: ['home', 'live', 'movies', 'series', 'history', 'guide', 'playlists'],
    history: ['home', 'live', 'movies', 'series', 'favorites', 'guide', 'playlists'],
    guide: ['home', 'live', 'movies', 'series', 'favorites', 'history', 'playlists'],
    playlists: ['home'], /* reached from Settings: like Settings, only Home */
    settings: ['home']
  };
  var clockTimer = 0;

  function $(id) { return document.getElementById(id); }
  UI.$ = $;

  /* ---------- Toast ---------- */
  UI.toast = function (message) {
    var el = $('toast');
    if (!el) return;
    el.textContent = String(message || '');
    el.className = 'toast toast-visible';
    clearTimeout(UI.toastTimer);
    UI.toastTimer = setTimeout(function () { el.className = 'toast'; }, 3200);
  };
  UI.error = function (error, prefixKey) {
    var k = Core.errorKey(error);
    UI.toast((prefixKey ? t(prefixKey) + ' ' : '') + t(k.key, k.vars));
  };

  /* ---------- Shell ---------- */
  function topClock() {
    var el = $('topClock');
    if (el) el.textContent = Core.clock(Date.now());
    clearTimeout(clockTimer);
    clockTimer = setTimeout(topClock, 60000 - (Date.now() % 60000) + 50);
  }
  UI.shell = function (viewId) {
    var root = $('app'), section = viewId === 'series-detail' ? 'series' : viewId === 'health' ? 'settings' : viewId;
    root.innerHTML = '<div class="shell">' +
      '<header class="topbar"><div class="brand">' + window.VIPTVLogo.word('logo-bar', 250) + '</div>' +
      '<nav class="topnav" data-nav-group="topnav">' + (NAV[section] || ['home']).map(function (id) {
        return '<button class="topnav-item focusable' + (id === section ? ' active' : '') + '" data-go="' + id + '">' + esc(t(id === 'history' ? 'nav.historyShort' : 'nav.' + id)) + '</button>';
      }).join('') + '</nav>' +
      '<div id="topClock" class="top-clock"></div></header>' +
      '<main id="view" class="view"></main><footer id="hints" class="hints"></footer></div>';
    Array.prototype.forEach.call(root.querySelectorAll('[data-go]'), function (b) {
      b.addEventListener('click', function () { UI.go(b.getAttribute('data-go'), null, { root: true }); });
    });
    topClock();
    return $('view');
  };
  /* Move mode (RED): the hint bar shows the move keys until the move is confirmed or cancelled. */
  UI.moveHints = function (on) {
    var el = $('hints');
    if (!el) return;
    el.className = 'hints' + (on ? ' is-moving' : '');
    UI.setHints(on ? [{ key: 'arrows', text: t('move.arrows') }, { key: 'ok', text: t('move.ok') }, { key: 'back', text: t('move.back') }] : (UI.current && UI.current.view.hints ? UI.current.view.hints() : []));
  };
  UI.setHints = function (hints) {
    var el = $('hints');
    if (!el) return;
    el.innerHTML = (hints || []).map(function (h) {
      return '<span class="hint"><i class="key key-' + h.key + '"></i>' + esc(h.text) + '</span>';
    }).join('');
  };

  /* ---------- Router ---------- */
  UI.register = function (id, view) { view.id = id; UI.views[id] = view; };
  UI.go = function (id, params, opts) {
    opts = opts || {};
    var view = UI.views[id];
    if (!view) return;
    if (UI.current && UI.current.view.leave) { try { UI.current.view.leave(); } catch (e) {} }
    if (opts.root) UI.stack = id === 'home' ? [] : [{ id: 'home', params: null }];
    else if (UI.current && !opts.replace && !opts.back) UI.stack.push({ id: UI.current.id, params: UI.current.params });
    UI.current = { id: id, params: params || null, view: view };
    if (window.VIPTVApp) window.VIPTVApp.onNavigate(id);
    UI.render();
  };
  UI.render = function () {
    var cur = UI.current;
    if (!cur) return;
    var container;
    if (cur.view.fullscreen) {
      $('app').innerHTML = '<main id="view" class="view view-full"></main>';
      container = $('view');
    } else container = UI.shell(cur.id);
    container.setAttribute('data-view', cur.id);
    cur.view.render(container, cur.params || {});
    UI.setHints(cur.view.hints ? cur.view.hints() : []);
    setTimeout(function () { if (UI.current === cur) Nav.ensure(); }, 0);
  };
  UI.refresh = function () { if (UI.current) { if (UI.current.view.leave) { try { UI.current.view.leave(true); } catch (e) {} } UI.render(); } };
  UI.back = function () {
    var cur = UI.current;
    if (cur && cur.view.onBack && cur.view.onBack()) return;
    if (UI.stack.length) { var prev = UI.stack.pop(); UI.go(prev.id, prev.params, { back: true }); return; }
    if (cur && cur.id !== 'home') { UI.go('home', null, { root: true }); return; }
    UI.confirm({ title: t('exit.title'), text: t('exit.text'), ok: t('exit.ok') }).then(function (yes) { if (yes) UI.exitApp(); });
  };
  UI.exitApp = function () {
    if (window.VIPTVStore) window.VIPTVStore.flush();
    try {
      if (window.webOS && window.webOS.platformBack) { window.webOS.platformBack(); return; }
      if (window.PalmSystem && window.PalmSystem.platformBack) { window.PalmSystem.platformBack(); return; }
    } catch (e) {}
    try { window.close(); } catch (e) {}
  };

  /* ---------- Dialogs ---------- */
  function closeDialog(d, value) {
    if (d.closed) return;
    d.closed = true;
    var i = UI.dialogs.indexOf(d);
    if (i >= 0) UI.dialogs.splice(i, 1);
    if (d.wrap.parentNode) d.wrap.parentNode.removeChild(d.wrap);
    if (d.previous && document.contains(d.previous)) Nav.focus(d.previous);
    else setTimeout(function () { Nav.ensure(); }, 0);
    d.resolve(value);
  }
  function buildDialog(spec, resolve) {
    var wrap = document.createElement('div');
    wrap.className = 'vp-dialog-wrap';
    var html = '<div class="vp-dialog' + (spec.wide ? ' vp-dialog-wide' : '') + '" role="dialog">';
    if (spec.title) html += '<h2>' + esc(spec.title) + '</h2>';
    if (spec.text) html += '<p class="vp-dialog-text">' + esc(spec.text).replace(/\n/g, '<br>') + '</p>';
    if (spec.html) html += spec.html;
    (spec.fields || []).forEach(function (f) {
      /* A password field can be shown in clear with the eye button inside its own row. */
      var reveal = f.type === 'password' && f.reveal;
      html += '<label class="field' + (reveal ? ' field-reveal' : '') + '"><span>' + esc(f.label || '') + '</span><input class="focusable" data-field="' + esc(f.id) + '" type="' + (f.type || 'text') + '"' +
        (f.maxlength ? ' maxlength="' + f.maxlength + '"' : '') + (f.inputmode ? ' inputmode="' + f.inputmode + '"' : '') +
        ' autocomplete="off" enterkeyhint="done" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(f.value || '') + '">' +
        (reveal ? '<button type="button" class="reveal-btn focusable" data-reveal="' + esc(f.id) + '" aria-label="' + esc(t('field.showPassword')) + '"><i class="reveal-ico"></i></button>' : '') + '</label>';
    });
    if (spec.list) html += '<div class="vp-pick" data-pick></div><div class="vp-pick-pos" data-pick-pos></div>';
    html += '<div class="dialog-buttons" data-nav-group="dialog-buttons">' + (spec.buttons || []).map(function (b, i) {
      return '<button class="btn focusable' + (b.primary ? ' btn-primary' : '') + (b.danger ? ' btn-danger' : '') + '" data-button="' + i + '">' + esc(b.label) + '</button>';
    }).join('') + '</div></div>';
    wrap.innerHTML = html;
    var d = { wrap: wrap, spec: spec, resolve: resolve, previous: document.activeElement, closed: false };
    d.values = function () {
      var out = {};
      Array.prototype.forEach.call(wrap.querySelectorAll('[data-field]'), function (el) { out[el.getAttribute('data-field')] = el.value; });
      return out;
    };
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-button]'), function (el) {
      el.addEventListener('click', function () {
        var b = spec.buttons[Number(el.getAttribute('data-button'))];
        var value = b.value === '@values' ? d.values() : b.value === '@selection' ? d.selection() : b.value;
        if (b.validate) { var problem = b.validate(value); if (problem) { UI.toast(problem); return; } }
        closeDialog(d, value);
      });
    });
    return d;
  }
  UI.dialog = function (spec) {
    return new Promise(function (resolve) {
      var d = buildDialog(spec, resolve);
      $('dialogHost').appendChild(d.wrap);
      UI.dialogs.push(d);
      if (spec.list) setupList(d);
      Array.prototype.forEach.call(d.wrap.querySelectorAll('[data-reveal]'), function (b) {
        b.addEventListener('click', function (e) {
          e.preventDefault();
          var input = d.wrap.querySelector('[data-field="' + b.getAttribute('data-reveal') + '"]'), shown = input.type === 'text';
          input.type = shown ? 'password' : 'text';
          b.classList.toggle('on', !shown);
          b.setAttribute('aria-label', t(shown ? 'field.showPassword' : 'field.hidePassword'));
        });
      });
      if (spec.onOpen) spec.onOpen({ el: d.wrap, close: function (v) { closeDialog(d, v); }, isOpen: function () { return !d.closed; } });
      setTimeout(function () {
        var target = spec.focus === 'field' ? d.wrap.querySelector('[data-field]') : spec.list ? d.wrap.querySelector('[data-pick] .pick-row.current') : null;
        if (!target) target = d.wrap.querySelector('.btn-primary') || d.wrap.querySelector('.focusable');
        Nav.focus(target);
      }, 0);
    });
  };
  UI.confirm = function (o) {
    return UI.dialog({ title: o.title, text: o.text, buttons: [{ label: o.ok || t('common.ok'), value: true, primary: !o.danger, danger: !!o.danger }, { label: o.cancel || t('common.cancel'), value: false }] })
      .then(function (v) { return v === true; });
  };
  UI.alert = function (o) { return UI.dialog({ title: o.title, text: o.text, buttons: [{ label: t('common.ok'), value: true, primary: true }] }); };
  UI.prompt = function (o) {
    return UI.dialog({ title: o.title, text: o.text, focus: 'field', fields: [{ id: 'value', label: o.label || '', type: o.type || 'text', value: o.value || '', placeholder: o.placeholder || '', maxlength: o.maxlength, inputmode: o.inputmode, reveal: o.reveal }],
      buttons: [{ label: o.ok || t('common.ok'), value: '@values', primary: true, validate: o.validate ? function (v) { return o.validate(v.value); } : null }, { label: t('common.cancel'), value: null }] })
      .then(function (v) { return v ? v.value : null; });
  };
  UI.form = function (o) {
    return UI.dialog({ title: o.title, text: o.text, focus: 'field', fields: o.fields, wide: o.wide,
      buttons: [{ label: o.ok || t('common.ok'), value: '@values', primary: true, validate: o.validate }, { label: t('common.cancel'), value: null }] });
  };
  /* List picker. options: [{value, label, detail}]; multi: checkboxes with OK. */
  UI.pick = function (o) {
    var buttons = o.multi ? [{ label: t('common.ok'), value: '@selection', primary: true }, { label: t('common.cancel'), value: null }] : [{ label: t('common.cancel'), value: null }];
    return UI.dialog({ title: o.title, text: o.text, list: { options: o.options, multi: !!o.multi, selected: o.selected }, buttons: buttons, wide: o.wide });
  };
  function setupList(d) {
    var spec = d.spec.list, options = spec.options || [], ROWS = 8, host = d.wrap.querySelector('[data-pick]'), pos = d.wrap.querySelector('[data-pick-pos]');
    var checked = Object.create(null), index = 0;
    if (spec.multi) (spec.selected || []).forEach(function (v) { checked[v] = true; });
    else options.forEach(function (o, i) { if (o.value === spec.selected) index = i; });
    d.selection = function () { return options.filter(function (o) { return checked[o.value]; }).map(function (o) { return o.value; }); };
    function paint(focus) {
      if (!options.length) { host.innerHTML = '<div class="empty">' + esc(t('common.empty')) + '</div>'; pos.textContent = ''; return; }
      index = Core.clamp(index, 0, options.length - 1);
      var start = Core.clamp(index - Math.floor(ROWS / 2), 0, Math.max(0, options.length - ROWS)), html = '';
      for (var i = start; i < Math.min(options.length, start + ROWS); i++) {
        var o = options[i], mark = spec.multi ? '<i class="check' + (checked[o.value] ? ' on' : '') + '"></i>' : (o.value === spec.selected ? '<i class="radio on"></i>' : '<i class="radio"></i>');
        html += '<button class="pick-row focusable' + (i === index ? ' current' : '') + '" data-i="' + i + '">' + mark + '<span class="pick-label">' + esc(o.label) + '</span>' + (o.detail ? '<small>' + esc(o.detail) + '</small>' : '') + '</button>';
      }
      host.innerHTML = html;
      pos.textContent = options.length > ROWS ? (index + 1) + ' / ' + options.length : '';
      Array.prototype.forEach.call(host.querySelectorAll('[data-i]'), function (b) {
        b.addEventListener('click', function () { index = Number(b.getAttribute('data-i')); choose(); });
        b.addEventListener('focus', function () { index = Number(b.getAttribute('data-i')); });
      });
      if (focus) Nav.focus(host.querySelector('.pick-row.current'));
    }
    function choose() {
      var o = options[index];
      if (!o) return;
      if (spec.multi) { checked[o.value] = !checked[o.value]; paint(true); }
      else closeDialog(d, o.value);
    }
    d.onKey = function (name) {
      var a = document.activeElement;
      if (!a || !a.classList.contains('pick-row')) return false;
      if (name === 'up' && index > 0) { index--; paint(true); return true; }
      if (name === 'down' && index < options.length - 1) { index++; paint(true); return true; }
      if (name === 'chup') { index = Math.max(0, index - ROWS); paint(true); return true; }
      if (name === 'chdown') { index = Math.min(options.length - 1, index + ROWS); paint(true); return true; }
      if (name === 'up' || name === 'left') return true;
      if (name === 'enter') { choose(); return true; }
      return false;
    };
    paint(false);
  }
  UI.dialogOpen = function () { return UI.dialogs.length > 0; };
  UI.closeDialogs = function () { UI.dialogs.slice().forEach(function (d) { closeDialog(d, null); }); };

  /* Busy overlay for long operations (decryption, playlist download). */
  UI.busy = function (text) {
    var el = $('busy');
    if (!text) { if (el) el.className = 'busy'; return; }
    if (el) { el.querySelector('span').textContent = text; el.className = 'busy busy-visible'; }
  };

  /* ---------- Keyboard ---------- */
  function onKey(e) {
    var name = Core.keyName(e);
    if (!name) return;
    var active = document.activeElement;
    var isField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    /* OK/Enter in a dialog field (also the Enter key of the TV keyboard): go to the next field, or to
       the main button after the last one; leaving the field closes the TV keyboard. */
    if (isField && name === 'enter' && UI.dialogs.length && Nav.inLayer(active)) { nextField(active); e.preventDefault(); e.stopPropagation(); return; }
    if (isField && (name === 'backspace' || name === 'digit' || name === 'enter' || ((name === 'left' || name === 'right') && Nav.fieldKeeps(active, name)))) return;
    if (!active || active === document.body || !Nav.inLayer(active)) { if (name !== 'back' && Nav.ensure()) { e.preventDefault(); return; } }
    var handled = false;
    if (UI.dialogs.length) {
      var d = UI.dialogs[UI.dialogs.length - 1];
      if (d.onKey && d.onKey(name, e)) handled = true;
      else if (name === 'back') { closeDialog(d, d.spec.list && d.spec.list.multi ? null : (d.spec.buttons && d.spec.buttons.length === 1 && !d.spec.list ? d.spec.buttons[0].value : null)); handled = true; }
      else if (['up', 'down', 'left', 'right'].indexOf(name) >= 0) { Nav.move(name); handled = true; }
      else if (name === 'enter') { handled = clickNonButton(active); }
      else handled = true; /* dialogs are modal: no other key reaches the page */
    } else if (UI.player && UI.player.isOpen()) {
      handled = UI.player.onKey(name, e);
    } else {
      var view = UI.current && UI.current.view;
      if (view && view.onKey) handled = !!view.onKey(name, e);
      if (!handled) {
        if (name === 'back') { UI.back(); handled = true; }
        else if (['up', 'down', 'left', 'right'].indexOf(name) >= 0) { Nav.move(name); handled = true; }
        else if (name === 'enter') handled = clickNonButton(active);
      }
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }
  function nextField(field) {
    var layer = Nav.layer(), fields = Array.prototype.slice.call(layer.querySelectorAll('input:not([disabled]):not([type="hidden"]), textarea:not([disabled])'));
    var next = fields[fields.indexOf(field) + 1];
    try { field.blur(); } catch (_) {}
    if (!next || !Nav.focus(next)) focusOutsideFields(layer);
  }
  /* Focus for when a field is left without a new target: the main button, else the first
     element that is not a field (so the TV keyboard does not open again). */
  function focusOutsideFields(layer) {
    layer = layer || Nav.layer();
    if (!layer) return;
    var primary = layer.querySelector('.btn-primary');
    if (primary && Nav.focus(primary)) return;
    var list = Nav.candidates(layer).filter(function (el) { return el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA'; });
    if (list.length) Nav.focus(list[0]);
  }
  UI.focusOutsideFields = focusOutsideFields;
  /* Magic Remote: a click anywhere outside the text field being typed in (also on the dark area
     around a dialog) leaves the field, which closes the TV keyboard. */
  document.addEventListener('mousedown', function (e) {
    var a = document.activeElement;
    if (!a || (a.tagName !== 'INPUT' && a.tagName !== 'TEXTAREA')) return;
    var target = e.target, label = target && target.closest ? target.closest('label') : null;
    if (target === a || (label && label.contains(a))) return;
    try { a.blur(); } catch (_) {}
    var hit = target && target.closest ? target.closest('.focusable, input, textarea, button') : null;
    if (!hit || !Nav.inLayer(hit)) { e.preventDefault(); focusOutsideFields(); return; }
    /* A button pressed while typing (e.g. Next in the playlist form): the TV keyboard closes at this
       moment and the page can move under the pointer, so the click that follows may never arrive.
       The button is pressed now; the real click, if it comes, is ignored. */
    if (hit.tagName === 'BUTTON') {
      e.preventDefault();
      pressedWhileTyping = { el: hit, until: Date.now() + 1000 };
      setTimeout(function () { if (document.contains(hit)) { Nav.focus(hit); hit.click(); } }, 0);
    }
  }, true);
  var pressedWhileTyping = null;
  document.addEventListener('click', function (e) {
    var p = pressedWhileTyping;
    if (!p || !e.isTrusted) return;
    pressedWhileTyping = null;
    if (Date.now() < p.until) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  function clickNonButton(el) {
    if (el && el.tagName !== 'BUTTON' && el.classList && el.classList.contains('focusable')) { el.click(); return true; }
    return false;
  }
  window.addEventListener('keydown', onKey, true);
  /* Broken logos/posters: remove the image and keep the fallback (no inline handlers: CSP). */
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'IMG' || !el.classList.contains('img-fallback')) return;
    /* data-alt: a second picture to try (e.g. the series backdrop for an episode still). */
    var alt = el.getAttribute('data-alt');
    if (alt) { el.removeAttribute('data-alt'); el.src = alt; return; }
    if (el.parentNode) el.parentNode.removeChild(el);
  }, true);
  /* Safety net: if focus is ever lost (element removed by a re-render), restore it. */
  setInterval(function () {
    var a = document.activeElement;
    if ((!a || a === document.body) && !document.hidden) Nav.ensure();
  }, 1000);

  window.VIPTVUI = UI;
}(window, document));
