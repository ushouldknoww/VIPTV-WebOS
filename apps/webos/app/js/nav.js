/* Focus management for the remote control (D-pad) and the Magic Remote pointer.
   - Spatial navigation restricted to the active layer (dialog > player > page).
   - Focus is never left on <body>: if lost, the first element of the layer is focused.
   - Text fields: Up/Down always leave the field; Left/Right leave it only at the
     start/end of the text. There are no native <select> elements in the app. */
(function (window, document) {
  'use strict';
  var Core = window.VIPTVCore;
  var SELECTOR = '.focusable:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled])';
  var Nav = { pointer: false };

  function visible(el) {
    if (!el || !el.getBoundingClientRect || el.closest('[hidden]')) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var s = window.getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  }
  Nav.layer = function () {
    var dialogs = document.querySelectorAll('#dialogHost .vp-dialog');
    if (dialogs.length) return dialogs[dialogs.length - 1];
    var player = document.getElementById('playerHost');
    if (player && player.getAttribute('aria-hidden') === 'false') return player;
    return document.getElementById('app');
  };
  Nav.candidates = function (root) {
    root = root || Nav.layer();
    if (!root) return [];
    return Array.prototype.slice.call(root.querySelectorAll(SELECTOR)).filter(visible);
  };
  Nav.focus = function (el) {
    if (!el) return false;
    try { el.focus(); } catch (_) { return false; }
    if (document.activeElement !== el) return false;
    /* A text field gets the caret at the end of its text, so Right leaves it at once. */
    if (el.tagName === 'INPUT' && typeof el.value === 'string') { try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) {} }
    Core.ensureVisible(el);
    return true;
  };
  Nav.first = function (root, preferred) {
    root = root || Nav.layer();
    if (!root) return false;
    if (preferred) {
      var p = typeof preferred === 'string' ? root.querySelector(preferred) : preferred;
      if (p && visible(p) && Nav.focus(p)) return true;
    }
    var list = Nav.candidates(root);
    return list.length ? Nav.focus(list[0]) : false;
  };
  Nav.inLayer = function (el) { var layer = Nav.layer(); return !!(el && layer && layer.contains(el)); };
  /* Called after every render and periodically: guarantees there is a focused element. */
  Nav.ensure = function (preferred) {
    var a = document.activeElement;
    if (a && a !== document.body && Nav.inLayer(a) && visible(a)) return true;
    return Nav.first(Nav.layer(), preferred);
  };

  function score(a, b, direction) {
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
    var dx = bx - ax, dy = by - ay, primary, secondary, overlap;
    if (direction === 'left' || direction === 'right') {
      primary = direction === 'left' ? a.left - b.right : b.left - a.right;
      if (direction === 'left' ? dx >= -1 : dx <= 1) return Infinity;
      overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      secondary = overlap > 0 ? 0 : Math.abs(dy);
    } else {
      primary = direction === 'up' ? a.top - b.bottom : b.top - a.bottom;
      if (direction === 'up' ? dy >= -1 : dy <= 1) return Infinity;
      overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      secondary = overlap > 0 ? 0 : Math.abs(dx);
    }
    return Math.max(0, primary) + secondary * 3;
  }
  Nav.move = function (direction, root) {
    root = root || Nav.layer();
    var from = document.activeElement;
    if (!from || from === document.body || !root.contains(from)) return Nav.first(root);
    var a = from.getBoundingClientRect(), best = null, bestScore = Infinity;
    var group = from.closest('[data-nav-group]');
    var list = Nav.candidates(root);
    /* Elements in the same group (e.g. a row of buttons) are preferred along the group axis. */
    list.forEach(function (el) {
      if (el === from) return;
      var n = score(a, el.getBoundingClientRect(), direction);
      if (group && el.closest('[data-nav-group]') === group) n *= 0.9;
      if (n < bestScore) { bestScore = n; best = el; }
    });
    if (!best) return false;
    return Nav.focus(best);
  };

  /* Text field policy. Returns true when the key must be handled by the field itself. */
  Nav.fieldKeeps = function (el, name) {
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    if (['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].indexOf(type) >= 0) return false;
    if (name === 'up' || name === 'down') return false;
    if (name !== 'left' && name !== 'right') return true;
    var start = null, end = null, len = String(el.value || '').length;
    try { start = el.selectionStart; end = el.selectionEnd; } catch (_) {}
    if (start == null) return false; /* number/email inputs do not expose the caret */
    if (name === 'left') return !(start === 0 && end === 0);
    return !(start === len && end === len);
  };

  /* Magic Remote: hovering an element focuses it, so pointer and focus ring agree. */
  document.addEventListener('mouseover', function (e) {
    if (!Nav.pointer) return;
    var t = e.target && e.target.closest ? e.target.closest(SELECTOR) : null;
    if (t && Nav.inLayer(t) && document.activeElement !== t && t.tagName !== 'INPUT') { try { t.focus(); } catch (_) {} }
  }, false);
  document.addEventListener('mousemove', function () { Nav.pointer = true; }, false);
  document.addEventListener('keydown', function () { Nav.pointer = false; }, true);
  document.addEventListener('cursorStateChange', function (e) { Nav.pointer = !!(e && e.detail && e.detail.visibility); }, false);

  window.VIPTVNav = Nav;
}(window, document));
