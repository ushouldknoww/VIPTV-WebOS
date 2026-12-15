/* webOS 4.0 compatibility check (Chromium 53 web engine).
   - JavaScript: strict ES5 syntax parse with acorn when available (npm i --no-save acorn),
     plus a deny-list of library APIs that Chromium 53 does not have.
   - CSS: deny-list of properties/values unsupported by Chromium 53.
   - appinfo.json: resolution and required fields.
   Run: node tests/compat-check.js */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const app = path.join(__dirname, '../apps/webos/app');
let acorn = null;
for (const candidate of ['acorn', process.env.ACORN_PATH, '/opt/node-tools/node_modules/acorn', '/opt/npm-tools/node_modules/acorn']) {
  if (!candidate) continue;
  try { acorn = require(candidate); break; } catch (_) {}
}
function walk(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(path.join(dir, d.name), ext) : (d.name.endsWith(ext) ? [path.join(dir, d.name)] : []));
}
const problems = [];
const JS_DENY = [
  [/\bURLSearchParams\b|\.searchParams\b/, 'URLSearchParams.sort/searchParams (use manual parsing)'],
  [/\.pad(Start|End)\(/, 'String.padStart/padEnd (Chromium 57)'],
  [/Object\.(values|entries|fromEntries)\(/, 'Object.values/entries/fromEntries (Chromium 54+)'],
  [/\.finally\(/, 'Promise.prototype.finally (Chromium 63)'],
  [/\.(flat|flatMap)\(/, 'Array.flat/flatMap (Chromium 69)'],
  [/scrollIntoView\(/, 'scrollIntoView options (Chromium 61): use Core.ensureVisible'],
  [/\.(append|prepend|before|after|replaceWith)\(/, 'ChildNode/ParentNode convenience methods (Chromium 54)'],
  [/\b(IntersectionObserver|ResizeObserver|queueMicrotask|structuredClone|globalThis|BigInt)\b/, 'API newer than Chromium 53'],
  [/Promise\.(allSettled|any)\(|\.replaceAll\(|\.matchAll\(|\.at\(-?\d/, 'ES2019+ library method'],
  [/toggleAttribute\(|preventScroll|navigator\.clipboard|DecompressionStream/, 'API newer than Chromium 53'],
  [/(^|[^.\w])AbortController\b/, 'AbortController must be feature-detected (window.AbortController)']
];
const CSS_DENY = [
  [/(^|[;{\s])(row-|column-)?gap\s*:/, 'flex/grid gap (Chromium 84)'],
  [/display\s*:\s*(inline-)?grid/, 'CSS grid (Chromium 57)'],
  [/(^|[;{\s])inset\s*:/, 'inset (Chromium 87)'],
  [/place-(items|content|self)\s*:/, 'place-* (Chromium 59)'],
  [/aspect-ratio\s*:/, 'aspect-ratio (Chromium 88)'],
  [/:\s*[^;{}]*\b(clamp|min|max)\(/, 'min()/max()/clamp() (Chromium 79)'],
  [/:focus-visible|:is\(|:where\(|:has\(/, 'selector newer than Chromium 53'],
  [/position\s*:\s*sticky/, 'position: sticky (Chromium 56)'],
  [/backdrop-filter|@container|color-mix\(|\benv\(/, 'CSS newer than Chromium 53']
];

for (const file of walk(path.join(app, 'js'), '.js')) {
  const rel = path.relative(app, file), src = fs.readFileSync(file, 'utf8');
  if (acorn) {
    try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); }
    catch (e) { problems.push(rel + ': not ES5 — ' + e.message); }
  } else if (/=>|`|\b(let|const|class)\s|\.\.\.[\w[]|\basync\s+function|\bawait\s/.test(src)) problems.push(rel + ': ES2015+ syntax detected');
  /* Third-party bundles (js/vendor) are checked for ES5 syntax only: their newer APIs are
     feature-detected by the library itself (e.g. AbortController, ManagedMediaSource). */
  if (rel.split(path.sep)[1] === 'vendor') continue;
  const code = src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  code.split('\n').forEach((line, i) => {
    for (const [re, why] of JS_DENY) if (re.test(line)) problems.push(rel + ':' + (i + 1) + ': ' + why);
  });
  if (/\son[a-z]+\s*=\s*["']/.test(src.replace(/\/\*[\s\S]*?\*\//g, ''))) problems.push(rel + ': inline event handler attribute (blocked by CSP)');
}
for (const file of walk(path.join(app, 'css'), '.css')) {
  const rel = path.relative(app, file), src = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  src.split('\n').forEach((line, i) => {
    const clean = line.replace(/url\([^)]*\)/g, 'url()');
    for (const [re, why] of CSS_DENY) if (re.test(clean)) problems.push(rel + ':' + (i + 1) + ': ' + why);
  });
}
const info = JSON.parse(fs.readFileSync(path.join(app, 'appinfo.json'), 'utf8'));
if (info.resolution !== '1920x1080') problems.push('appinfo.json: resolution must be 1920x1080');
['id', 'version', 'vendor', 'type', 'main', 'title', 'icon', 'largeIcon'].forEach((k) => { if (!info[k]) problems.push('appinfo.json: missing ' + k); });
/* LG Content Store: every app declares its Luna API permissions; VIPTV calls none, so an empty list. */
if (!Array.isArray(info.requiredACG)) problems.push('appinfo.json: requiredACG must be an array (empty if no Luna API is used)');
/* Single version source: boot.js (Boot.VERSION / Boot.APP_ID) must match appinfo.json. */
const boot = fs.readFileSync(path.join(app, 'js/boot.js'), 'utf8');
const bv = /VERSION:\s*'([^']+)'/.exec(boot), bid = /APP_ID:\s*'([^']+)'/.exec(boot);
if (!bv || bv[1] !== info.version) problems.push('boot.js VERSION (' + (bv && bv[1]) + ') differs from appinfo.json version (' + info.version + ')');
if (!bid || bid[1] !== info.id) problems.push('boot.js APP_ID differs from appinfo.json id');
const html = fs.readFileSync(path.join(app, 'index.html'), 'utf8');
/* The webOS 4 launcher draws each icon on a tile of appinfo.json "iconColor": it must be the icon's
   own background (top-left pixel), otherwise a coloured frame shows around the icon. */
function pngCorner(file) {
  const b = fs.readFileSync(file), zlib = require('zlib');
  let o = 8, ihdr = null, plte = null; const idat = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o), type = b.toString('ascii', o + 4, o + 8), data = b.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') ihdr = { depth: data[8], color: data[9] }; else if (type === 'PLTE') plte = data; else if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  if (!ihdr || ihdr.depth !== 8) return null;
  const raw = zlib.inflateSync(Buffer.concat(idat)); // first row, first pixel: no predictor left or above
  const px = raw.subarray(1, 5), hex = (r, g, bl) => '#' + [r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('');
  if (ihdr.color === 2 || ihdr.color === 6) return hex(px[0], px[1], px[2]);
  if (ihdr.color === 3 && plte) return hex(plte[px[0] * 3], plte[px[0] * 3 + 1], plte[px[0] * 3 + 2]);
  return null;
}
const iconColor = String(info.iconColor || '').toLowerCase(), corner = pngCorner(path.join(app, info.icon || 'icon.png'));
if (corner && iconColor !== corner) problems.push('appinfo.json: iconColor ' + iconColor + ' differs from the icon background ' + corner + ' (frame around the icon on webOS 4)');
/* On Chromium 53 (webOS 4.x) CSP 'self' does not match the file:// pages of installed apps: without
   file: every script and the stylesheet are blocked and the TV shows a black screen. */
const csp = (/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html) || [])[1] || '';
for (const d of ['default-src', 'script-src', 'style-src', 'font-src', 'img-src']) {
  const v = (new RegExp('(?:^|;)\\s*' + d + ' ([^;]*)').exec(csp) || [])[1];
  if (v !== undefined && /'self'/.test(v) && !/(^|\s)file:(\s|$)/.test(v)) problems.push("index.html: CSP " + d + " has 'self' without file: (black screen on webOS 4)");
}
for (const m of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|svg))"/g)) if (!fs.existsSync(path.join(app, m[1]))) problems.push('index.html: missing ' + m[1]);

if (problems.length) { console.error(problems.join('\n')); console.error('FAIL ' + problems.length + ' compatibility problems'); process.exitCode = 1; }
else console.log('PASS webOS 4.0 / Chromium 53 compatibility (' + (acorn ? 'strict ES5 parse with acorn' : 'pattern checks only; npm i --no-save acorn for a strict parse') + ')');
