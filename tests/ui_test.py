"""Interface features in Chromium with a scriptable <video> (duration and playhead set by the test):
home mosaic, password eye, search above the categories, series page (season tabs, episode cards),
progress bar with cursor, decoder errors, "Up next", Continue watching, WATCHED marks.
Requirements: pip install playwright && playwright install chromium.
Run: python tests/ui_test.py"""
import json, os, pathlib, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

# Windows consoles default to a legacy code page that cannot print '−' or '›'.
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

APP = pathlib.Path(__file__).resolve().parents[1] / 'apps' / 'webos' / 'app'
NOW = int(time.time())
KEYS = {'red': 403, 'green': 404, 'yellow': 405, 'blue': 406, 'back': 461, 'info': 457}

UPNEXT_SHOWN = "(function(){var e=document.getElementById('upNext'); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;})()"

FAKE_VIDEO = r"""
/* Scriptable <video>: the real element with the media properties replaced, so the test can move
   the playhead and choose the duration (600 s films and episodes, 7200 s for 40xx, live without
   end) and the streams the TV "cannot decode" (77 and 78: MEDIA_ERR_DECODE). */
(function () {
  var make = Document.prototype.createElement;
  window.__loads = []; window.__seeks = [];
  Document.prototype.createElement = function (tag) {
    var el = make.apply(this, arguments);
    if (String(tag).toLowerCase() !== 'video') return el;
    var st = { t: 0, d: NaN, paused: true, src: '', timer: 0, err: null };
    function fire(n) { el.dispatchEvent(new Event(n)); }
    function def(name, get, set) { Object.defineProperty(el, name, { configurable: true, get: get, set: set }); }
    def('src', function () { return st.src; }, function (u) {
      st.src = u; clearInterval(st.timer);
      if (!u || /^blob:/.test(u)) return;
      __loads.push(u);
      setTimeout(function () {
        if (st.src !== u) return;
        if (/\/7[78]\.[a-z0-9]+$/.test(u)) { st.err = { code: 3 }; fire('error'); return; }
        st.d = /\/live\//.test(u) ? Infinity : /\/40\d\d\./.test(u) ? 7200 : 600;
        fire('loadedmetadata'); fire('durationchange'); fire('canplay');
        if (!st.paused) fire('playing');
        st.timer = setInterval(function () { if (st.src !== u) return clearInterval(st.timer); if (!st.paused) { st.t += 0.25; fire('timeupdate'); } }, 250);
      }, 150);
    });
    def('currentTime', function () { return st.t; }, function (v) { st.t = v; __seeks.push(v); fire('seeking'); fire('seeked'); fire('timeupdate'); });
    def('duration', function () { return st.d; });
    def('paused', function () { return st.paused; });
    def('seeking', function () { return false; });
    def('error', function () { return st.err; });
    def('readyState', function () { return st.d > 0 ? 4 : 0; });
    def('videoWidth', function () { return st.d > 0 ? 1920 : 0; });
    def('videoHeight', function () { return st.d > 0 ? 1080 : 0; });
    def('buffered', function () { var ok = st.d > 0; return { length: ok ? 1 : 0, start: function () { return 0; }, end: function () { return Math.min(st.d, st.t + 5); } }; });
    el.play = function () { st.paused = false; fire('play'); if (st.d > 0) fire('playing'); return Promise.resolve(); };
    el.pause = function () { st.paused = true; fire('pause'); };
    el.load = function () {};
    el.removeAttribute = function (n) { if (n === 'src') { st.src = ''; clearInterval(st.timer); return; } return Element.prototype.removeAttribute.call(el, n); };
    return el;
  };
}());
"""


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, status, body, mime='application/json'):
        body = json.dumps(body).encode() if isinstance(body, (dict, list)) else body.encode()
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == '/subs.srt':
            return self.send(200, '1\n00:00:01,000 --> 00:00:02,000\nCiao\n', 'text/plain')
        if u.path != '/player_api.php':
            return self.send(404, {})
        a = q.get('action', '')
        data = {
            '': {'user_info': {'auth': 1, 'status': 'Active', 'exp_date': str(NOW + 10 * 86400), 'allowed_output_formats': ['ts', 'm3u8']}, 'server_info': {'timestamp_now': NOW}},
            'get_live_categories': [{'category_id': '1', 'category_name': 'Notizie'}],
            'get_live_streams': [{'stream_id': 100 + i, 'num': i, 'name': 'Canale %d' % i, 'category_id': '1'} for i in (1, 2, 3)],
            'get_short_epg': {'epg_listings': []},
            'get_vod_categories': [{'category_id': '10', 'category_name': 'Film'}],
            'get_vod_streams': [{'stream_id': i, 'name': 'Film %02d' % i, 'category_id': '10', 'container_extension': 'mkv'} for i in range(1, 4)],
            'get_vod_info': {'info': {'plot': 'Trama', 'duration': '01:52:00'}},
            'get_series_categories': [{'category_id': '20', 'category_name': 'Serie'}], 'get_series': [{'series_id': 300, 'name': 'Show', 'category_id': '20'}],
            'get_series_info': {'info': {}, 'episodes': {'1': [{'id': '50%02d' % n, 'title': 'Puntata %d' % n, 'episode_num': n, 'container_extension': 'mkv', 'info': {}} for n in range(1, 11)]}} if q.get('series_id') == '303' else
            {'info': {}, 'episodes': {str(n): [{'id': '9%02d1' % n, 'title': 'S%d E1' % n, 'episode_num': 1, 'container_extension': 'mkv', 'info': {}}] for n in range(1, 13)}} if q.get('series_id') == '301' else {'info': {}, 'episodes': {'1': [{'id': '4001', 'title': 'Primo film', 'episode_num': 1, 'container_extension': 'mkv', 'info': {}}, {'id': '4002', 'title': 'Secondo film', 'episode_num': 2, 'container_extension': 'mkv', 'info': {}}]}} if q.get('series_id') == '302' else {'info': {'plot': 'Trama della serie', 'genre': 'Drama'}, 'episodes': {
                '1': [{'id': '3001', 'title': 'Pilot', 'episode_num': 1, 'container_extension': 'mkv', 'info': {'plot': 'Primo', 'duration_secs': 2700}},
                      {'id': '3002', 'title': 'Second', 'episode_num': 2, 'container_extension': 'mkv', 'info': {}}],
                '2': [{'id': '3101', 'title': 'Ritorno', 'episode_num': 1, 'container_extension': 'mkv', 'info': {}}]}},
        }.get(a)
        return self.send(200 if data is not None else 404, data if data is not None else {})


server = ThreadingHTTPServer(('127.0.0.1', 0), Fake)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d' % server.server_port
passed = 0


def ok(name):
    global passed
    passed += 1
    print('PASS', name)


with sync_playwright() as p:
    browser = p.chromium.launch(args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1920, 'height': 1080}, bypass_csp=True)
    page.add_init_script(FAKE_VIDEO)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)

    def clear():
        page.evaluate('__loads.length = 0; __seeks.length = 0')

    def key(name, wait=150):
        if name in KEYS:
            page.evaluate("(c)=>{const e=new KeyboardEvent('keydown',{bubbles:true,cancelable:true});Object.defineProperty(e,'keyCode',{get:()=>c});(document.activeElement||document.body).dispatchEvent(e);}", KEYS[name])
        else:
            page.keyboard.press(name)
        page.wait_for_timeout(wait)

    def focused():
        return page.evaluate("document.activeElement ? document.activeElement.textContent : ''")

    def view():
        return page.evaluate('VIPTVUI.current && VIPTVUI.current.id')

    def wait_for(js, timeout=8000):
        page.wait_for_function(js, timeout=timeout)

    page.goto((APP / 'index.html').as_uri())
    page.evaluate("localStorage.clear(); VIPTVStore.reset()")
    page.reload()
    page.wait_for_timeout(900)
    page.evaluate("window.mpegts = null")  # MPEG-TS through MSE has its own end-to-end checks
    key('back', 400)
    assert view() == 'home', view()

    page.evaluate("VIPTVUI.go('playlists')")
    page.wait_for_timeout(300)
    key('Enter', 300)
    key('Enter', 300)  # Xtream (first option)
    page.fill('[data-field="name"]', 'Prova')
    page.fill('[data-field="url"]', BASE + '/get.php?username=u&password=p')
    for _ in range(12):
        if page.query_selector('.vp-dialog') is None or view() == 'home':
            break
        page.evaluate("var b=document.querySelector('.vp-dialog .btn-primary'); if (b) b.focus()")
        key('Enter', 400)
    wait_for("VIPTVUI.current.id==='home' && !VIPTVApp.demo", 10000)
    ok('Xtream provider added and connected')

    bg = page.evaluate("""Promise.all(['movies', 'series'].map(function (id) {
      var img = getComputedStyle(document.querySelector('[data-home=' + id + ']')).backgroundImage;
      var m = /url\\("?([^")]+)"?\\)/.exec(img);
      return new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i.naturalWidth); }; i.onerror = function () { ok(0); }; i.src = m ? m[1] : ''; });
    }))""")
    assert bg == [1280, 1280], bg
    ok('Home: photo mosaic behind the Film and Serie TV tiles (img/home-mosaic.jpg, 1280×720)')

    # ---------- Forms: Done on the keyboard closes it and the focus stays; emoji picker ----------
    clear()
    page.evaluate("void VIPTVUI.prompt({ title: 'Nome', value: 'Casa', maxlength: 80, emoji: true })")
    page.wait_for_timeout(300)
    assert page.evaluate("document.activeElement.getAttribute('data-field')") == 'value'
    key('Enter', 200)
    assert 'btn-primary' in page.evaluate("document.activeElement.className"), 'webOS: OK in the only field goes to the main button'
    page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
    page.wait_for_timeout(300)
    page.evaluate("void VIPTVUI.prompt({ title: 'Password', type: 'password', value: 'segreta', reveal: true })")
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('[data-field=value]').type") == 'password'
    key('ArrowRight', 150)  # caret at the end: Right reaches the eye button inside the field
    assert 'reveal-btn' in page.evaluate("document.activeElement.className")
    box = page.evaluate("(function(){var i=document.querySelector('[data-field=value]').getBoundingClientRect(), b=document.activeElement.getBoundingClientRect(); return [b.left>=i.left, b.right<=i.right, b.top>=i.top, b.bottom<=i.bottom];})()")
    assert box == [True, True, True, True], box
    key('Enter', 200)
    assert page.evaluate("document.querySelector('[data-field=value]').type") == 'text' and 'on' in page.evaluate("document.activeElement.className")
    key('Enter', 200)
    assert page.evaluate("document.querySelector('[data-field=value]').type") == 'password'
    page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
    page.wait_for_timeout(300)
    ok('Forms: OK in the last field goes to the main button; eye button inside the password field shows and hides it')

    # ---------- Search at the top of the categories ----------
    page.evaluate("VIPTVUI.go('movies')")
    wait_for("document.querySelectorAll('#catList [data-ci]').length >= 1")
    assert page.evaluate("!!document.querySelector('.col-cats > #catSearch') && document.querySelector('.col-cats').firstElementChild.id === 'catSearch'")
    page.evaluate("document.querySelector('#catList [data-ci=\"0\"]').focus()")
    key('ArrowUp', 200)
    assert page.evaluate("document.activeElement.id") == 'catSearch'
    key('ArrowDown', 200)
    assert page.evaluate("document.activeElement.getAttribute('data-ci')") == '0'
    ok('Movies: search field at the top left above the categories; Up from the first category reaches it, Down goes back')

    # ---------- Series: season tabs and episode cards ----------
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 300, name: 'Show', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 2")
    assert 'Pilot' in focused() and '45 min' in focused() and 'Primo' in focused(), focused()
    assert page.inner_text('#seriesPlot') == 'Trama della serie' and 'Drama' in page.inner_text('#seriesMeta')
    key('ArrowRight', 150)
    assert 'Second' in focused()
    key('ArrowUp', 150)
    assert 'season-tab' in page.evaluate("document.activeElement.className")
    key('ArrowRight', 300)
    assert page.evaluate("document.querySelectorAll('#episodeList .ep-card').length") == 1 and 'Ritorno' in page.inner_text('#episodeList')
    key('ArrowDown', 200)
    assert 'Ritorno' in focused()
    ok('Series: header with plot and genre, season tabs (Left/Right change season), episode cards with duration and plot')

    # ---------- Player: progress bar moved with Left/Right, jump when the keys stop ----------
    clear()
    page.evaluate("void VIPTVApp.play({stream_id:2, name:'Film 02', container_extension:'mkv', category_id:'10'}, 'movies')")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    page.wait_for_timeout(600)
    key('back', 300)  # hide the OSD
    start = page.evaluate("VIPTVPlayerUI.engine.video.currentTime")
    for _ in range(3):
        key('ArrowRight', 120)
    assert page.evaluate("document.activeElement.id") == 'osdSeek' and page.inner_text('#osdBubble') != ''
    assert not page.evaluate('__seeks'), 'no jump while the keys are moving'
    page.wait_for_timeout(1500)
    seeks = page.evaluate('__seeks')
    assert seeks and abs(seeks[-1] - (start + 30)) < 2, (seeks, start)
    for _ in range(2):
        key('ArrowLeft', 120)
    key('back', 200)  # BACK cancels the move
    page.wait_for_timeout(1400)
    assert len(page.evaluate('__seeks')) == len(seeks), 'cancelled move does not jump'
    key('back', 200); key('back', 400)
    ok('Player: Left/Right move the cursor on the progress bar (+30 s here), the jump happens when the keys stop; BACK cancels')

    # ---------- A film the device cannot decode ----------
    page.evaluate("void VIPTVApp.play({stream_id:77, name:'Film 4K', container_extension:'mkv', category_id:'10'}, 'movies')")
    wait_for("/decode/.test(document.getElementById('playerMsg').textContent)", 8000)
    msg = page.inner_text('#playerMsg')
    assert 'cannot decode' in msg, msg
    key('back', 200); key('back', 400)
    ok('A film the TV cannot decode (MEDIA_ERR_DECODE): decoder message; no endless retry')

    # ---------- A live channel the device cannot decode ----------
    clear()
    page.evaluate("void VIPTVApp.play({stream_id:78, name:'Canale UHD', category_id:'1'}, 'live')")
    wait_for("/decode/.test(document.getElementById('playerMsg').textContent)", 12000)
    page.wait_for_timeout(6000)
    n = len(page.evaluate('__loads'))
    assert page.evaluate("VIPTVPlayerUI.engine.finished") and n <= 3, n
    assert 'cannot decode' in page.inner_text('#playerMsg')
    key('back', 200); key('back', 400)
    ok('A live channel the device cannot decode stops with the decoder message instead of reconnecting for ever')

    # ---------- Series with many seasons: the tabs scroll ----------
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 301, name: 'Lunga', category_id: '20' } })")
    wait_for("document.querySelectorAll('#seasonList .season-tab').length === 12")
    key('ArrowUp', 150)
    for _ in range(11):
        key('ArrowRight', 60)
    page.wait_for_timeout(200)
    vis = page.evaluate("(function(){var h=document.getElementById('seasonList').getBoundingClientRect(), a=document.querySelector('#seasonList .active').getBoundingClientRect(); return [a.left>=h.left-1, a.right<=h.right+1, document.querySelector('#seasonList .active').textContent, document.getElementById('seasonList').scrollLeft > 0];})()")
    assert vis[0] and vis[1] and vis[2].startswith('Season 12') and vis[3], vis
    assert 'S12 E1' in page.inner_text('#episodeList')
    ok('Series with 12 seasons: the season row scrolls so the selected season stays visible')

    # ---------- Magic Remote: wheel on the seasons, arrows at the sides of the episodes ----------
    page.evaluate("var h=document.getElementById('seasonList'); h.scrollLeft = 0")
    page.mouse.move(700, page.evaluate("(function(){var r=document.getElementById('seasonList').getBoundingClientRect(); return r.top + r.height/2;})()"))
    page.mouse.wheel(0, 200)
    page.wait_for_timeout(300)
    assert page.evaluate("document.getElementById('seasonList').scrollLeft") > 0, 'the wheel scrolls the season row'
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 303, name: 'Dieci', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 4")
    assert page.query_selector('#episodeList .ep-more-left') is None and page.query_selector('#episodeList .ep-more-right') is not None
    page.click('#episodeList .ep-more-right')
    page.wait_for_timeout(300)
    assert 'Puntata 5' in focused() and page.query_selector('#episodeList .ep-more-left') is not None, focused()
    page.click('#episodeList .ep-more-left')
    page.wait_for_timeout(300)
    assert 'Puntata 1' in focused(), focused()
    ok('Magic Remote: the wheel scrolls the seasons; the arrows beside the episodes show the previous and next ones')

    # ---------- Up next: last minute of an episode ----------
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 300, name: 'Show', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 2")
    page.evaluate("document.querySelector('#episodeList [data-ei=\"0\"]').focus()")
    clear()
    key('Enter', 600)
    if page.query_selector('.vp-dialog'):
        page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    assert (not page.evaluate(UPNEXT_SHOWN))
    assert 'Show' in page.inner_text('#osdSub'), page.inner_text('#osdSub')
    page.evaluate("VIPTVPlayerUI.engine.video.currentTime = 505")  # 95 s left: not yet
    page.wait_for_timeout(700)
    assert (not page.evaluate(UPNEXT_SHOWN))
    page.evaluate("VIPTVPlayerUI.engine.video.currentTime = 515")  # 85 s left
    wait_for(UPNEXT_SHOWN, 4000)
    assert 'Second' in page.inner_text('#upNext') and 'S1 E2' in page.inner_text('#upNext')
    bg = page.evaluate("[getComputedStyle(document.getElementById('upNext')).backgroundColor, getComputedStyle(document.getElementById('upNext')).color]")
    assert bg[1] == 'rgb(255, 255, 255)' and bg[0].startswith('rgba(150, 153, 159'), bg
    if 'osd-hidden' in page.evaluate("document.getElementById('playerOsd').className"):
        key('info', 300)  # Info shows the OSD
    assert 'above-osd' in page.evaluate("document.getElementById('upNext').className")
    page.evaluate("document.getElementById('osdSeek').focus()")
    key('ArrowUp', 300)  # from the progress bar up to the card
    assert page.evaluate("document.activeElement.id") == 'upNext'
    accent = page.evaluate("(function(){var d=document.createElement('i'); d.style.color='var(--accent)'; document.body.appendChild(d); var c=getComputedStyle(d).color; d.remove(); return c;})()")
    focused_bg = page.evaluate("getComputedStyle(document.getElementById('upNext')).backgroundColor")
    assert focused_bg == accent, (focused_bg, accent)
    key('ArrowDown', 300)
    assert page.evaluate("document.activeElement.id") != 'upNext'
    key('back', 300)  # hide the OSD
    assert 'above-osd' not in page.evaluate("document.getElementById('upNext').className")
    assert page.evaluate("getComputedStyle(document.getElementById('upNext')).backgroundColor").startswith('rgba(150, 153, 159')
    key('info', 300)  # OSD again: Up from the bar, OK on the card
    page.evaluate("document.getElementById('osdSeek').focus()")
    key('ArrowUp', 300); key('Enter', 900)
    assert page.evaluate('__loads')[-1].endswith('/3002.mkv'), page.evaluate('__loads')
    key('back', 200); key('back', 400)
    ok('Up next: card 90 s before the end (light grey, white text); with the OSD open it sits above the progress bar, Up selects it (accent colour) and OK plays it')

    # ---------- Up next never on films ----------
    for kind_open in ["void VIPTVApp.play({stream_id:2, name:'Film 02', container_extension:'mkv', category_id:'10'}, 'movies', {fromStart:true})"]:
        page.evaluate(kind_open)
        wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
        for at in (515, 560, 590):
            page.evaluate("VIPTVPlayerUI.engine.video.currentTime = %d" % at)
            page.wait_for_timeout(600)
            assert (not page.evaluate(UPNEXT_SHOWN)), ('film', at, page.evaluate("VIPTVPlayerUI.kind"))
        key('back', 200); key('back', 400)
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 302, name: 'Saga', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 2")
    page.evaluate("document.querySelector('#episodeList [data-ei=\"0\"]').focus()")
    key('Enter', 600)
    if page.query_selector('.vp-dialog'): page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing' && VIPTVPlayerUI.engine.duration === 7200", 8000)
    for at in (7130, 7180):
        page.evaluate("VIPTVPlayerUI.engine.video.currentTime = %d" % at); page.wait_for_timeout(600)
        assert (not page.evaluate(UPNEXT_SHOWN)), ('saga', at)
    key('back', 200); key('back', 400)
    ok('Up next never appears on films (also films of a saga listed under Series)')

    page.evaluate("void VIPTVApp.play({stream_id:101, name:'Canale', category_id:'1'}, 'live')")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    page.wait_for_timeout(1500)
    assert not page.evaluate(UPNEXT_SHOWN)
    key('info', 300); assert not page.evaluate(UPNEXT_SHOWN)  # also with the OSD open
    key('back', 200); key('back', 200); key('back', 400)
    ok('Up next never appears on live TV')

    # ---------- Continue watching: preview, films then series, BLUE asks first ----------
    page.evaluate('''(function () {
      var S = VIPTVStore;
      S.clearHistory();
      S.addRecent({ stream_id: 3001, name: 'Pilot', series_name: 'Show', parent_series_id: 300, season: 1, episode_num: 1, category_id: '20' }, 'episode');
      S.saveResume('episode:3001', 300, true); S.setRecentDuration('episode', 3001, 2700);
      S.addRecent({ stream_id: 1, name: 'Film 01', category_id: '10', container_extension: 'mkv' }, 'movies');
      S.saveResume('movies:1', 600, true); S.setRecentDuration('movies', 1, 6000);
      S.addRecent({ stream_id: 2, name: 'Film 02', category_id: '10', container_extension: 'mkv' }, 'movies');
      S.saveResume('movies:2', 60, true);
    })()''')
    page.evaluate("VIPTVUI.go('history')")
    page.wait_for_timeout(400)
    order = page.evaluate("Array.prototype.map.call(document.querySelectorAll('#historyList .list-head, #historyList .list-row'), function (e) { return e.className.indexOf('list-head') >= 0 ? '#' + e.textContent : e.querySelector('.row-main').textContent; })")
    assert order == ['#Movies', 'Film 02', 'Film 01', '#Series', 'Show  ·  S1 E1'], order
    assert page.inner_text('#historyPreview .preview-title') == 'Film 02'
    key('ArrowDown', 200); key('ArrowDown', 200)
    assert page.inner_text('#historyPreview .preview-title') == 'Show' and 'S1 E1' in page.inner_text('#historyPreview')
    key('blue', 300)  # BLUE
    assert page.query_selector('.vp-dialog') is not None and 'Show' in page.inner_text('.vp-dialog')
    key('back', 300)  # cancel
    assert page.query_selector('.vp-dialog') is None and 'Show' in page.inner_text('#historyList')
    key('blue', 300)
    page.evaluate("document.querySelector('.vp-dialog .dialog-buttons button').click()")
    page.wait_for_timeout(300)
    assert 'Show' not in page.inner_text('#historyList'), page.inner_text('#historyList')
    ok('Continue watching: preview on the left, films first then series (one row per series), BLUE asks for confirmation before removing')

    # ---------- From Continue watching: episode, then a film (no Up next on the film) ----------
    page.evaluate("""(function () { var S = VIPTVStore;
      S.addRecent({ stream_id: 3001, name: 'Pilot', series_name: 'Show', parent_series_id: 300, season: 1, episode_num: 1, category_id: '20' }, 'episode');
      S.saveResume('episode:3001', 300, true); })()""")
    page.evaluate("VIPTVUI.go('history')"); page.wait_for_timeout(400)
    def play_row(label):
        page.evaluate("(function(l){var r=[].filter.call(document.querySelectorAll('#historyList .list-row'),function(e){return e.textContent.indexOf(l)>=0;})[0]; r.focus();})(%r)" % label)
        key('Enter', 600)
        if page.query_selector('.vp-dialog'): page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
        wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    play_row('Show'); page.wait_for_timeout(800)
    key('back', 200); key('back', 400)
    page.evaluate("VIPTVUI.go('history')"); page.wait_for_timeout(400)
    play_row('Film 01')
    kind = page.evaluate("VIPTVPlayerUI.kind")
    for at in (515, 590):
        page.evaluate("VIPTVPlayerUI.engine.video.currentTime = %d" % at); page.wait_for_timeout(600)
        assert (not page.evaluate(UPNEXT_SHOWN)), (kind, at)
    key('back', 200); key('back', 400)
    ok('From Continue watching: an episode then a film; no Up next on the film')

    # ---------- Settings: Up next 150 s before the end ----------
    page.evaluate("VIPTVUI.go('settings')"); page.wait_for_timeout(400)
    page.evaluate("document.querySelector('[data-set=upNext]').focus()")
    assert '90 s' in page.inner_text('[data-set=upNext] .set-value'), page.inner_text('[data-set=upNext]')
    key('Enter', 400)
    page.evaluate("(function(){var b=[].filter.call(document.querySelectorAll('.vp-dialog button'),function(x){return /^\\s*150 s/.test(x.textContent);})[0]; b.click();})()")
    page.wait_for_timeout(400)
    assert '150 s' in page.inner_text('[data-set=upNext] .set-value'), page.inner_text('[data-set=upNext]')
    assert page.evaluate("VIPTVStore.getPreferences().upNext") == 150
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 300, name: 'Show', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 2")
    page.evaluate("document.querySelector('#episodeList [data-ei=\"0\"]').focus()")
    key('Enter', 600)
    if page.query_selector('.vp-dialog'): page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    page.evaluate("VIPTVPlayerUI.engine.video.currentTime = 440"); page.wait_for_timeout(700)  # 160 s left
    assert not page.evaluate(UPNEXT_SHOWN)
    page.evaluate("VIPTVPlayerUI.engine.video.currentTime = 455")  # 145 s left
    wait_for(UPNEXT_SHOWN, 4000)
    key('back', 200); key('back', 200); key('back', 400)
    page.evaluate("VIPTVStore.savePreferences({ upNext: 90 })")
    ok('Settings › Up next: 60/90/120/150 s; with 150 s the card appears 150 s before the end, not before')

    # ---------- WATCHED next to the duration (episodes and films) ----------
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 300, name: 'Show', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 2")
    assert page.query_selector('#episodeList .watched') is None
    page.evaluate("document.querySelector('#episodeList [data-ei=\"1\"]').focus()")
    key('Enter', 600)
    if page.query_selector('.vp-dialog'): page.evaluate("document.querySelector('.vp-dialog .btn-primary').click()")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    page.evaluate("VIPTVPlayerUI.engine.video.currentTime = 585"); page.wait_for_timeout(600)  # watched to the credits
    key('back', 200); key('back', 200); key('back', 400)
    page.evaluate("VIPTVUI.go('series-detail', { item: { series_id: 300, name: 'Show', category_id: '20' } })")
    wait_for("document.querySelectorAll('#episodeList .ep-card').length === 2")
    page.evaluate("document.querySelector('#episodeList [data-ei=\"0\"]').focus()"); page.wait_for_timeout(200)
    w = page.evaluate("(function(){var c=document.querySelectorAll('#episodeList .ep-card'); var m=c[1].querySelector('.watched'); return [!!c[0].querySelector('.watched'), m && m.innerText, m && getComputedStyle(m).color, m && m.previousElementSibling && m.previousElementSibling.textContent];})()")
    assert w[0] is False and w[1] == 'WATCHED' and w[2] == 'rgb(46, 194, 126)', w
    page.evaluate("void VIPTVApp.play({stream_id:3, name:'Film 03', container_extension:'mkv', category_id:'10'}, 'movies', {fromStart:true})")
    wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.state === 'playing'", 8000)
    page.evaluate("VIPTVPlayerUI.engine.video.currentTime = 585"); page.wait_for_timeout(600)
    key('back', 200); key('back', 200); key('back', 400)
    page.evaluate("VIPTVUI.go('movies')")
    wait_for("document.querySelectorAll('#catList [data-ci]').length >= 2")
    page.evaluate("(function(){var c=[].filter.call(document.querySelectorAll('#catList [data-ci]'),function(e){return e.textContent.trim().indexOf('Film')===0;})[0]; c.focus();})()")
    key('Enter', 600)
    wait_for("document.querySelectorAll('#grid [data-i], .poster[data-i]').length >= 3")
    page.evaluate("(function(){var p=[].filter.call(document.querySelectorAll('.poster[data-i]'),function(e){return e.textContent.indexOf('Film 03')>=0;})[0]; p.focus();})()")
    key('Enter', 400)
    wait_for("document.getElementById('detailDuration') && /01:52:00/.test(document.getElementById('detailDuration').textContent)", 6000)
    d = page.evaluate("(function(){var m=document.querySelector('.detail-meta .watched'); return [m && m.innerText, m && m.previousElementSibling && m.previousElementSibling.id];})()")
    assert d == ['WATCHED', 'detailDuration'], d
    key('back', 300)
    ok('WATCHED in green next to the duration: episodes watched to the end in the series page, films in their detail')

    assert not errors, errors
    ok('No JavaScript errors')
    browser.close()

print('TOTAL %d interface checks passed' % passed)
