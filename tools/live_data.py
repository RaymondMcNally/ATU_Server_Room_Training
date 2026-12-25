#!/usr/bin/env python3
"""Read live values from real systems for the viewer's Live data. Read-only: it never writes to anything.

    python3 tools/live_data.py          reads every address in live-data.json once and says what came back

tools/leaderboard_server.py (the Start Server Rooms scripts) uses this to serve /api/live. Which sensor is read from
where is in live-data.json in the site folder, which stays on this computer: see docs/LIVE_DATA.md. An address is one of
    https://host/path#where.in.the.reply                           a web API that answers in JSON (http:// too)
    modbus://host:502/<unit>/<holding or input>/<register>?type=int16          Modbus TCP
To add another kind of system, write a function like read_modbus and add it to READERS. Standard library only.
"""
import base64, json, math, os, re, socket, ssl, struct, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, unquote, urldefrag, urlsplit

TIMEOUT, MAX_REPLY = 5, 4 << 20

class Refused(Exception):
    """The system refused the login: trying again could lock the account."""

class Down(ValueError):
    """The system couldn't be reached, so there is no point asking it for anything else this time round."""

def number(v):
    """The value as a number, or an error that says what it was instead."""
    if isinstance(v, bool) or v is None: raise ValueError('The reply has no value there')
    try: v = float(v)
    except (TypeError, ValueError): raise ValueError('The value in the reply is not a number') from None
    if not math.isfinite(v): raise ValueError('The value in the reply is not a number')
    return v

# ---------------------------------------------------------------- web APIs
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a): return None              # a password must not follow a redirect to somewhere else

def dig(data, where):
    """Follow `Temperatures.0.ReadingCelsius` or `Temperatures.Name=Inlet Temp.ReadingCelsius` into a JSON reply."""
    for step in [unquote(s) for s in where.split('.') if s]:
        if isinstance(data, list):
            key, eq, want = step.partition('=')
            if eq: data = next((x for x in data if isinstance(x, dict) and str(x.get(key)) == want), None)
            else: data = data[int(step)] if step.isdigit() and int(step) < len(data) else None
        else: data = data.get(step) if isinstance(data, dict) else None
        if data is None: raise ValueError(f'The reply has no “{step}”')
    return data

def read_web(url, wheres, login):
    """One request, however many values are wanted from its reply."""
    req = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'live-data'})
    if login.get('user'): req.add_header('Authorization', 'Basic ' + base64.b64encode(f"{login['user']}:{login.get('password', '')}".encode()).decode())
    handlers = [NoRedirect()]
    if login.get('cert'):                                    # a device with its own certificate: trust exactly that one, whatever name is on it
        ctx = ssl.create_default_context(cafile=login['cert']); ctx.check_hostname = False
        ctx.verify_flags = (ctx.verify_flags | getattr(ssl, 'VERIFY_X509_PARTIAL_CHAIN', 0)) & ~getattr(ssl, 'VERIFY_X509_STRICT', 0)
        handlers.append(urllib.request.HTTPSHandler(context=ctx))
    with urllib.request.build_opener(*handlers).open(req, timeout=TIMEOUT) as r: body = r.read(MAX_REPLY + 1)
    if len(body) > MAX_REPLY: raise ValueError('The reply is too long')
    try: data = json.loads(body)
    except ValueError: raise ValueError('The reply is not JSON') from None
    return [attempt(lambda: number(dig(data, w))) for w in wheres]

# ---------------------------------------------------------------- Modbus TCP
TYPES = {'int16': ('>h', 1), 'uint16': ('>H', 1), 'int32': ('>i', 2), 'uint32': ('>I', 2), 'float32': ('>f', 2)}
FAULTS = {1: 'it does not support this kind of register', 2: 'it has no such register', 3: 'it refused the request', 4: 'it has a fault', 11: 'the unit behind the gateway is not answering'}

def read_modbus(url, wheres, login):
    u = urlsplit(url); m = re.fullmatch(r'/(\d+)/(holding|input)/(\d+)', u.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}; kind = q.get('type', 'int16')
    if not m or kind not in TYPES or int(m[1]) > 255 or int(m[3]) > 65535: raise ValueError('A Modbus address looks like modbus://host:502/1/holding/40?type=int16')
    fmt, n = TYPES[kind]; code = 3 if m[2] == 'holding' else 4         # read holding registers, read input registers: nothing here can write
    with socket.create_connection((u.hostname, u.port or 502), TIMEOUT) as s:
        def take(k):
            b = b''
            while len(b) < k:
                part = s.recv(k - len(b))
                if not part: raise ValueError('It hung up without answering')
                b += part
            return b
        s.sendall(struct.pack('>HHHBBHH', 1, 0, 6, int(m[1]), code, int(m[3]), n))
        tid, _, size, _, got = struct.unpack('>HHHBB', take(8)); rest = take(max(0, min(size, 256) - 2))
    if got == code | 0x80 and rest: raise ValueError(f'Modbus: {FAULTS.get(rest[0], "error " + str(rest[0]))}')
    if tid != 1 or got != code or len(rest) != 1 + 2 * n: raise ValueError('The reply is not what Modbus should send')
    raw = rest[1:]
    if q.get('words') == 'swapped' and n == 2: raw = raw[2:] + raw[:2]                    # some meters send the low word first
    return [number(struct.unpack(fmt, raw)[0])] * len(wheres)

READERS = {'http': read_web, 'https': read_web, 'modbus': read_modbus}

# ---------------------------------------------------------------- reading them all
def attempt(f):
    """A value, or the reason there isn't one, in words fit for the viewer: no addresses and no passwords."""
    try: return f()
    except urllib.error.HTTPError as e:
        if e.code in (401, 403): return Refused('The login was refused. It is not tried again until live-data.json changes')
        return ValueError(f'The system answered with error {e.code}')
    except (urllib.error.URLError, OSError) as e:
        why = getattr(e, 'reason', e)
        if isinstance(why, ssl.SSLCertVerificationError): return ValueError("The system's certificate is not trusted: see “cert” in docs/LIVE_DATA.md")
        if isinstance(why, (TimeoutError, socket.timeout)): return Down('No answer from the system')
        if isinstance(why, socket.gaierror): return Down("The system's name was not found on the network")
        if isinstance(why, ConnectionRefusedError): return Down('The system refused the connection')
        return Down('Could not connect to the system')
    except ValueError as e: return ValueError(str(e))
    except Exception as e: return ValueError(f'Could not be read ({type(e).__name__})')

def parse(cfg):
    """live-data.json as {(room, sensor): (url, where, scale, offset)}, the logins by host, and the seconds between readings."""
    if not isinstance(cfg, dict) or not isinstance(cfg.get('rooms', {}), dict): raise ValueError('it needs "rooms": {...}')
    out = {}
    for room, sensors in cfg.get('rooms', {}).items():
        if not isinstance(sensors, dict): raise ValueError(f'"{room}" needs a list of sensors in {{...}}')
        for key, a in sensors.items():
            if key.startswith('_'): continue
            a = a if isinstance(a, dict) else {'address': a}; url, where = urldefrag(str(a.get('address', '')).strip())
            if urlsplit(url).scheme not in READERS or not urlsplit(url).hostname: raise ValueError(f'the address of {key} must start with ' + ', '.join(f'{s}://' for s in READERS))
            urlsplit(url).port                                                     # says so if it isn't a number
            out[room, key] = (url, where, number(a.get('scale', 1)), number(a.get('offset', 0)))
    return out, {str(k).lower(): v for k, v in cfg.get('logins', {}).items() if isinstance(v, dict)}, max(2, number(cfg.get('every', 10)))

class LiveData:
    def __init__(self, path):
        self.path, self.lock = path, threading.Lock()
        self.sensors, self.logins, self.every, self.problem, self.stamp = {}, {}, 10, None, None
        self.values, self.refused = {}, {}
        self.load()
    def load(self):
        """Read live-data.json again if it has changed. If it has a mistake in it, carry on with the last good one and say so."""
        try: st = os.stat(self.path); stamp = (st.st_mtime_ns, st.st_size)
        except OSError: stamp = None
        if stamp == self.stamp: return
        self.stamp = stamp; problem = None; new = ({}, {}, 10)
        if stamp:
            try:
                with open(self.path, encoding='utf-8-sig') as f: new = parse(json.load(f))
            except Exception as e: problem = str(e) or type(e).__name__
        with self.lock:
            self.problem = problem
            if problem: return
            old, (self.sensors, self.logins, self.every) = self.sensors, new
            self.refused = {}; self.values = {k: v for k, v in self.values.items() if old.get(k) == self.sensors.get(k)}
    def read_all(self):
        jobs, hosts = {}, {}
        for k, (url, where, scale, offset) in self.sensors.items(): jobs.setdefault(url, []).append((k, where, scale, offset))
        for url in jobs: hosts.setdefault(urlsplit(url).netloc.lower(), []).append(url)
        def host(name, urls):                                # one request at a time to each system
            down = None
            for url in urls:
                u = urlsplit(url); login = self.logins.get(name) or self.logins.get(u.hostname) or {}; want = jobs[url]
                got = self.refused.get(name) or down or attempt(lambda: READERS[u.scheme](url, [w[1] for w in want], login))
                if isinstance(got, Refused): self.refused[name] = got
                if isinstance(got, Down): down = got
                if isinstance(got, Exception): got = [got] * len(want)
                with self.lock:
                    for (k, _, scale, offset), v in zip(want, got):
                        if k not in self.sensors: continue
                        last = self.values.get(k, {})
                        self.values[k] = {**last, 'error': str(v)} if isinstance(v, Exception) else {'value': round(v * scale + offset, 4), 'time': time.time(), 'error': None}
        if hosts:
            with ThreadPoolExecutor(min(16, len(hosts))) as pool: list(pool.map(host, hosts, hosts.values()))
    def start(self):
        def run():
            while True:
                t = time.monotonic()
                try: self.load(); self.read_all()
                except Exception as e: print('Live data:', e, file=sys.stderr)          # keep going, whatever happened
                time.sleep(max(1, (self.every if self.sensors else 5) - (time.monotonic() - t)))
        threading.Thread(target=run, daemon=True).start()
    def room(self, room):
        """What /api/live answers. A sensor with an address is always listed, so the viewer never shows a simulated value for it."""
        with self.lock:
            none = {'value': None, 'time': None, 'error': None}
            return {'every': self.every, 'now': time.time(), 'problem': self.problem, 'points': {k[1]: {**none, **self.values.get(k, {})} for k in self.sensors if k[0] == room}}

if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'live-data.json')
    if not os.path.exists(path): sys.exit(f'There is no {path}: every reading is simulated. See docs/LIVE_DATA.md')
    live = LiveData(path)
    if live.problem: sys.exit(f'Problem in {path}: {live.problem}')
    live.read_all(); bad = 0
    for (room, key), q in live.values.items(): bad += bool(q['error']); print(f"{room}  {key:<28}", q['error'] or f"{q['value']:g}")
    print(f'{len(live.values) - bad} of {len(live.values)} sensors read.'); sys.exit(1 if bad else 0)
