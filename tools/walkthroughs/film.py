#!/usr/bin/env python3
"""Films the scenario walkthroughs: opens the real viewer, plays a scenario with a real mouse, and writes a video.

  python3 -m http.server 8771 &                      (in the repo folder)
  python3 tools/walkthroughs/film.py --stills        one picture per step, to check before filming (quick)
  python3 tools/walkthroughs/film.py [id ...]        the videos (slow without a graphics card: 10 to 20 minutes each)

Writes walkthroughs/<id>.mp4, <id>.jpg and walkthroughs.json, which walkthroughs/index.html reads.
The scripts (what is done and what the captions say) are in scripts.py. Needs Python Playwright, Chrome and ffmpeg.

How it works: the page's clock is replaced by one that this program steps, 1/30 s at a time, so the video is smooth
however long a frame takes to draw. A frame is only redrawn in 3D when something in the room has moved."""
import asyncio, json, math, os, pathlib, subprocess, sys, time
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parent.parent; sys.path.insert(0, str(HERE))
BASE = os.environ.get('FILM_BASE', 'http://localhost:8771/')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
W, H, BAND, OUT_W = 1120, 630, 74, 1600          # page size, caption band, video width (16:9)
FPS = 30

CLOCK = r"""(() => {                              // a clock that can be switched from real time to stepped time
  if (window.__v) return; const P = performance, real = P.now.bind(P), RAF = window.requestAnimationFrame.bind(window), CAF = window.cancelAnimationFrame.bind(window), ST = window.setTimeout.bind(window), CT = window.clearTimeout.bind(window), SI = window.setInterval.bind(window), CI = window.clearInterval.bind(window), D = Date;
  let on = false, now = 0, id = 1e6, q = new Map(), tm = new Map(); const T0 = new D(2027, 0, 11, 10, 20).getTime(); let v0 = 0;
  const v = window.__v = { seed: null, on() { now = v0 = real(); on = true; }, get now() { return now; },
    step(n, draw) { for (let i = 0; i < n; i++) { now += 1000 / 30; for (const [k, t] of [...tm].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now && tm.has(k)) { if (t.every) t.at += t.every; else tm.delete(k); t.f(...t.a); } v.draw = draw && i === n - 1; const cb = [...q.values()]; q.clear(); for (const f of cb) f(now); } } };
  P.now = () => on ? now : real();
  window.requestAnimationFrame = f => { if (!on) return RAF(f); q.set(++id, f); return id; }; window.cancelAnimationFrame = k => { q.delete(k); CAF(k); };
  window.setTimeout = (f, ms = 0, ...a) => { if (!on || typeof f !== 'function') return ST(f, ms, ...a); tm.set(++id, { at: now + ms, f, a }); return id; }; window.clearTimeout = k => { tm.delete(k); CT(k); };
  window.setInterval = (f, ms = 0, ...a) => { if (!on) return SI(f, ms, ...a); tm.set(++id, { at: now + ms, every: Math.max(4, ms), f, a }); return id; }; window.clearInterval = k => { tm.delete(k); CI(k); };
  class FD extends D { constructor(...a) { if (a.length) super(...a); else super(on ? T0 + now - v0 : D.now()); } static now() { if (v.seed != null) { const s = v.seed; v.seed = null; return s; } return on ? T0 + now - v0 : D.now(); } } window.Date = FD;
})();"""

STAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;width:%(W)dpx;height:%(H)dpx;overflow:hidden;background:#0C0E0F;color:#fff;font-family:Inter,system-ui,sans-serif}
iframe{position:absolute;left:0;top:0;width:%(W)dpx;height:%(VH)dpx;border:0;background:#0d1014}
#band{position:absolute;left:0;right:0;bottom:0;height:%(BAND)dpx;background:#0C0E0F;display:flex;align-items:center;gap:20px;padding:4px 24px 0}
#prog{position:absolute;left:0;right:0;top:0;display:flex;gap:3px;height:4px} #prog i{flex:1;background:#2A2E2F} #prog i.on{background:#66ABA4}
#n{font:500 30px/1 "Space Grotesk",sans-serif;color:#8FC5BE;min-width:30px;text-align:right;font-variant-numeric:tabular-nums} #t{flex:1;font-size:21px;line-height:1.3;font-weight:500;text-wrap:pretty}
#title{pointer-events:none;position:absolute;left:0;top:0;width:%(W)dpx;height:%(H)dpx;background:linear-gradient(90deg,#0C0E0Ff5 0%%,#0C0E0Fd0 40%%,#0C0E0F40 68%%,#0C0E0F00 100%%);display:flex;flex-direction:column;justify-content:center;padding:0 72px}
#title small{font-size:19px;color:#8FC5BE;font-weight:500} #title h1{font:500 62px/1.06 "Space Grotesk",sans-serif;letter-spacing:-.02em;margin:12px 0 18px;max-width:15ch;text-wrap:balance} #title p{margin:0;font-size:22px;line-height:1.45;color:#D5DAD9;max-width:30em}
#cur{position:absolute;left:0;top:0;width:30px;height:36px;pointer-events:none;filter:drop-shadow(0 2px 3px #000a)} #rip{position:absolute;left:0;top:0;width:60px;height:60px;margin:-30px;border-radius:50%%;border:4px solid #ffb020;pointer-events:none;opacity:0}
#black{position:absolute;inset:0;background:#0C0E0F;pointer-events:none;opacity:0}
</style></head><body><iframe id="v" src="%(SRC)s"></iframe><div id="band"><div id="prog"></div><div id="n"></div><div id="t"></div></div>
<div id="rip"></div><svg id="cur" viewBox="0 0 30 36"><path d="M3 2 L3 27 L9.6 21.2 L14 31.6 L19 29.4 L14.7 19.3 L23.6 18.8 Z" fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg><div id="title" style="opacity:0"></div><div id="black"></div>
<script>
const $=i=>document.getElementById(i); window.ov=(o)=>{ if(o.x!=null) $('cur').style.transform=`translate(${o.x-3}px,${o.y-2}px)`; if(o.cur!=null) $('cur').style.opacity=o.cur;
 if(o.rip!=null){ $('rip').style.opacity=o.rip<1?String(1-o.rip):'0'; $('rip').style.transform=`translate(${o.rx}px,${o.ry}px) scale(${.25+o.rip*.95})`; } if(o.cap!=null) $('t').textContent=o.cap; if(o.n!=null){ $('n').textContent=o.n||''; [...$('prog').children].forEach((e,i)=>e.className=i<o.n?'on':''); }
 if(o.total) $('prog').innerHTML='<i></i>'.repeat(o.total); if(o.ct!=null){ $('t').style.opacity=$('n').style.opacity=o.ct; } if(o.title!=null) $('title').style.opacity=o.title; if(o.black!=null) $('black').style.opacity=o.black; };
</script></body></html>"""


class Film:
    """One walkthrough being filmed. The scripts call the methods in the second half."""
    def __init__(s, page, sid, meta, out, stills):
        s.pg, s.id, s.meta, s.out, s.stills = page, sid, meta, out, stills
        s.n = 0; s.steps = []; s.x, s.y = W * .62, H * .55; s.ff = None; s.drawn = 0; s.shots = 0; s.fast = False

    # ---- frames
    async def ev(s, js): return await s.fr.evaluate(js)
    async def open(s, total):
        s.fr = next(f for f in s.pg.frames if 'viewer/index.html' in f.url)
        for _ in range(600):
            if await s.fr.evaluate('window.__ready===true'): break
            await asyncio.sleep(.2)
        else: raise RuntimeError('the viewer did not start')
        # three.js draws only when told to
        await s.ev("(()=>{const r=__api.renderer, f=r.render.bind(r); r.render=(sc,c)=>{ if(!__v.draw){ sc.updateMatrixWorld(); if(!c.parent) c.updateMatrixWorld(); return; } f(sc,c); }; __v.draw=true;})()")
        # less clutter for the camera: the panel keeps its buttons and the lines that matter
        await s.ev("document.head.append(Object.assign(document.createElement('style'),{textContent:'#info .x-id,#hands .note{display:none!important} #info dl{margin-bottom:8px} body.titles header,body.titles #views{visibility:hidden}'}))")
        await asyncio.sleep(.8); await s.ev('__v.on()'); await asyncio.sleep(.3)
        await s.pg.evaluate(f'ov({{total:{total},cap:"",n:0,x:{s.x},y:{s.y},cur:0}})')
        if not s.stills:
            s.tmp = s.out.with_name(s.id + '.part.mp4')
            s.ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-',
                '-vf', 'scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-profile:v', 'high',
                '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', str(s.tmp)], stdin=subprocess.PIPE)
    async def picture(s, q=92):
        return await s.pg.screenshot(type='jpeg', quality=q, caret='initial')            # (the raw DevTools call ignores the page's scale)
    async def frame(s, k=1, draw=True, **ov):
        """advance k/30 s and write k frames showing the end of it"""
        o = json.dumps({a: b for a, b in ov.items() if b is not None})
        if s.stills: await s.pg.evaluate(f"(ov({o}),document.getElementById('v').contentWindow.__v.step({k},false))"); s.n += k; return
        await s.pg.evaluate(f"(ov({o}),document.getElementById('v').contentWindow.__v.step({k},{'true' if draw else 'false'}))"); s.drawn += draw; s.shots += 1
        b = await s.picture(); [s.ff.stdin.write(b) for _ in range(k)]; s.n += k
    async def key(s, name):
        """a picture for checking (stills) or for the poster"""
        await s.pg.evaluate("document.getElementById('v').contentWindow.__v.step(1,true)"); s.n += 1
        b = await s.picture(90)
        if s.ff: s.ff.stdin.write(b)
        (HERE / 'stills').mkdir(exist_ok=True); (HERE / 'stills' / f'{s.id}_{name}.jpg').write_bytes(b)
    async def moving(s): return await s.ev('__api.moving()')
    async def hold(s, sec):
        k = 2 if s.fast else 6; n = round(sec * FPS)
        while n > 0: await s.frame(min(k, n)); n -= k
    async def settle(s, most=3.2):
        n = 0
        while n < most * FPS and await s.moving(): await s.frame(1); n += 1

    # ---- the mouse
    async def to(s, x, y, sec=None):
        x0, y0 = s.x, s.y; d = math.hypot(x - x0, y - y0); sec = sec or min(1.0, .28 + d / 1100); N = max(3, round(sec * FPS)); bow = min(26, d * .07)
        live = await s.moving()
        for i in range(1, N + 1):
            k = i / N; e = k * k * (3 - 2 * k); s.x = x0 + (x - x0) * e + math.sin(math.pi * e) * bow * (-(y - y0) / (d or 1)); s.y = y0 + (y - y0) * e + math.sin(math.pi * e) * bow * ((x - x0) / (d or 1))
            if not s.stills or i % 5 == 0 or i == N: await s.pg.mouse.move(s.x, s.y)
            await s.frame(1, draw=live or i % 6 == 0, x=s.x, y=s.y, cur=1)
        if live: await s.settle()
    async def click(s, x, y, wait=.12):
        await s.to(x, y); await s.hold(wait); await s.pg.mouse.down(); await s.frame(1, draw=False, rip=.02, rx=s.x, ry=s.y); await s.pg.mouse.up()
        for i in range(1, 11): await s.frame(1, rip=i / 10, rx=s.x, ry=s.y)
    async def button(s, css, text=None, wait=.12):
        """click something on the page: a selector, or a selector and its text"""
        r = await s.ev("([c,t])=>{const e=[...document.querySelectorAll(c)].find(e=>e.offsetParent!==null&&(!t||e.textContent.trim()===t)); if(!e) return null; e.scrollIntoView({block:'nearest'}); const r=e.getBoundingClientRect(); return [r.left+Math.min(r.width/2,90),r.top+r.height/2]}" if False else f"(([c,t])=>{{const e=[...document.querySelectorAll(c)].find(e=>e.offsetParent!==null&&(!t||e.textContent.trim()===t)); if(!e) return null; e.scrollIntoView({{block:'nearest'}}); const r=e.getBoundingClientRect(); return [r.left+Math.min(r.width/2,90),r.top+r.height/2]}})({json.dumps([css, text])})")
        assert r, f'{s.id}: no button {css} {text}'; await s.click(*r, wait=wait)
    async def where(s, name, inst):
        r = await s.ev(f'__api.where({json.dumps(name)},{json.dumps(inst)})')
        if not r: await s.key('lost'); raise RuntimeError(f'{s.id}: cannot see {name} {inst}, see stills/{s.id}_lost.jpg')
        return r
    async def part(s, name, inst=None, wait=.12): await s.click(*await s.where(name, inst), wait=wait)
    async def point(s, name, inst=None): await s.to(*await s.where(name, inst))
    async def device(s, did):
        r = await s.ev(f'__api.whereDev({json.dumps(did)})'); assert r, f'{s.id}: cannot see {did}'; await s.click(*r)
    async def type(s, text):
        for c in text: await s.pg.keyboard.type(c); await s.frame(2, draw=False)
    async def find(s, host):
        """look a device up in the Devices list"""
        await s.button('#bList'); await s.hold(.3); await s.button('#q'); await s.pg.keyboard.press('Control+A'); await s.type(host); await s.hold(.5); await s.button('#list .it'); await s.settle(); await s.button('#bList')
    async def cam(s, p, t): await s.ev(f'__api.cam({json.dumps(p)},{json.dumps(t)})'); await s.settle()
    async def scroll(s, css, to, sec=1.2):
        a = await s.ev(f'document.querySelector({json.dumps(css)}).scrollTop'); N = round(sec * FPS)
        for i in range(1, N + 1): k = i / N; e = k * k * (3 - 2 * k); await s.ev(f'document.querySelector({json.dumps(css)}).scrollTop={a + (to - a) * e}'); await s.frame(1, draw=i % 6 == 0)

    # ---- captions and steps
    async def step(s, text, act=None, more='', least=None, tail=None):
        t0 = s.n; i = len(s.steps) + 1; s.steps.append({'t': round(s.n / FPS, 1), 'text': text, **({'more': more} if more else {})}); read = max(least or 0, 2.3, len(text.split()) / 2.7 + 1.0)
        await s.frame(1, draw=False, cap=text, n=i, ct=0)
        for k in (.4, .75, 1): await s.frame(1, draw=False, ct=k)
        await s.hold(min(1.7, read * .42) if act else read * .6)
        if act: await act()
        await s.settle(); left = read - (s.n - t0) / FPS; await s.hold(max(.8, left) if tail is None else tail); await s.key(f'{i:02d}')
    async def titles(s, orbit):
        m = s.meta; await s.pg.evaluate("([a,b])=>{const t=document.getElementById('title'); t.replaceChildren(Object.assign(document.createElement('small'),{textContent:'Walkthrough'}),Object.assign(document.createElement('h1'),{textContent:a}),Object.assign(document.createElement('p'),{textContent:b}));}", [m['title'], m['line']])
        N = round(3.4 * FPS)
        await s.ev("document.body.classList.add('titles')")
        for i in range(N):
            a = orbit(i / N); await s.ev(f'__api.jump({json.dumps(a[0])},{json.dumps(a[1])})')
            o = min(1, (N - i) / 12); await s.frame(1, title=o, black=max(0, 1 - i / 10), ct=0)
            if i == round(N * .45): await s.key('00')
        await s.ev("document.body.classList.remove('titles')"); await s.frame(1, title=0, black=0)
    async def end(s):
        for i in range(1, 16): await s.frame(1, draw=False, black=i / 15)
        if s.ff:
            s.ff.stdin.close(); assert s.ff.wait() == 0, 'ffmpeg failed'; os.replace(s.tmp, s.out)
        return {'steps': s.steps, 'seconds': round(s.n / FPS, 1)}


async def main():
    import scripts
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; stills = '--stills' in sys.argv; ids = args or list(scripts.SCRIPTS)
    dst = ROOT / 'walkthroughs'; dst.mkdir(exist_ok=True); jf = dst / 'walkthroughs.json'
    async with async_playwright() as p:
        for sid in ids:
            S = scripts.SCRIPTS[sid]; t = time.time()
            b = await p.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'])
            ctx = await b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=OUT_W / W); await ctx.add_init_script(CLOCK); pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
            html = STAGE % {'W': W, 'H': H, 'VH': H - BAND, 'BAND': BAND, 'SRC': 'viewer/index.html?room=sligo/sligo-pod-1&detail=full&embed' + S.get('query', '')}
            async def route(r):
                if r.request.url.endswith('/__film.html'): await r.fulfill(body=html, content_type='text/html')
                elif r.request.url.startswith(BASE): await r.continue_()
                else: await r.abort()
            await pg.route('**/*', route); await pg.goto(BASE + '__film.html')
            f = Film(pg, sid, S, dst / f'{sid}.mp4', stills); await f.open(S['total'])
            r = await S['play'](f); r = await f.end()
            if len(r['steps']) != S['total']: print(f"  {sid}: set total to {len(r['steps'])}"); assert stills
            print(f"{sid}: {r['seconds']} s, {len(r['steps'])} steps, {f.shots} pictures ({f.drawn} drawn in 3D) in {time.time() - t:.0f} s", errs, flush=True)
            if not stills:
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(HERE / 'stills' / f"{sid}_{S.get('poster', '00')}.jpg"), '-vf', 'scale=1120:-1:flags=lanczos', '-q:v', '4', str(dst / f'{sid}.jpg')], check=True)
                all_ = json.loads(jf.read_text()) if jf.exists() else {}
                all_[sid] = {k: S[k] for k in ('title', 'level', 'equipment', 'about', 'remember', 'kind') if k in S} | r
                jf.write_text(json.dumps({k: all_[k] for k in list(scripts.SCRIPTS) if k in all_}, indent=1, ensure_ascii=False) + '\n')
            await b.close()

if __name__ == '__main__': asyncio.run(main())
