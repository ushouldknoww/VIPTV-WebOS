#!/bin/sh
# Rebuilds apps/webos/app/js/vendor/mpegts.min.js (ES5, for webOS 4 / Chromium 53).
# Requires: git, node, esbuild and typescript (npm i -g esbuild typescript, or NODE_PATH pointing to them).
# Usage: sh tools/mpegts/build.sh [commit]   (default: 34dd0d3, the version shipped)
set -e
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); WORK=$(mktemp -d)
git clone --quiet https://github.com/xqq/mpegts.js "$WORK/mpegts.js"
git -C "$WORK/mpegts.js" checkout --quiet "${1:-34dd0d3}"
cp -r "$WORK/mpegts.js/src" "$WORK/src"; cp "$HERE/events-shim.js" "$HERE/downlevel.js" "$WORK/"
cd "$WORK"
# No Web Workers (CSP worker-src 'none'), no es6-promise polyfill (Promise exists on webOS 4).
printf "export default function work() { throw new Error('Workers are disabled in this build'); }\n" > src/utils/webworkify-webpack.js
sed -i "s/work(require.resolve('.\/player-engine-worker'), {all: true})/work()/" src/player/player-engine-dedicated-thread.ts
sed -i "s/work(require.resolve('.\/transmuxing-worker'))/work()/" src/core/transmuxer.js
sed -i "s/require('es6-promise').polyfill();//" src/utils/polyfill.js
esbuild src/index.js --bundle --format=iife --global-name=mpegts --target=es2017 --alias:events=./events-shim.js --define:__VERSION__='"1.8.2"' --outfile=stage1.js --log-level=warning
node downlevel.js
esbuild stage2.js --minify --target=es5 --outfile=mpegts.min.js --log-level=warning
{ printf '/*! mpegts.js 1.8.2 (https://github.com/xqq/mpegts.js, commit %s) | Apache License 2.0 | Copyright (C) 2016 Bilibili and the mpegts.js authors (zheng qian, magicxqq and others). See js/vendor/LICENSE-mpegts.txt.\n   VIPTV build: bundled with esbuild, converted to ES5 with TypeScript, minified; Web Workers removed\n   (CSP worker-src none), npm "events" replaced by a small EventEmitter, es6-promise polyfill removed. */\n' "$(git -C mpegts.js rev-parse --short HEAD)"; cat mpegts.min.js; } > "$ROOT/apps/webos/app/js/vendor/mpegts.min.js"
cp mpegts.js/LICENSE "$ROOT/apps/webos/app/js/vendor/LICENSE-mpegts.txt"
echo "Built $ROOT/apps/webos/app/js/vendor/mpegts.min.js"
