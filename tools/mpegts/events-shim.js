/* EventEmitter used by the VIPTV build of mpegts.js (see build.sh). */
/* Minimal EventEmitter (the subset mpegts.js uses), replacing the npm "events" package. */
function EventEmitter() { this._events = Object.create(null); }
EventEmitter.prototype.addListener = EventEmitter.prototype.on = function (type, fn) {
  (this._events[type] || (this._events[type] = [])).push(fn); return this;
};
EventEmitter.prototype.once = function (type, fn) {
  var self = this;
  function wrap() { self.removeListener(type, wrap); fn.apply(this, arguments); }
  wrap.listener = fn; return this.on(type, wrap);
};
EventEmitter.prototype.removeListener = EventEmitter.prototype.off = function (type, fn) {
  var list = this._events[type];
  if (!list) return this;
  for (var i = list.length - 1; i >= 0; i--) if (list[i] === fn || list[i].listener === fn) { list.splice(i, 1); break; }
  if (!list.length) delete this._events[type];
  return this;
};
EventEmitter.prototype.removeAllListeners = function (type) {
  if (type === undefined) this._events = Object.create(null); else delete this._events[type];
  return this;
};
EventEmitter.prototype.emit = function (type) {
  var list = this._events[type];
  if (!list || !list.length) return false;
  var args = Array.prototype.slice.call(arguments, 1);
  list.slice().forEach(function (fn) { fn.apply(this, args); }, this);
  return true;
};
EventEmitter.prototype.listenerCount = function (type) { var l = this._events[type]; return l ? l.length : 0; };
EventEmitter.EventEmitter = EventEmitter;
export default EventEmitter;
export { EventEmitter };
