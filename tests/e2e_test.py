"""End-to-end test in a real Chromium, driven with remote-control keys.
Starts a local fake Xtream / M3U / XMLTV server and plays a generated WebM clip.
Requirements: pip install playwright && playwright install chromium; ffmpeg for the clip.
Run: python tests/e2e_test.py"""
import base64, json, os, pathlib, shutil, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

# Windows consoles default to a legacy code page that cannot print '−' or '›'.
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

APP = pathlib.Path(__file__).resolve().parents[1] / 'apps' / 'webos' / 'app'
TMP = tempfile.mkdtemp()
CLIP = os.path.join(TMP, 'clip.webm')
HAVE_CLIP = bool(shutil.which('ffmpeg')) and subprocess.run(
    ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440',
     '-t', '3', '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', CLIP]).returncode == 0
# Live MPEG-TS (H.264 + AAC) as an Xtream /live/…/N.ts stream: sent in real time without a length.
TSCLIP = os.path.join(TMP, 'live.ts')
HAVE_TS = bool(shutil.which('ffmpeg')) and subprocess.run(
    ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440',
     '-t', '12', '-c:v', 'libx264', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-g', '25', '-b:v', '300k', '-c:a', 'aac', '-f', 'mpegts', TSCLIP]).returncode == 0
# The same as H.265/HEVC (channel 104), a codec that this Chromium does not accept in MSE.
HEVCCLIP = os.path.join(TMP, 'hevc.ts')
HAVE_HEVC = HAVE_TS and subprocess.run(
    ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440',
     '-t', '12', '-c:v', 'libx265', '-x265-params', 'log-level=error', '-pix_fmt', 'yuv420p', '-g', '25', '-b:v', '300k', '-c:a', 'aac', '-f', 'mpegts', HEVCCLIP]).returncode == 0
KEYS = {'red': 403, 'green': 404, 'yellow': 405, 'blue': 406, 'back': 461, 'chup': 33, 'chdown': 34, 'rewind': 412}
NOW = int(time.time())


def b64(s):
    return base64.b64encode(s.encode()).decode()


def xmltv():
    def fmt(t):
        return time.strftime('%Y%m%d%H%M%S +0000', time.gmtime(t))
    rows = ''.join('<programme start="%s" stop="%s" channel="ch%d.test"><title>Programma %d &amp; co</title><desc>Descrizione</desc></programme>' %
                   (fmt(NOW - 600 + k * 1800), fmt(NOW - 600 + (k + 1) * 1800), c, k) for c in (1, 2, 3) for k in range(4))
    return '<?xml version="1.0"?><tv><channel id="ch1.test"><display-name>Uno</display-name></channel>' + rows + '</tv>'


STATE = {'fail': False, 'playlist': 0}


def local(t):
    return time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(t))


SYNC = {'devices': {}, 'items': {}, 'seq': 0, 'users': {'ushouldknoww@example.com': 'segreta1'}}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, status, body, mime='application/json', extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body)
        if isinstance(body, str):
            body = body.encode()
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'apikey, authorization, content-type')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.end_headers()

    # Supabase (Auth + functions of supabase/viptv_sync.sql), in memory, same rules as the SQL.
    def do_POST(self):
        u = urlparse(self.path)
        body = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        if self.headers.get('apikey') != 'sb_publishable_e2e':
            return self.send(401, {'message': 'Invalid API key'})
        now = int(time.time() * 1000) + 50000  # server clock 50 s ahead of the TV
        if u.path == '/auth/v1/token':
            if SYNC['users'].get(body.get('email')) == body.get('password'):
                return self.send(200, {'access_token': 'jwt-u1', 'user': {'email': body['email']}})
            return self.send(400, {'code': 'invalid_credentials', 'msg': 'Invalid login credentials'})
        if u.path == '/auth/v1/signup':
            if body.get('email') in SYNC['users']:
                return self.send(422, {'code': 'user_already_exists', 'msg': 'User already registered'})
            SYNC['users'][body['email']] = body['password']
            return self.send(200, {'access_token': 'jwt-u1', 'user': {'email': body['email']}})
        fn = u.path.replace('/rest/v1/rpc/', '')
        def user(tok):
            d = SYNC['devices'].get(tok)
            if not d:
                raise ValueError('invalid device')
            return d
        def new_device(name):
            tok = os.urandom(32).hex()
            SYNC['devices'][tok] = name
            return tok
        try:
            if fn == 'viptv_device_register':
                assert self.headers.get('Authorization') == 'Bearer jwt-u1'
                return self.send(200, {'token': new_device(body['p_name']), 'now': now})
            if fn == 'viptv_push':
                user(body['p_token'])
                for it in body['p_items']:
                    old = SYNC['items'].get(it['item'], {}).get('data', {})
                    n, r = it['data'], {}
                    if n.get('e') and min(n['e'].get('at', 0), now) > (old.get('e') or {}).get('at', -1):
                        r['e'] = dict(n['e'], at=min(n['e']['at'], now))
                    elif old.get('e'):
                        r['e'] = old['e']
                    if n.get('p') and min(n['p'][1], now) > (old.get('p') or [0, -1])[1]:
                        r['p'] = [n['p'][0], min(n['p'][1], now)]
                    elif old.get('p'):
                        r['p'] = old['p']
                    for k in 'wrc':
                        r[k] = max(old.get(k, 0), min(n.get(k, 0), now))
                    if r != old:
                        SYNC['seq'] += 1
                        SYNC['items'][it['item']] = {'data': r, 'seq': SYNC['seq']}
                return self.send(200, {'now': now, 'accepted': len(body['p_items'])})
            if fn == 'viptv_pull':
                user(body['p_token'])
                rows = sorted(({'item': k, 'data': v['data'], 'seq': v['seq']} for k, v in SYNC['items'].items() if v['seq'] > body['p_since']), key=lambda r: r['seq'])
                return self.send(200, {'now': now, 'items': rows, 'more': False})
            if fn == 'viptv_device_revoke':
                return self.send(200, 'true' if SYNC['devices'].pop(body['p_token'], None) else 'false')
        except ValueError as e:
            return self.send(400, {'code': 'P0001', 'message': str(e)})
        return self.send(404, {'code': 'PGRST202'})

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path.endswith('.webm'):
            data = open(CLIP, 'rb').read() if HAVE_CLIP else b''
            rng = self.headers.get('Range')
            if rng and data:
                start = int(rng.split('=')[1].split('-')[0])
                part = data[start:]
                return self.send(206, part, 'video/webm', {'Accept-Ranges': 'bytes', 'Content-Range': 'bytes %d-%d/%d' % (start, len(data) - 1, len(data))})
            return self.send(200, data, 'video/webm', {'Accept-Ranges': 'bytes'})
        if u.path == '/__fail':
            STATE['fail'] = q.get('on') == '1'
            return self.send(200, {})
        if STATE['fail']:
            return self.send(503, {})
        if u.path.startswith('/live/') and u.path.endswith('.ts') and HAVE_TS:
            data = open(HEVCCLIP if u.path.endswith('/104.ts') and HAVE_HEVC else TSCLIP, 'rb').read()
            self.send_response(200)
            self.send_header('Content-Type', 'video/mp2t')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            step = max(1, len(data) // 120)
            try:
                for i in range(0, len(data), step):
                    self.wfile.write(data[i:i + step]); self.wfile.flush(); time.sleep(0.1)
            except Exception:
                pass
            return
        if u.path == '/playlist.m3u':
            STATE['playlist'] += 1
            base = 'http://127.0.0.1:%d' % self.server.server_port
            body = '#EXTM3U x-tvg-url="%s/epg.xml"\n' % base + ''.join('#EXTINF:-1 tvg-id="ch%d.test" tvg-type="live" tvg-chno="%d" group-title="Canali",Canale %d\n%s/stream/live%d.webm\n' % (i, i, i, base, i) for i in (1, 2, 3))
            return self.send(200, body, 'audio/x-mpegurl')
        if u.path == '/epg.xml':
            return self.send(200, xmltv(), 'application/xml')
        if u.path != '/player_api.php':
            return self.send(404, {})
        if q.get('username') == 'expired':
            return self.send(200, {'user_info': {'auth': 1, 'status': 'Expired'}, 'server_info': {}})
        if q.get('password') != 'p':
            return self.send(200, {'user_info': {'auth': 0}})
        a = q.get('action', '')
        data = {
            '': {'user_info': {'auth': 1, 'status': 'Active', 'exp_date': str(NOW + 10 * 86400)}, 'server_info': {'timestamp_now': NOW, 'time_now': local(NOW)}},
            'get_live_categories': [{'category_id': '1', 'category_name': 'Notizie'}, {'category_id': '2', 'category_name': 'Sport'}],
            'get_live_streams': [dict({'stream_id': 100 + i, 'num': i, 'name': 'Canale %d' % i, 'category_id': '1', 'epg_channel_id': 'c%d' % i}, **({'tv_archive': 1, 'tv_archive_duration': 2} if i == 1 else {})) for i in (1, 2, 3)],
            'get_simple_data_table': {'epg_listings': [{'title': b64('Archivio'), 'description': b64('Ieri sera'), 'start': local(NOW - 7200), 'start_timestamp': str(NOW - 7200), 'stop_timestamp': str(NOW - 3600), 'has_archive': 1},
                                                       {'title': b64('Telegiornale'), 'description': b64('Notizie'), 'start': local(NOW - 600), 'start_timestamp': str(NOW - 600), 'stop_timestamp': str(NOW + 1200)},
                                                       {'title': b64('Meteo'), 'start': local(NOW + 1200), 'start_timestamp': str(NOW + 1200), 'stop_timestamp': str(NOW + 1800)}]},
            'get_vod_categories': [{'category_id': '10', 'category_name': 'Film'}, {'category_id': '11', 'category_name': None}],
            'get_vod_streams': [{'stream_id': i, 'name': 'Film %02d' % i if i != 14 else None, 'category_id': '10', 'container_extension': 'webm', 'year': '2024'} for i in range(1, 15)],
            'get_vod_info': {'info': {'plot': 'Trama di prova', 'genre': 'Drama', 'director': 'Regista'}},
            'get_series_categories': [{'category_id': '20', 'category_name': 'Serie'}],
            'get_series': [{'series_id': 300, 'name': 'Show', 'category_id': '20'}],
            'get_series_info': {'info': {'plot': 'Trama serie'}, 'episodes': {'1': [{'id': '3001', 'title': 'Pilot', 'episode_num': 1, 'container_extension': 'webm'}, {'id': '3002', 'title': 'Second', 'episode_num': 2, 'container_extension': 'webm'}]}},
            'get_short_epg': {'epg_listings': [{'title': b64('Telegiornale'), 'description': b64('Notizie'), 'start_timestamp': str(NOW - 600), 'stop_timestamp': str(NOW + 1200)},
                                               {'title': b64('Meteo'), 'start_timestamp': str(NOW + 1200), 'stop_timestamp': str(NOW + 1800)}]},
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


INIT_REPORT = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    page = browser.new_page(viewport={'width': 1920, 'height': 1080}, bypass_csp=True)  # Playwright polling needs eval
    if os.environ.get('E2E_INIT'):  # e.g. a script reporting (console "REPORT …") what Chromium 53 lacks
        page.add_init_script(path=os.environ['E2E_INIT'])
        page.on('console', lambda m: INIT_REPORT.append(m.text[7:]) if m.text.startswith('REPORT ') else None)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'favicon' not in m.text and 'Failed to load resource' not in m.text else None)

    def key(name, wait=180):
        if name in KEYS:
            page.evaluate("(c)=>{const e=new KeyboardEvent('keydown',{bubbles:true,cancelable:true});Object.defineProperty(e,'keyCode',{get:()=>c});(document.activeElement||document.body).dispatchEvent(e);}", KEYS[name])
        else:
            page.keyboard.press(name)
        page.wait_for_timeout(wait)

    def focused():
        return page.evaluate("(()=>{const a=document.activeElement;return a===document.body?'BODY':(a.textContent||a.value||a.id||'').trim().replace(/\\s+/g,' ')})()")

    def view():
        return page.evaluate('VIPTVUI.current && VIPTVUI.current.id')

    def wait_for(js, timeout=8000):
        page.wait_for_function(js, timeout=timeout)

    def choose(label):
        """Moves through a picker (Down, then Up) until the focused row contains label, then OK."""
        for i in range(30):
            if label in focused():
                return key('Enter', 300)
            key('ArrowDown' if i < 12 else 'ArrowUp', 80)
        raise AssertionError('option not found: ' + label + ' (focus: ' + focused() + ')')

    page.goto((APP / 'index.html').as_uri())
    page.evaluate("localStorage.clear(); VIPTVStore.reset()")
    page.reload()
    page.wait_for_timeout(900)
    assert view() == 'welcome', view()
    assert 'Welcome to VIPTV WebOS' in page.inner_text('.welcome') and 'Xtream Codes' in focused(), focused()
    assert page.evaluate("document.querySelector('.welcome-version').textContent") == 'VIPTV WebOS  ·  Version 1.0'
    assert page.title() == 'VIPTV WebOS'
    assert len(page.query_selector_all('.welcome-btn')) == 2
    st = page.evaluate("VIPTVStore.getSettings()")
    assert st['language'] == 'en' and st['onboarded'] is False and st['continuousReconnect'] is True and st['liveHistory'] is False, st
    langs = page.evaluate("VIPTVI18n.languages().map(l=>l.code)")
    assert langs == ['en', 'it', 'es', 'de', 'fr', 'nl', 'ar', 'sq'], langs
    ok('First launch: welcome screen in English, reconnection on, live history off, eight languages')

    page.evaluate("document.querySelector('[data-w=\"lang\"]').focus()")
    key('Enter', 300)
    choose('Español')
    page.wait_for_timeout(300)
    assert 'Bienvenido a VIPTV' in page.inner_text('.welcome') and focused().startswith('Idioma'), focused()
    key('Enter', 300)
    choose('العربية')
    page.wait_for_timeout(300)
    assert 'مرحبًا بك في VIPTV' in page.inner_text('.welcome') and 'lang-ar' in page.evaluate('document.documentElement.className')
    key('Enter', 300)
    choose('Italiano')
    page.wait_for_timeout(300)
    assert 'Benvenuto' in page.inner_text('.welcome'), page.inner_text('.welcome')
    key('back', 400)
    assert view() == 'home' and 'TV in diretta' in focused(), focused()
    assert page.evaluate("VIPTVStore.getSettings().onboarded") is True
    assert page.query_selector('[data-home="lang"]') is None and page.query_selector('[data-home="settings"]') is not None
    assert page.query_selector('.ico-gear') is not None
    page.reload()
    page.wait_for_timeout(700)
    assert view() == 'home', view()
    ok('Welcome: language picker (ES, AR, IT) re-renders in place, BACK skips to Home and is remembered')

    # ---------- Add an Xtream provider with the guided form, using the remote ----------
    for _ in range(4):
        key('ArrowDown', 80)
    page.evaluate("VIPTVUI.go('playlists')")
    page.wait_for_timeout(300)
    assert 'Aggiungi playlist' in focused(), focused()
    navs = page.evaluate("[...document.querySelectorAll('.topnav-item')].map(b=>b.textContent)")
    assert navs == ['Home'], navs
    key('Enter', 300)
    choose('Xtream')
    page.fill('[data-field="name"]', 'Prova')
    page.fill('[data-field="url"]', BASE + '/get.php?username=u&password=p')
    page.focus('[data-field="name"]')
    key('Enter', 150)
    assert page.evaluate("document.activeElement.getAttribute('data-field')") == 'url', 'OK in a field goes to the next field'
    page.focus('[data-field="xmltvUrl"]')
    key('Enter', 150)
    assert focused() == 'Avanti', 'OK in the last field goes to the main button: ' + focused()
    page.focus('[data-field="username"]')
    page.mouse.click(12, 12)
    page.wait_for_timeout(150)
    assert page.evaluate("document.activeElement.tagName") == 'BUTTON' and focused() == 'Avanti', 'a click outside the dialog leaves the field (keyboard closes): ' + focused()
    ok('Playlists: top bar with Home only; form fields: OK goes to the next field, a pointer click outside leaves the field')
    # Magic Remote: Next pressed while still typing in a field (the TV keyboard closes at that moment)
    page.focus('[data-field="username"]')
    nb = page.evaluate("(function(){var r=[].filter.call(document.querySelectorAll('.vp-dialog .btn'),function(b){return b.textContent==='Avanti'})[0].getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()")
    page.evaluate("window.__dialogs=0; document.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('.dialog-buttons')) window.__dialogs++; }, false)")
    page.mouse.click(nb[0], nb[1])
    # a new playlist goes straight on (remembered on the TV): no storage question
    wait_for("document.querySelector('.vp-dialog h2') && /non cifrata/.test(document.querySelector('.vp-dialog h2').textContent)")
    assert page.evaluate("window.__dialogs") == 1, 'one press, not two: %s' % page.evaluate("window.__dialogs")
    assert focused() == 'Usa HTTP', focused()
    key('Enter', 400)
    wait_for("VIPTVUI.current.id==='home' && !VIPTVApp.demo", 10000)
    assert 'Collegato a: Prova' in page.inner_text('.home-status') and 'giorni' in page.inner_text('.home-expiry')
    ok('Guided Xtream setup from a pasted get.php link: Next pressed with the pointer while typing works at the first press, no storage question for a new playlist, HTTP warning dialog, connected Home with expiry')

    page.reload()
    wait_for("!VIPTVApp.demo && VIPTVApp.api", 10000)
    ok('Remembered credentials: automatic connection after restart')

    page.evaluate("fetch('%s/__fail?on=1')" % BASE)
    page.wait_for_timeout(200)
    page.reload()
    wait_for("/nuovo tentativo tra 3 s/.test(document.getElementById('toast').textContent)", 8000)
    assert 'Collegamento a' in page.inner_text('.home-status') and page.evaluate("VIPTVApp.demo && VIPTVApp.startupPending")
    page.evaluate("fetch('%s/__fail?on=0').then(()=>window.dispatchEvent(new Event('online')))" % BASE)
    wait_for("!VIPTVApp.demo && VIPTVApp.api && !VIPTVApp.startupPending", 8000)
    page.wait_for_timeout(300)
    assert 'Collegato a: Prova' in page.inner_text('.home-status')
    ok('Start with the provider down: retries with a visible state, immediate retry when the network comes back')

    # ---------- Movies: categories, grid, paging, detail, playback ----------
    page.evaluate("VIPTVUI.go('movies')")
    wait_for("document.querySelectorAll('#catList [data-ci]').length >= 3")
    assert '#11' in page.inner_text('#catList')
    key('ArrowDown')
    assert focused().startswith('Film'), focused()
    key('ArrowRight', 500)
    assert 'Film 01' in focused(), focused()
    assert '14 film' in page.inner_text('#catCount') and 'pagina 1 di 2' in page.inner_text('#catCount')
    for _ in range(2):
        key('ArrowDown', 120)
    assert 'Film 13' in focused() or 'Contenuto' in focused() or '#14' in focused(), focused()
    key('chup')
    assert 'Film 01' in focused(), focused()
    key('green')
    assert '♥' in focused()
    key('red')
    assert 'frecce' in page.inner_text('#toast') and page.query_selector('#catGrid .poster.moving') and 'is-moving' in page.evaluate("document.getElementById('hints').className")
    key('ArrowRight')
    assert 'Film 01' in page.evaluate("document.querySelector('#catGrid [data-i=\"1\"]').textContent")
    key('back')
    assert 'annullato' in page.inner_text('#toast') and 'Film 01' in page.evaluate("document.querySelector('#catGrid [data-i=\"0\"]').textContent")
    key('red')
    key('ArrowRight')
    key('Enter', 250)
    assert 'Nuovo ordine salvato' in page.inner_text('#toast')
    assert 'Film 02' in page.evaluate("document.querySelector('#catGrid [data-i=\"0\"]').textContent")
    assert page.evaluate("JSON.stringify(VIPTVStore.getOrder('media').movies.items['10'])") == '["2"]'
    key('ArrowLeft')
    assert 'Film 02' in focused(), focused()
    navs = page.evaluate("[...document.querySelectorAll('.topnav-item')].map(b=>b.textContent)")
    assert navs == ['Home', 'Preferiti', 'Continua', 'Playlist'], navs
    ok('Movies: tolerant categories, grid paging with CH±, green favorite, move mode (RED, arrows, BACK cancels, OK saves a compact order), reduced top bar')

    key('Enter', 600)
    wait_for("document.getElementById('detailPlot') && /Trama di prova/.test(document.getElementById('detailPlot').textContent)")
    assert 'Regista' in page.inner_text('#detailExtra')
    assert focused() == 'Riproduci', focused()
    key('Enter', 500)
    assert page.evaluate('VIPTVPlayerUI.isOpen()')
    assert 'Play / Pausa' in focused(), focused()
    if HAVE_CLIP:
        wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.video && VIPTVPlayerUI.engine.video.currentTime > 0.3", 10000)
        assert page.evaluate("VIPTVPlayerUI.engine.video.controls") is False
    key('back', 300)
    assert page.evaluate("document.getElementById('playerOsd').classList.contains('osd-hidden')")
    key('back', 300)
    assert not page.evaluate('VIPTVPlayerUI.isOpen()') and view() == 'movies'
    ok('Movie detail with plot, playback in the player (no native controls), BACK hides OSD then closes')

    page.evaluate("VIPTVStore.saveResume('movies:2', 30, true)")
    key('Enter', 400)
    assert 'Riprendi da 0:30' in page.inner_text('.vp-dialog'), page.inner_text('.vp-dialog')
    key('back', 200)
    ok('Resume offered from the saved position')

    # ---------- Parental control ----------
    page.evaluate("VIPTVStore.newPinRecord('1234').then(r=>{r.blockAll=false;r.categories=[];VIPTVStore.saveSettings({parental:r});})")
    page.wait_for_timeout(500)
    page.evaluate("VIPTVUI.refresh()")
    page.wait_for_timeout(500)
    key('chdown', 300)
    assert 'Film 13' in page.inner_text('#catGrid') and 'Contenuto protetto' not in page.inner_text('#catGrid'), 'a PIN without protected categories hides nothing: ' + page.inner_text('#catGrid')
    page.evaluate("VIPTVStore.saveSettings({parental:Object.assign(VIPTVStore.getSettings().parental,{categories:['movies:10']})})")
    page.evaluate("VIPTVUI.refresh()")
    page.wait_for_timeout(500)
    assert 'Contenuto protetto' in page.inner_text('#catGrid'), page.inner_text('#catGrid')
    page.evaluate("()=>{VIPTVApp.play({stream_id:13,name:'Film 13',category_id:'10',container_extension:'webm'},'movies');}")
    page.wait_for_timeout(300)
    assert 'PIN' in page.inner_text('.vp-dialog')
    page.fill('[data-field="value"]', '9999')
    key('ArrowDown', 80)
    key('Enter', 600)
    assert 'PIN errato' in page.inner_text('#toast')
    key('back', 200)
    page.evaluate("VIPTVStore.saveSettings({parental:null,pinLock:{failures:0,until:0}})")
    ok('Parental control: chosen categories hidden, PIN asked in an in-app dialog, wrong PIN refused')

    # ---------- Search in Movies: whole section from the 3rd letter, focus stays in the field ----------
    page.evaluate("VIPTVUI.go('home',null,{root:true})")
    page.evaluate("VIPTVUI.go('movies')")
    wait_for("document.querySelectorAll('#catList [data-ci]').length >= 3 && document.getElementById('catSearch')")
    assert page.get_attribute('#catSearch', 'placeholder') == 'Cerca tra tutti i film'
    page.focus('#catSearch')
    page.keyboard.type('fi', delay=40)
    page.wait_for_timeout(450)
    assert 'risultati' not in page.inner_text('#catCount'), 'two letters do not search yet: ' + page.inner_text('#catCount')
    page.keyboard.type('l', delay=40)
    wait_for("/13 risultati/.test(document.getElementById('catCount').textContent)", 5000)
    assert page.evaluate("document.activeElement.id") == 'catSearch', 'the field keeps the focus while results appear'
    page.keyboard.type(' 0', delay=40)
    wait_for("/10 risultati/.test(document.getElementById('catCount').textContent)", 5000)
    assert page.evaluate("document.activeElement.id") == 'catSearch'
    page.keyboard.press('Enter')
    page.wait_for_timeout(300)
    assert 'Film 01' in focused(), 'OK goes to the first result: ' + focused()
    page.fill('#catSearch', '')
    page.wait_for_timeout(450)
    assert 'risultati' not in page.inner_text('#catCount'), page.inner_text('#catCount')
    ok('Search in Movies: results from the 3rd letter across all categories, every word matched, field keeps the focus, OK opens the results')

    # ---------- Series and next episode ----------
    page.evaluate("VIPTVUI.go('series')")
    wait_for("document.querySelectorAll('#catList [data-ci]').length >= 2")
    key('ArrowDown')
    key('ArrowRight', 500)
    key('Enter', 800)
    assert view() == 'series-detail'
    wait_for("document.querySelectorAll('#episodeList [data-ei]').length === 2")
    assert 'Pilot' in focused(), focused()
    key('Enter', 600)
    assert page.evaluate('VIPTVPlayerUI.isOpen()')
    if HAVE_CLIP:
        wait_for("/Prossimo episodio/.test(document.getElementById('playerMsg').textContent)", 15000)
        key('back', 200)
        assert 'terminata' in page.inner_text('#playerMsg')
    key('back')
    key('back')
    assert view() == 'series-detail'
    ok('Series: seasons and episodes, episode playback, next-episode countdown cancelled with BACK')

    # ---------- Live TV (Xtream short EPG) ----------
    page.evaluate("VIPTVUI.go('live')")
    wait_for("document.querySelectorAll('#liveCats [data-ci]').length >= 3")
    key('ArrowDown')
    key('Enter', 600)
    assert 'Canale 1' in focused(), focused()
    wait_for("/Telegiornale/.test(document.getElementById('liveEpg').textContent)")
    assert 'Meteo' in page.inner_text('#liveEpg')
    key('ArrowDown', 200)
    key('green', 200)
    page.evaluate("VIPTVUI.go('home',null,{root:true})")
    page.evaluate("VIPTVUI.go('live')")
    page.wait_for_timeout(600)
    assert 'Canale 2' in focused(), 'Live keeps position: ' + focused()
    navs = page.evaluate("[...document.querySelectorAll('.topnav-item')].map(b=>b.textContent)")
    assert navs == ['Home', 'Preferiti', 'Guida TV', 'Playlist'], navs
    ok('Live TV: categories, channels, decoded EPG now/next, position kept between visits, reduced top bar')

    key('red')
    assert page.query_selector('#liveChannels .ch-row.moving') is not None
    key('ArrowUp')
    key('Enter', 250)
    assert 'Nuovo ordine salvato' in page.inner_text('#toast')
    assert page.evaluate("JSON.stringify(VIPTVStore.getOrder('live').ch['1'])") == '["102"]'
    assert 'Canale 2' in page.evaluate("document.querySelector('#liveChannels [data-i=\"0\"]').textContent")
    key('red')
    key('ArrowDown')
    key('back', 250)
    assert 'annullato' in page.inner_text('#toast') and view() == 'live'
    assert 'Canale 2' in page.evaluate("document.querySelector('#liveChannels [data-i=\"0\"]').textContent")
    ok('Live move mode: RED, arrows, OK saves only the moved channel; BACK cancels without leaving the view')

    key('ArrowDown', 200)
    assert 'Canale 1' in focused() and 'REPLAY' in focused(), focused()
    key('yellow', 800)
    wait_for("document.querySelector('.vp-dialog') && /Replay · Canale 1/.test(document.querySelector('.vp-dialog h2').textContent)")
    assert 'Archivio' in page.inner_text('.vp-dialog') and 'Telegiornale' not in page.inner_text('.vp-dialog')
    key('Enter', 500)
    assert page.evaluate("VIPTVPlayerUI.isOpen() && VIPTVPlayerUI.kind") == 'replay'
    urls = page.evaluate("VIPTVPlayerUI.candidates.map(function (c) { return c.url; })")
    assert '/timeshift/u/p/60/' in urls[0] and urls[0].endswith('/101.m3u8') and urls[1].endswith('/101.ts'), urls
    assert 'Archivio' in page.evaluate("document.getElementById('osdTitle').textContent")
    key('back', 200)
    key('back', 300)
    assert not page.evaluate('VIPTVPlayerUI.isOpen()')
    ok('Replay (GREEN): past programmes of a channel with archive, timeshift URL in server time, seekable player')

    page.evaluate("VIPTVUI.go('guide')")
    wait_for("document.querySelector('#guideGrid .prog.now')", 8000)
    page.evaluate("document.querySelector('#guideGrid .prog.now').focus()")
    key('Enter', 400)
    assert 'Telegiornale' in page.inner_text('.vp-dialog h2') and 'Guarda in diretta' in page.inner_text('.vp-dialog') and 'Notizie' in page.inner_text('.vp-dialog')
    key('back', 200)
    key('rewind', 400)
    wait_for("document.querySelector('#guideGrid .prog.past.archive')", 8000)
    page.evaluate("document.querySelector('#guideGrid .prog.past.archive').focus()")
    key('Enter', 400)
    assert 'Guarda in replay' in page.inner_text('.vp-dialog')
    key('back', 200)
    ok('Guide: programme card (time, description), watch live or Replay for archived programmes')

    # ---------- Favorites view ----------
    page.evaluate("VIPTVUI.go('favorites')")
    page.wait_for_timeout(400)
    assert 'Canale 2' in page.inner_text('#favList')
    ok('Favorites view lists favorites with saved metadata (no category scan)')

    # ---------- Live MPEG-TS through mpegts.js (MSE) ----------
    if HAVE_TS:
        page.evaluate("localStorage.removeItem('viptv.liveEngine')")
        page.evaluate("VIPTVApp.play({stream_id:102,name:'Canale 2',category_id:'1',epg_channel_id:'c2'},'live')")
        wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.stats.engine==='mse' && VIPTVPlayerUI.engine.video && VIPTVPlayerUI.engine.video.currentTime > 0.5", 20000)
        st = page.evaluate("({a:VIPTVPlayerUI.engine.stats.attempts, w:VIPTVPlayerUI.engine.video.videoWidth, k:localStorage.getItem('viptv.liveEngine'), src:VIPTVPlayerUI.engine.video.src})")
        assert st['a'] == 2 and st['w'] == 320 and st['k'] == 'mse|ts' and st['src'].startswith('blob:'), st
        page.evaluate("VIPTVPlayerUI.close()")
        page.wait_for_timeout(300)
        page.evaluate("VIPTVApp.play({stream_id:103,name:'Canale 3',category_id:'1',epg_channel_id:'c3'},'live')")
        wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.video && VIPTVPlayerUI.engine.video.currentTime > 0.5", 20000)
        assert page.evaluate("VIPTVPlayerUI.engine.stats.attempts") == 1, 'the way that worked is tried first'
        page.evaluate("VIPTVPlayerUI.close()")
        page.wait_for_timeout(300)
        ok('Live MPEG-TS (Xtream .ts) played through mpegts.js/MSE after HLS fails; the working way is remembered and tried first')

    if HAVE_HEVC:
        page.evaluate("VIPTVApp.play({stream_id:104,name:'Canale HEVC',category_id:'1'},'live')")
        wait_for("VIPTVPlayerUI.engine && VIPTVPlayerUI.engine.codecRefused", 8000)
        st = page.evaluate("({c:VIPTVPlayerUI.engine.stats.codecs, r:VIPTVPlayerUI.engine.codecRefused, k:localStorage.getItem('viptv.liveEngine')})")
        assert st['r'] == 'H.265/HEVC' and st['c'].startswith('H.265/HEVC') and st['k'] == 'mse|ts', st
        wait_for("/H\\.265\\/HEVC/.test(document.getElementById('playerMsg').textContent)", 30000)
        assert 'non riesce a riprodurre' in page.inner_text('#playerMsg') and page.evaluate("VIPTVPlayerUI.engine.state") == 'failed'
        order = page.evaluate("VIPTVApp.liveCandidates({stream_id:104},[]).map(c=>(c.engine||'native')+':'+c.format)")
        assert order[-1] == 'mse:ts', order
        page.evaluate("VIPTVPlayerUI.close()")
        page.wait_for_timeout(300)
        ok('H.265 channel: codec read from the stream, MSE skipped at once, other ways tried, clear message instead of an endless retry')

    # ---------- Expired account ----------
    result = page.evaluate("VIPTVApp.connect({type:'xtream',url:'%s',username:'expired',password:'x',allowHttp:true},{}).then(()=>'ok',e=>VIPTVApp.connectMessage(e))" % BASE)
    assert 'scaduto' in result, result
    ok('Expired subscription reported with a clear message')

    # ---------- M3U provider with XMLTV, preview and zapping ----------
    page.evaluate("VIPTVUI.go('playlists')")
    page.wait_for_timeout(300)
    page.evaluate("document.getElementById('plAdd').focus()")
    key('Enter', 300)
    choose('M3U')
    page.fill('[data-field="url"]', BASE + '/playlist.m3u')
    page.evaluate("document.querySelector('.vp-dialog .btn-primary').focus()")
    key('Enter', 300)
    wait_for("document.querySelector('.vp-dialog h2') && /non cifrata/.test(document.querySelector('.vp-dialog h2').textContent)")
    key('Enter', 600)
    wait_for("VIPTVApp.api && VIPTVApp.api.type==='m3u' && VIPTVUI.current.id==='home'", 10000)
    page.evaluate("VIPTVUI.go('live')")
    wait_for("document.querySelectorAll('#liveCats [data-ci]').length >= 2")
    key('ArrowDown')
    key('Enter', 500)
    assert 'Canale 1' in focused(), focused()
    wait_for("/Programma 0 & co/.test(document.getElementById('liveEpg').textContent)", 10000)
    if HAVE_CLIP:
        wait_for("document.querySelector('#livePreview video') && document.querySelector('#livePreview video').currentTime > 0", 8000)
        page.evaluate("document.querySelector('#livePreview video').setAttribute('data-mark','preview')")
    key('Enter', 500)
    assert page.evaluate('VIPTVPlayerUI.isOpen()') and page.evaluate("document.getElementById('osdTitle').textContent") == 'Canale 1'
    if HAVE_CLIP:
        # webOS: own <video> at full screen (a moved one is paused by Chromium 53 and stays blurred); the preview stops
        assert page.evaluate("document.querySelector('#playerVideo video').getAttribute('data-mark')") is None, 'the full player opens its own video'
        assert not page.query_selector('#livePreview video'), 'the preview is stopped'
        wait_for("(function(){var v=document.querySelector('#playerVideo video');return v && !v.paused && v.currentTime > 0;})()", 10000)
        assert page.evaluate("document.querySelector('#playerVideo video').muted") is False
    wait_for("/Programma 0/.test(document.getElementById('osdEpg').textContent)", 5000)
    key('back', 200)
    key('ArrowUp', 600)
    assert page.evaluate("document.getElementById('osdTitle').textContent") == 'Canale 2'
    key('chdown', 600)
    assert page.evaluate("document.getElementById('osdTitle').textContent") == 'Canale 1'
    key('3', 1900)
    assert page.evaluate("document.getElementById('osdTitle').textContent") == 'Canale 3'
    page.evaluate("document.getElementById('pAspect').click()")
    assert page.evaluate("VIPTVStore.getSettings().aspect") == 'cover' and 'fit-cover' in page.evaluate("document.getElementById('playerVideo').className")
    page.evaluate("VIPTVStore.saveSettings({aspect:'contain'})")
    page.evaluate("VIPTVPlayerUI.setSleep(30)")
    assert 29 * 60000 < page.evaluate("VIPTVPlayerUI.sleepLeft()") <= 30 * 60000 and 'Timer: 30 min' in page.inner_text('#pSleep')
    page.evaluate("VIPTVPlayerUI.setSleep(0)")
    vtt = page.evaluate("VIPTVPlayerUI.toVtt('1\\n00:00:01,000 --> 00:00:02,500\\nCiao\\n')")
    assert vtt.startswith('WEBVTT') and '00:00:01.000 --> 00:00:02.500' in vtt, vtt
    assert page.evaluate("VIPTVPlayerUI.toVtt('not subtitles')") == ''
    key('back', 200)
    key('back', 300)
    assert not page.evaluate('VIPTVPlayerUI.isOpen()')
    ok('M3U + XMLTV: guide in Live and player, full player with its own playing video after the preview (not paused), zapping with UP / CH− / number keys, picture format, sleep timer, SRT')

    before = STATE['playlist']
    page.evaluate("VIPTVApp.refreshCatalog()")
    wait_for("VIPTVApp.categoriesRaw.live.length > 0", 8000)
    assert STATE['playlist'] == before + 1, 'Refresh downloads the M3U playlist again'
    ok('Refresh catalog downloads the M3U playlist again')

    # ---------- Settings, language, focus never lost ----------
    page.evaluate("VIPTVUI.go('settings')")
    page.wait_for_timeout(300)
    assert focused().startswith('Playlist'), focused()
    assert 'Riconnessione automatica' in page.inner_text('#view')
    for _ in range(30):
        key('ArrowDown', 40)
        assert focused() != 'BODY'
    key('ArrowUp', 60)
    page.evaluate("VIPTVUI.go('settings')")
    page.wait_for_timeout(200)
    page.evaluate("document.querySelector('[data-set=\"liveHistory\"]').focus()")
    key('Enter', 300)
    assert page.evaluate("VIPTVStore.getSettings().liveHistory") is True
    key('Enter', 300)
    assert page.evaluate("VIPTVStore.getSettings().liveHistory") is False
    page.evaluate("document.querySelector('[data-set=\"language\"]').focus()")
    key('Enter', 300)
    choose('English')
    page.wait_for_timeout(300)
    assert 'Menu language' in page.inner_text('#view')
    assert 'Preferiti' not in page.inner_text('.topnav')
    page.evaluate("document.querySelector('[data-set=\"theme\"]').focus()")
    key('Enter', 300)
    choose('Graphite')
    page.wait_for_timeout(300)
    assert 'theme-graphite' in page.evaluate('document.documentElement.className')
    page.reload()
    page.wait_for_timeout(400)
    assert 'theme-graphite' in page.evaluate('document.documentElement.className'), 'theme applied before first paint after restart'
    page.evaluate("VIPTVUI.go('settings')")
    page.wait_for_timeout(300)
    assert 'accent-teal' in page.evaluate('document.documentElement.className'), 'teal is the default accent'
    assert 'Teal (default)' in page.inner_text('[data-set="accent"]')
    page.evaluate("document.querySelector('[data-set=\"accent\"]').focus()")
    key('Enter', 300)
    rows = page.evaluate("[...document.querySelectorAll('.vp-dialog .pick-row')].map(r=>r.textContent)")
    assert rows[0].startswith('Teal (default)') and rows[1].startswith('Violet') and not any('Theme default' in r for r in rows), rows
    choose('Violet')
    assert 'accent-violet' in page.evaluate('document.documentElement.className')
    page.evaluate("document.querySelector('[data-set=\"theme\"]').focus()")
    key('Enter', 300)
    choose('Black')
    page.wait_for_timeout(200)
    bg = page.evaluate("getComputedStyle(document.body).backgroundColor")
    assert 'theme-black' in page.evaluate('document.documentElement.className') and bg in ('rgb(0, 0, 0)', 'rgba(0, 0, 0, 0)'), bg
    page.evaluate("document.querySelector('[data-set=\"theme\"]').focus()")
    key('Enter', 300)
    names = page.evaluate("[...document.querySelectorAll('.vp-dialog .pick-row')].map(r=>r.textContent)")
    assert all(any(n.startswith(x) for n in names) for x in ['Slate', 'Sage', 'Mocha', 'Plum', 'Pearl']), names
    assert page.evaluate("VIPTVBoot.THEMES.length") == 9
    choose('Sage')
    page.wait_for_timeout(200)
    assert 'theme-sage' in page.evaluate('document.documentElement.className')
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()") == '#3b423d'
    assert page.query_selector('[data-set="aspect"]') is not None
    page.evaluate("VIPTVStore.saveSettings({theme:'light',accent:'violet'})")
    cls = page.evaluate('document.documentElement.className')
    assert 'theme-light' in cls and 'accent-violet' in cls, cls
    ok('Settings: rows reachable, focus never lost, live-history toggle, language, nine themes, teal default accent, picture format, accent kept after restart')

    # ---------- Synchronisation with Supabase (Auth and functions faked on the test server) ----------
    def open_row(name, wait=300):
        page.evaluate("(n)=>document.querySelector('[data-set=\"'+n+'\"]').focus()", name)
        key('Enter', wait)

    def dialog_ok(wait=400):
        page.evaluate("document.querySelector('.vp-dialog .btn-primary, .vp-dialog .btn-danger').click()")
        page.wait_for_timeout(wait)

    def sign_in_form(email, pw, wait=800):
        page.fill('.vp-dialog [data-field="email"]', email)
        page.fill('.vp-dialog [data-field="password"]', pw)
        dialog_ok(wait)

    # no project yet: only "Connect Supabase"
    page.evaluate("VIPTVUI.go('settings')")
    page.wait_for_timeout(300)
    rows = page.evaluate("Array.prototype.map.call(document.querySelectorAll('[data-set^=\"sync\"]'),function(b){return b.getAttribute('data-set')})")
    assert rows == ['syncSetup'], rows
    if not page.evaluate("!!VIPTVApp.syncConfig"):
        page.evaluate("(b)=>{VIPTVApp.syncConfig={type:'xtream',url:b,username:'u',password:'p'};VIPTVApp.demo=false;}", BASE)
    page.evaluate("VIPTVStore.addRecent({stream_id:7001,name:'Film da sincronizzare'},'movies'); VIPTVStore.saveResume('movies:7001', 321, true)")
    # address and key in one form; wrong key refused, then the right one; the sign-in opens by itself
    open_row('syncSetup')
    assert page.input_value('.vp-dialog [data-field="url"]') == '' and 'API Keys' in page.inner_text('.vp-dialog')
    page.fill('.vp-dialog [data-field="url"]', 'abcd')
    dialog_ok(300)
    assert page.query_selector('.vp-dialog [data-field="url"]'), 'key missing: the form stays open'
    page.fill('.vp-dialog [data-field="url"]', BASE)  # the local test server takes the place of https://abcd.supabase.co
    page.fill('.vp-dialog [data-field="key"]', 'sb_wrong')
    dialog_ok(800)
    wait_for("document.getElementById('toast') && /Key not accepted/.test(document.getElementById('toast').textContent)", 5000)
    assert page.evaluate("VIPTVStore.getSettings().sync.url") == ''
    open_row('syncSetup')
    page.fill('.vp-dialog [data-field="url"]', BASE)
    page.fill('.vp-dialog [data-field="key"]', 'sb_publishable_e2e')
    dialog_ok(800)
    wait_for("!!document.querySelector('.vp-dialog [data-field=\"email\"]')", 5000)
    assert page.evaluate("VIPTVStore.getSettings().sync.key") == 'sb_publishable_e2e'
    key('back', 300)
    rows = page.evaluate("Array.prototype.map.call(document.querySelectorAll('[data-set^=\"sync\"]'),function(b){return b.getAttribute('data-set')})")
    assert rows == ['syncLogin', 'syncSetup'], rows
    assert page.inner_text('[data-set="syncSetup"] .set-value') == BASE.split('://')[1]
    # wrong password: offer to create the account; Try again keeps the email
    open_row('syncLogin')
    assert page.query_selector('.vp-dialog [data-reveal="password"]'), 'eye button on the password'
    sign_in_form('ushouldknoww@example.com', 'sbagliata')
    wait_for("!!document.querySelector('.vp-dialog') && /Wrong email or password/.test(document.querySelector('.vp-dialog').textContent)", 5000)
    assert 'Create account' in page.inner_text('.vp-dialog')
    key('ArrowRight', 150)
    assert 'Try again' in focused(), focused()
    key('Enter', 300)
    assert page.input_value('.vp-dialog [data-field="email"]') == 'ushouldknoww@example.com'
    page.fill('.vp-dialog [data-field="password"]', 'segreta1')
    dialog_ok(800)
    wait_for("!!document.querySelector('[data-set=\"syncAccount\"]')", 8000)
    rows = page.evaluate("Array.prototype.map.call(document.querySelectorAll('[data-set^=\"sync\"]'),function(b){return b.getAttribute('data-set')})")
    assert rows == ['syncAccount', 'syncNow'], rows
    assert 'ushouldknoww@example.com' in page.inner_text('[data-set="syncAccount"]')
    wait_for("VIPTVSync.status().status === 'ok'", 15000)
    assert abs(page.evaluate("VIPTVStore.now() - Date.now()") - 50000) < 3000, 'times on the server clock'
    assert SYNC['items']['movies:7001']['data']['p'][0] == 321 and SYNC['items']['movies:7001']['data']['e']['name'] == 'Film da sincronizzare'
    page.wait_for_timeout(300)
    assert page.inner_text('[data-set="syncNow"] .set-value').startswith('Last: '), page.inner_text('[data-set="syncNow"] .set-value')
    # a pause in the player saves at once and is sent within a few seconds
    page.evaluate("VIPTVStore.saveResume('movies:7001', 654, true)")
    page.wait_for_timeout(4500)
    wait_for("VIPTVSync.status().status === 'ok'", 8000)
    assert SYNC['items']['movies:7001']['data']['p'][0] == 654, SYNC['items']['movies:7001']
    # sign out (confirmation), then a new account created from the sign-in
    open_row('syncAccount')
    assert 'ushouldknoww@example.com' in page.inner_text('.vp-dialog')
    dialog_ok(800)
    wait_for("!!document.querySelector('[data-set=\"syncLogin\"]')", 5000)
    assert len(SYNC['devices']) == 0, 'token revoked on the server'
    open_row('syncLogin')
    sign_in_form('nuovo@example.com', 'segreta2')
    wait_for("!!document.querySelector('.vp-dialog') && /Create account/.test(document.querySelector('.vp-dialog').textContent)", 5000)
    dialog_ok(800)
    wait_for("!!document.querySelector('[data-set=\"syncAccount\"]')", 8000)
    assert 'nuovo@example.com' in page.inner_text('[data-set="syncAccount"]')
    page.evaluate("VIPTVSync.signOut()")
    page.evaluate("VIPTVStore.saveSettings({sync:{url:'',key:''}})")
    ok('Synchronisation: Connect Supabase (address and key in one form, short address accepted, wrong key refused, then the sign-in opens by itself); one sign-in row (wrong password offers Create account / Try again); signed in: Account and Sync now only; server clock; immediate send after a pause; sign out with confirmation; new account created from the sign-in')

    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(300)
    sig = page.evaluate("(()=>{const s=document.getElementById('signature'),r=s.getBoundingClientRect(),h=document.querySelector('#hints span:last-child');return {text:s.textContent,right:r.right,bottom:r.bottom,left:r.left,hint:h?h.getBoundingClientRect().right:0,font:document.fonts.check(\"italic 600 22px 'VIPTV Signature'\"),family:getComputedStyle(s).fontFamily}})()")
    assert sig['text'] == 'Pane&Vì' and sig['font'] and 'VIPTV Signature' in sig['family'], sig
    scale = page.evaluate("VIPTVBoot.scale")
    assert abs(sig['right'] - (1920 - 40) * scale) < 3 and abs(sig['bottom'] - 1080 * scale) < 3 and sig['hint'] < sig['left'], sig
    ok('Signature "Pane&Vì": bottom right, embedded italic font, never covered by the key hints')

    page.evaluate("VIPTVUI.go('home')")
    page.wait_for_timeout(300)
    fill = lambda sel: page.evaluate("getComputedStyle(document.querySelector('%s')).fill" % sel)
    assert page.query_selector('.home-brand svg.logo') is not None
    page.evaluate("VIPTVStore.saveSettings({theme:'graphite',accent:'violet'})")
    page.wait_for_timeout(150)
    assert fill('.home-brand .logo-letters') == 'rgb(155, 124, 244)' and fill('.home-brand .logo-blades') == 'rgb(245, 245, 243)', (fill('.home-brand .logo-letters'), fill('.home-brand .logo-blades'))
    page.evaluate("VIPTVStore.saveSettings({theme:'pearl',accent:'teal'})")
    page.wait_for_timeout(150)
    assert fill('.home-brand .logo-letters') == 'rgb(31, 181, 163)' and fill('.home-brand .logo-blades') == 'rgb(29, 30, 32)', (fill('.home-brand .logo-letters'), fill('.home-brand .logo-blades'))
    page.evaluate("VIPTVUI.go('live')")
    page.wait_for_timeout(200)
    assert page.query_selector('.topbar .brand svg.logo') is not None
    page.evaluate("VIPTVStore.saveSettings({theme:'light',accent:'violet'})")
    ok('Logo: in Home and in the top bar; letters in the accent colour and blades in the theme text colour, updated live')

    # ---------- Every view keeps a focused element ----------
    for v in ['home', 'live', 'movies', 'series', 'favorites', 'history', 'guide', 'playlists', 'settings', 'health']:
        page.evaluate("VIPTVUI.go('%s')" % v)
        page.wait_for_timeout(350)
        assert focused() != 'BODY', v
        key('ArrowDown', 60)
        assert focused() != 'BODY', v + ' after DOWN'
    ok('Every view has a focused element after rendering and after moving')

    # ---------- Exit dialog ----------
    page.evaluate("VIPTVUI.go('home',null,{root:true})")
    page.wait_for_timeout(300)
    key('back', 300)
    assert 'Exit VIPTV WebOS?' in page.inner_text('.vp-dialog')
    key('back', 200)
    ok('BACK on Home asks before exiting')

    # ---------- 1280×720 window: uniform scaling of the 1920×1080 layout ----------
    page.set_viewport_size({'width': 1280, 'height': 720})
    page.wait_for_timeout(300)
    transform = page.evaluate("document.getElementById('stage').style.transform")
    assert 'scale(0.66' in transform, transform
    box = page.evaluate("JSON.stringify(document.querySelector('.tile-live').getBoundingClientRect())")
    assert json.loads(box)['right'] < 1280
    ok('Other window sizes: the 1920×1080 stage is scaled uniformly')

    # ---------- Full reset: back to the welcome screen, add Xtream from there ----------
    page.set_viewport_size({'width': 1920, 'height': 1080})
    page.evaluate("VIPTVUI.go('settings')")
    page.wait_for_timeout(300)
    page.evaluate("document.querySelector('[data-set=\"reset\"]').focus()")
    key('Enter', 300)
    page.evaluate("document.querySelector('.vp-dialog .btn-danger').focus()")
    key('Enter', 600)
    wait_for("VIPTVUI.current && VIPTVUI.current.id==='welcome'", 5000)
    assert 'Welcome to VIPTV WebOS' in page.inner_text('.welcome') and 'Xtream Codes' in focused(), focused()
    key('Enter', 400)
    page.fill('[data-field="name"]', 'Welcome')
    page.fill('[data-field="url"]', BASE + '/get.php?username=u&password=p')
    for _ in range(5):
        key('ArrowDown', 60)
    assert focused() == 'Next', focused()
    key('Enter', 300)
    wait_for("document.querySelector('.vp-dialog h2') && /unencrypted/i.test(document.querySelector('.vp-dialog h2').textContent)")
    key('Enter', 400)
    wait_for("VIPTVUI.current.id==='home' && !VIPTVApp.demo", 10000)
    assert page.evaluate("VIPTVStore.getSettings().onboarded") is True
    assert 'Connected to: Welcome' in page.inner_text('.home-status') and not page.query_selector('.welcome') and not page.query_selector('.vp-dialog')
    ok('Full reset returns to the welcome screen; Xtream added from it leads to the connected Home')

    assert not errors, errors
    ok('No JavaScript errors during the whole session')
    browser.close()

server.shutdown()
shutil.rmtree(TMP, ignore_errors=True)
if os.environ.get('E2E_INIT'):
    print('INIT REPORT', sorted(set(INIT_REPORT)))
print('TOTAL %d end-to-end checks passed%s' % (passed, '' if HAVE_CLIP else ' (ffmpeg missing: playback checks skipped)'))
