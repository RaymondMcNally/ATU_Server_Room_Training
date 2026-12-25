#!/usr/bin/env python3
"""Serve ATU Server Rooms with a shared scenario leaderboard and live sensor readings.

    python3 tools/leaderboard_server.py [--port 8000] [--key SECRET]

Run it from the site folder (the Start Server Rooms scripts do this). It serves the site like
`python3 -m http.server`, plus /api/leaderboard:
    GET     all entries (JSON list)
    POST    add one entry (JSON object from viewer/leaderboard.js)
    DELETE  clear the board; needs the header X-Leaderboard-Key to match --key (or LEADERBOARD_KEY)
and /api/live?room=<campus>/<room>, the latest readings of the sensors that have an address in live-data.json (tools/live_data.py).
Entries are saved in leaderboard-data/leaderboard.json beside the site (not part of the repo).
Everyone who opens the site from this computer (http://<this computer's address>:8000) shares one board.
Standard library only.
"""
import argparse, json, os, re, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit
from live_data import LiveData

ap = argparse.ArgumentParser()
ap.add_argument('--port', type=int, default=8000)
ap.add_argument('--bind', default='0.0.0.0')
ap.add_argument('--key', default=os.environ.get('LEADERBOARD_KEY', ''))
args = ap.parse_args()

ROOT = os.getcwd()
DATA_DIR = os.path.join(ROOT, 'leaderboard-data'); os.makedirs(DATA_DIR, exist_ok=True)
DATA = os.path.join(DATA_DIR, 'leaderboard.json')
LOCK = threading.Lock()
MAX_ENTRIES = 5000
LIVE = LiveData(os.path.join(ROOT, 'live-data.json'))

def load():
    try:
        with open(DATA) as f: d = json.load(f)
        return d if isinstance(d, list) else []
    except Exception: return []

def save(d):
    tmp = DATA + '.tmp'
    with open(tmp, 'w') as f: json.dump(d[-MAX_ENTRIES:], f)
    os.replace(tmp, DATA)

def clean(e):
    """Keep only the expected fields, with sane types and lengths."""
    s = lambda v, n: re.sub(r'[<>\x00-\x1f]', '', str(v or ''))[:n].strip()
    i = lambda v, lo, hi: max(lo, min(hi, int(v)))
    out = {'id': s(e.get('id'), 24), 'scenario': s(e.get('scenario'), 24), 'title': s(e.get('title'), 80),
           'room': s(e.get('room'), 80), 'roomName': s(e.get('roomName'), 80), 'name': s(e.get('name'), 24),
           'ms': i(e.get('ms', 0), 1000, 6 * 3600 * 1000), 'hints': i(e.get('hints', 0), 0, 20), 'mistakes': i(e.get('mistakes', 0), 0, 50),
           'date': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    if e.get('pct') is not None: out['pct'] = i(e['pct'], 0, 10000)          # On Call: uptime in hundredths of a percent
    if not out['name'] or not re.fullmatch(r'[a-z0-9_-]+', out['scenario']): raise ValueError('bad entry')
    return out

class Handler(SimpleHTTPRequestHandler):
    def _api(self): return self.path.split('?')[0].rstrip('/') == '/api/leaderboard'
    def _json(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def _private(self):
        """live-data.json holds addresses and passwords: never send it, whatever name it is asked for by."""
        try: return os.path.samefile(self.translate_path(self.path), LIVE.path)
        except (OSError, ValueError): return False
    def do_HEAD(self):
        if self._private(): return self.send_error(404)
        super().do_HEAD()
    def do_GET(self):
        if self._api():
            with LOCK: return self._json(200, load())
        u = urlsplit(self.path)
        if u.path.rstrip('/') == '/api/live': return self._json(200, LIVE.room(parse_qs(u.query).get('room', [''])[0]))
        if self._private(): return self.send_error(404)
        if not self._part(): return super().do_GET()
    def _part(self):
        """Send part of a file. Browsers ask for videos this way, and Safari plays them no other way."""
        m = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', '')); path = self.translate_path(self.path)
        if not m or not (m[1] or m[2]) or not os.path.isfile(path): return False
        size = os.path.getsize(path)
        first, last = (int(m[1]), min(int(m[2] or size), size - 1)) if m[1] else (max(0, size - int(m[2])), size - 1)
        if first > last:
            self.send_response(416); self.send_header('Content-Range', f'bytes */{size}'); self.send_header('Content-Length', '0'); self.end_headers(); return True
        self.send_response(206); self.send_header('Content-Type', self.guess_type(path)); self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Range', f'bytes {first}-{last}/{size}'); self.send_header('Content-Length', str(last - first + 1)); self.end_headers()
        try:
            with open(path, 'rb') as f:
                f.seek(first); left = last - first + 1
                while left > 0 and (b := f.read(min(1 << 16, left))): self.wfile.write(b); left -= len(b)
        except (BrokenPipeError, ConnectionResetError): pass                 # the browser has what it needs
        return True
    def do_POST(self):
        if not self._api(): return self.send_error(404)
        try:
            n = int(self.headers.get('Content-Length', 0))
            if n > 4096: raise ValueError('too large')
            e = clean(json.loads(self.rfile.read(n)))
        except Exception: return self._json(400, {'error': 'bad entry'})
        with LOCK: d = load(); d.append(e); save(d)
        self._json(200, e)
    def do_DELETE(self):
        if not self._api(): return self.send_error(404)
        if not args.key or self.headers.get('X-Leaderboard-Key', '') != args.key: return self._json(403, {'error': 'key'})
        with LOCK: save([])
        self._json(200, {'cleared': True})
    def log_message(self, fmt, *a):
        if self._api(): super().log_message(fmt, *a)

print(f'ATU Server Rooms with a shared leaderboard on http://localhost:{args.port}/')
print('Clearing the board is ' + ('allowed with the key you set.' if args.key else 'off (start with --key SECRET to allow it).'))
print(f'Live data: problem in live-data.json: {LIVE.problem}' if LIVE.problem else f'Live data: {len(LIVE.sensors)} sensors have an address in live-data.json.' if LIVE.sensors else 'Live data: simulated (docs/LIVE_DATA.md says how to connect real sensors).')
LIVE.start()
ThreadingHTTPServer((args.bind, args.port), Handler).serve_forever()
