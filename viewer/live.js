// Live data: a reading for each device in the room, such as its temperature, shown when it is selected, and a heat map
// of all of them. Works in the training model, the combined view and the 3D scan.
//
// What each device measures is in the room's sensors.json. Where a reading comes from:
//  - a real system: when the site is served by tools/leaderboard_server.py, sensors that have an address in
//    live-data.json arrive from its /api/live (tools/live_data.py reads them);
//  - simulated: every other sensor, and all of them on a plain web server such as GitHub Pages. The simulation depends only
//    on the time, so every screen shows the same values.
// A sensor with a real address never falls back to a simulated value: if it can't be read, it says so.
import * as THREE from 'three';
import { classify } from './kinds.js';

const API = new URL('../api/live', import.meta.url).href;      // beside the site root
const SPAN = 1800;                                             // seconds shown in the chart
const RAMP = ['#3a1a10', '#7a2e12', '#b84a14', '#e8772a', '#ffb066', '#ffe2b8'];      // cool to hot, dark to light
const NONE = '#7b8488', TONE = { warning: '#fbb315', alarm: '#dc3c3d' }, MARK = { ok: '●', warning: '▲', alarm: '■', none: '○' };

const CSS = `
body.game #bLive{display:none!important}
#info{max-height:calc(100vh - max(56px,var(--hd,56px)) - 18px);overflow:auto}
#iLive{display:none;margin:10px 0 2px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:#0c1117}
#iLive .top{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap} #iLive .v{font-size:26px;font-weight:600;line-height:1.15} #iLive .nm{color:var(--mute);font-size:12.5px}
.lvst{font-size:12.5px;white-space:nowrap} .lvst i{font-style:normal;margin-right:4px;font-size:11px}
.lvst.ok i{color:#0aac23} .lvst.warning i{color:${TONE.warning}} .lvst.alarm i{color:${TONE.alarm}} .lvst.none i{color:${NONE}}
#iLive .src{margin-left:auto;font-size:11.5px;border:1px solid var(--line);border-radius:20px;padding:1px 8px;color:var(--mute)} #iLive .src.real{color:var(--ink);border-color:var(--teal)}
#iLive .rd{display:grid;grid-template-columns:1fr auto 76px;gap:10px;width:100%;text-align:left;background:none;border:0;border-radius:6px;padding:4px 6px;margin:0 -6px;width:calc(100% + 12px);font-size:13px}
#iLive .rd:hover{background:#1d2733} #iLive .rd.on{background:#1f2630} #iLive .rd b{font-weight:500;font-variant-numeric:tabular-nums}
#iLive .rds{margin-top:6px} #iLive .why{color:var(--mute);font-size:12px;margin-top:4px} #iLive .why:empty{display:none}
#iLive .ch{position:relative;margin-top:8px} #iLive svg{display:block;width:100%;height:84px;overflow:visible} #iLive svg text{fill:var(--mute);font-size:10.5px}
#iLive .ct{position:absolute;top:-4px;transform:translateX(-50%);pointer-events:none;display:none;background:#000d;border:1px solid var(--line);border-radius:6px;padding:2px 7px;font-size:12px;white-space:nowrap} #iLive .ct span{color:var(--mute)}
#iLive .key{color:var(--mute);font:11px ui-monospace,Menlo,monospace;margin-top:6px;user-select:all;overflow-wrap:anywhere}
#live{position:fixed;left:12px;top:calc(max(56px,var(--hd,56px)) + var(--hud,0px) + 2px);width:min(262px,calc(100vw - 24px));z-index:2;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;display:none;backdrop-filter:blur(6px)}
#live .hd{display:flex;align-items:center;font-weight:600} #live .hd button{margin-left:auto;padding:2px 9px} #live .say{color:var(--mute);font-size:12.5px;margin-top:4px} #live .say.bad{color:var(--ink)}
#live .bar{height:10px;border-radius:3px;margin-top:12px;background:linear-gradient(90deg,${RAMP.join(',')})} #live .tk{display:flex;justify-content:space-between;color:var(--mute);font-size:11.5px;margin-top:3px;font-variant-numeric:tabular-nums}
#live .at{margin-top:10px;font-size:12px;color:var(--mute)} #live .dv{display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;width:100%;text-align:left;margin-top:5px;padding:5px 9px;font-size:13px} #live .dv b{font-weight:500;font-variant-numeric:tabular-nums}
@media (max-width:700px){#iLive .ch,#iLive .key{display:none} body.leading #iLive{display:none!important}}
@media (max-width:640px){#info{max-height:calc(100vh - max(56px,var(--hd,56px)) - 76px)}}`;

// ---------------------------------------------------------------- the simulation: a value for any sensor at any time
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; return ((h ^ h >>> 13) >>> 0) / 4294967296; };
// Something is always overheating: two devices at a time warm up over three minutes, stay hot for four and recover
const CYCLE = 600;
function heat(id, ids, t) {
  let k = 0;
  for (const lag of [0, CYCLE / 2]) {
    const n = Math.floor((t + lag) / CYCLE), s = (t + lag) % CYCLE;
    if (ids[Math.floor(hash(`${lag}/${n}`) * ids.length)] === id) k = Math.max(k, Math.min(1, s / 180, (CYCLE - s) / 180));
  }
  return k * k * (3 - 2 * k);
}
export function simulate(id, sim, ids, t) {
  const w = (period, k) => Math.sin(2 * Math.PI * (t / period + hash(id + k)));      // the same phases for all of a device's sensors, so they rise together
  const own = hash(id) * 2 - 1, move = 0.6 * w(1700, 'a') + 0.3 * w(410, 'b') + 0.1 * w(67, 'c');
  return sim.typical + sim.swing * (0.55 * own + 0.45 * move) + (sim.fault ? sim.fault * heat(id, ids, t) : 0);
}

// ---------------------------------------------------------------- a reading against its limits
export function judge(p, v) {
  const out = (r, s) => !r ? 0 : r[0] != null && v < r[0] ? -s : r[1] != null && v > r[1] ? s : 0;
  const k = out(p.limit, 2) || out(p.normal, 1);
  return k === 0 ? ['ok', 'Normal'] : [Math.abs(k) === 2 ? 'alarm' : 'warning', { 1: 'High', 2: 'Too high', '-1': 'Low', '-2': 'Too low' }[k]];
}
const show = (p, v) => `${v.toFixed(p.decimals ?? 1)} ${p.unit}`;
const called = (d) => d.hostname || `${d.rack}${d.u_bottom ? ' U' + d.u_bottom : ''} ${d.type}`;
const clock = (t, s) => new Date(t * 1000).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', ...(s ? { second: '2-digit' } : {}) });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export async function initLive(ctx) {
  const { scene, root, camera, renderer, room } = ctx;
  if (!room.sensors) return null;
  const res = await fetch(ctx.dir + room.sensors).catch(() => null); if (!res?.ok) { console.warn('no live data: could not load', room.sensors); return null; }
  const table = await res.json(), style = el('style'); style.textContent = CSS; document.head.append(style);

  // the devices that have sensors
  const list = [], of = new Map();
  for (const o of ctx.devices) {
    const d = o.userData.info, points = table.objects?.[d.id] ?? table.kinds?.[classify(d.type)?.kind]; if (!points?.length) continue;
    const e = { o, d, points: points.map(p => ({ ...p, key: `${d.id}.${p.id}`, past: [] })), i: list.length };
    e.temp = e.points.find(p => p.unit === '°C') || null; list.push(e); of.set(o, e);
  }
  const ids = list.filter(e => e.points.some(p => p.sim?.fault)).map(e => e.d.id);
  const [LO, HI] = table.scale || [20, 55];

  // ---- readings from real systems
  const feed = { state: 'waiting', points: {}, problem: null };          // state: waiting, none (no live data server), ok, lost
  async function poll() {
    let next = 10;
    try {
      const r = await fetch(`${API}?room=${encodeURIComponent(ctx.path)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) { if (feed.state === 'waiting') { feed.state = 'none'; tick(); return; } throw new Error('refused'); }
      const j = await r.json(), at = Date.now() / 1000; next = Math.max(2, j.every || 10);
      feed.points = {}; feed.problem = j.problem || null; feed.state = 'ok';
      for (const [k, q] of Object.entries(j.points || {})) feed.points[k] = { value: q.value, error: q.error, time: q.time == null ? null : at - (j.now - q.time), old: q.time != null && j.now - q.time > Math.max(30, next * 3) };       // ages by the server's own clock
      for (const e of list) for (const p of e.points) { const q = feed.points[p.key]; if (q?.time && !q.error && !(q.time - p.past.at(-1)?.[0] < 0.5)) { p.past.push([q.time, q.value]); while (p.past[0][0] < at - SPAN) p.past.shift(); } }
    } catch (err) { feed.state = 'lost'; }
    tick(); setTimeout(poll, next * 1000);
  }
  function read(e, p, now = Date.now() / 1000) {
    const q = feed.points[p.key], none = (word, why) => ({ value: null, state: 'none', word, why, real: !!q });
    if (q) {
      const last = q.time ? ` Last reading ${show(p, q.value)} at ${clock(q.time, 1)}.` : '';
      if (feed.state === 'lost') return none('No data', `The live data server isn't answering.${last}`);
      if (q.error) return none('No data', `${q.error}.${last}`);
      if (q.time == null) return none('No data', 'Waiting for the first reading.');
      if (q.old) return none('No data', `No new readings.${last}`);
      const [state, word] = judge(p, q.value); return { value: q.value, state, word, real: true, time: q.time };
    }
    if (feed.state === 'waiting') return none('…', '');
    if (!p.sim) return none('No data', 'This sensor has no address yet.');
    if (e.d.power === false) return none('Off', 'The device is switched off.');
    const v = +simulate(e.d.id, p.sim, ids, now).toFixed(p.decimals ?? 1), [state, word] = judge(p, v); return { value: v, state, word, real: false, time: now };
  }
  const RANK = { none: 0, ok: 0, warning: 1, alarm: 2 };
  // the reading that matters most on a device: the worst one, or its first
  const worst = (e) => e.points.map(p => [p, read(e, p)]).reduce((a, b) => RANK[b[1].state] > RANK[a[1].state] ? b : a);

  // ---- heat map: a tinted box over every device that has a temperature
  const heatOf = list.filter(e => e.temp), group = new THREE.Group(); group.name = 'live-data'; group.visible = false; scene.add(group);
  const tint = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }), Math.max(1, heatOf.length));
  tint.frustumCulled = false; tint.raycast = () => {}; tint.renderOrder = 5; group.add(tint);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), white = new THREE.Color(1, 1, 1), stops = RAMP.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255));
  heatOf.forEach((e, i) => {
    e.o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(e.o.userData.model?.model.group || e.o), at = e.o.position.clone().sub(e.o.userData.home);
    e.box = new THREE.Matrix4().compose(b.getCenter(new THREE.Vector3()).sub(at), new THREE.Quaternion(), b.getSize(new THREE.Vector3()).addScalar(0.004)); e.shown = false;
    tint.setMatrixAt(i, ZERO); tint.setColorAt(i, white);
  });
  function colour(v, out) {
    const k = Math.max(0, Math.min(1, (v - LO) / (HI - LO))) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(k)), f = k - i;
    return out.setRGB(...stops[i].map((c, n) => c + (stops[i + 1][n] - c) * f), THREE.SRGBColorSpace);
  }
  // The scan has no depth, so where it is showing these unseen panels hide the tints of whatever is behind a rack: its sides
  // and top, and a back to it. They are drawn after the models, so they hide nothing else.
  const screen = new THREE.Group(), backs = { scan: new THREE.Group(), mixed: new THREE.Group() }, bodies = []; screen.add(backs.scan, backs.mixed); group.add(screen);
  { const mat = (side) => new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side }), both = mat(THREE.DoubleSide), one = mat(THREE.FrontSide);
    for (const r of ctx.racks) {
      const f = root.getObjectByName('RACK_' + r.id); if (!f) continue; const b = new THREE.Box3().setFromObject(f), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), n = r.front_normal[2] < 0 ? -1 : 1; bodies.push([r.id, b]);
      const add = (to, m, w, h, x, y, z, rx, ry) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(x, y, z); q.rotation.set(rx, ry, 0); q.renderOrder = 4; q.raycast = () => {}; to.add(q); };
      add(screen, both, s.z, s.y, b.min.x, c.y, c.z, 0, Math.PI / 2); add(screen, both, s.z, s.y, b.max.x, c.y, c.z, 0, Math.PI / 2); add(screen, both, s.x, s.z, c.x, b.max.y, c.z, Math.PI / 2, 0);
      add(backs.scan, both, s.x, s.y, c.x, c.y, (n > 0 ? b.max.z : b.min.z) - n * 0.2, 0, 0);          // scan: just behind the fronts
      add(backs.mixed, one, s.x, s.y, c.x, c.y, b.min.z, 0, 0); add(backs.mixed, one, s.x, s.y, c.x, c.y, b.max.z, 0, Math.PI);      // combined: the far side of the rack, whichever side that is
    } }

  // ---- labels in the room: the selected device, and with the heat map on, any that need attention
  const LW = 470, LH = 132, labels = [];
  function label(i) {
    if (labels[i]) return labels[i];
    const cv = el('canvas'); cv.width = LW; cv.height = LH; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 9; s.center.set(0.5, 0); s.raycast = () => {}; s.visible = false; scene.add(s);
    return labels[i] = { s, g: cv.getContext('2d'), tex, was: '', e: null };
  }
  function write(L, big, small, state) {
    const is = big + small + state; if (is === L.was) return; L.was = is;
    const g = L.g; g.clearRect(0, 0, LW, LH); const F = '"Inter",system-ui,sans-serif';
    g.font = `600 52px ${F}`; const mark = state === 'ok' ? 0 : 50, w1 = g.measureText(big).width + mark; let px = 27; g.font = `${px}px ${F}`; while (px > 19 && g.measureText(small).width > LW - 60) g.font = `${--px}px ${F}`;
    const w = Math.min(LW - 8, Math.max(w1, g.measureText(small).width) + 48), x = (LW - w) / 2;
    g.fillStyle = '#0d1216f2'; g.strokeStyle = TONE[state] || '#66ABA4'; g.lineWidth = 4; g.beginPath(); g.roundRect(x, 4, w, 108, 16); g.fill(); g.stroke();
    g.fillStyle = TONE[state] || '#66ABA4'; g.beginPath(); g.moveTo(LW / 2 - 11, 112); g.lineTo(LW / 2 + 11, 112); g.lineTo(LW / 2, 128); g.fill();
    g.textAlign = 'center'; g.fillStyle = '#ECEDEC'; g.font = `600 52px ${F}`; g.fillText(big, LW / 2 + mark / 2, 60);
    if (mark) { g.fillStyle = TONE[state] || NONE; g.font = `40px ${F}`; g.fillText(MARK[state], LW / 2 - (w1 - mark) / 2 - 4, 56); }
    g.fillStyle = '#B4BBBC'; g.font = `${px}px ${F}`; g.fillText(small, LW / 2, 97, LW - 30); L.tex.needsUpdate = true;
  }
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), eye = new THREE.Vector3(), ray = new THREE.Raycaster();
  function place(L) {
    const { o, d } = L.e, n = d.front_normal[2] < 0 ? -1 : 1; camera.getWorldPosition(eye);
    v1.set(...d.center).add(o.position).sub(o.userData.home); const side = Math.sign(eye.z - v1.z) || n;           // on the side the viewer is on
    v1.y += d.size[1] / 2 + 0.006; v1.z += side * (d.size[2] / 2 + 0.03); L.s.position.copy(v1);
    const h = eye.distanceTo(v1) * (renderer.xr.isPresenting ? 0.05 : 2 * Math.tan(camera.fov * Math.PI / 360) * 54 / innerHeight); L.s.scale.set(h * LW / LH, h, 1);
  }
  // is another device in the way? Where the scan is showing, a rack in front hides it too: its gaps have blanking panels
  function inSight(L) {
    place(L); v2.copy(L.s.position).sub(eye); const far = v2.length(); ray.set(eye, v2.normalize()); ray.far = far - 0.02;
    if (ctx.mode() !== 'model' && bodies.some(([id, b]) => id !== L.e.d.rack && ray.ray.intersectBox(b, v1) && v1.distanceTo(eye) < far)) return false;
    return !ray.intersectObjects(ctx.devices.filter(o => o.visible && o !== L.e.o), false).length;
  }

  // would it cover a label that matters more?
  function crowded(L, before) {
    v1.copy(L.s.position).project(camera); if (v1.z > 1) return false; const h = 2 * 54 / innerHeight, w = h * LW / LH / camera.aspect;
    return before.some(B => B.s.visible && (v2.copy(B.s.position).project(camera), v2.z < 1 && Math.abs(v2.x - v1.x) < w * 0.8 && Math.abs(v2.y - v1.y) < h * 0.95));
  }

  // ---- the panel: scale, what needs attention, and where the data comes from
  const panel = el('div'); panel.id = 'live'; document.body.append(panel);
  const head = el('div', 'hd', 'Live data'), shut = el('button', '', '×'), say = el('div', 'say'), bar = el('div', 'bar'), ticks = el('div', 'tk'), need = el('div'); shut.setAttribute('aria-label', 'Close live data'); head.append(shut); shut.onclick = () => turn(false);
  for (let i = 0; i < 4; i++) ticks.append(el('span', '', `${Math.round(LO + (HI - LO) * i / 3)}${i === 3 ? ' °C' : ''}`));
  bar.title = 'Each device is coloured by its first temperature in sensors.json: exhaust air for servers, the battery for UPS units'; panel.append(head, say, bar, ticks, need);
  let on = false, needWas = '';
  const btn = document.getElementById('bLive'); btn.style.display = '';
  function turn(v) { if (v && ctx.suspended()) { ctx.toast('Live data is off during a scenario'); return; } on = v; tick(); }
  btn.onclick = () => turn(!on);
  function drawPanel() {
    const real = [], bad = []; let sim = 0;
    for (const e of list) for (const p of e.points) { if (feed.points[p.key]) { real.push(p); if (read(e, p).state === 'none') bad.push(p); } else sim++; }
    const strange = Object.keys(feed.points).filter(k => !real.some(p => p.key === k));
    say.textContent = feed.state === 'waiting' ? 'Looking for live sensors…' : feed.problem ? `Problem in live-data.json: ${feed.problem}` : feed.state === 'lost' ? "The live data server isn't answering." : strange.length ? `live-data.json names a sensor this room doesn't have: ${strange[0]}`
      : real.length ? `${real.length} real, ${sim} simulated.${bad.length ? ` ${bad.length} of the real ones ${bad.length === 1 ? 'has' : 'have'} no data.` : ''}` : 'All readings are simulated.';
    say.classList.toggle('bad', !!(feed.problem || strange.length || bad.length || feed.state === 'lost'));
    const rows = list.map(e => [e, ...worst(e)]).filter(q => RANK[q[2].state]).sort((a, b) => RANK[b[2].state] - RANK[a[2].state] || a[0].i - b[0].i), is = JSON.stringify(rows.map(q => [q[0].d.id, q[2].value, q[2].word])); if (is === needWas) return; needWas = is;
    need.replaceChildren(el('div', 'at', rows.length ? 'Needs attention' : 'Everything is within its limits.'), ...rows.slice(0, 6).map(([e, p, r]) => {
      const b = el('button', 'dv'), s = el('span', 'lvst ' + r.state); s.append(el('i', '', MARK[r.state])); b.append(s, el('span', '', called(e.d)), el('b', '', show(p, r.value))); b.title = `${p.name}: ${r.word.toLowerCase()}. Rack ${e.d.rack}. Go to it.`; b.onclick = () => ctx.focus(e.o); return b; }));
    if (rows.length > 6) need.append(el('div', 'at', `and ${rows.length - 6} more`));
  }

  // ---- the selected device's readings, in its info panel
  const box = document.getElementById('iLive'); let cur = null, chosen = null, U = null;
  const NS = 'http://www.w3.org/2000/svg', svg = (t, a, parent) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); parent?.append(e); return e; };
  const CW = 290, CH = 84, X0 = 30, Y0 = 8, Y1 = 66;
  function open(e) {
    cur = e; box.replaceChildren(); U = null; if (!e) { box.style.display = 'none'; return; }
    if (!e.points.includes(chosen)) chosen = e.points[0];
    const top = el('div', 'top'), v = el('span', 'v'), st = el('span', 'lvst'), src = el('span', 'src'), nm = el('div', 'nm'), why = el('div', 'why'), rds = el('div', 'rds'), ch = el('div', 'ch'), key = el('div', 'key'); top.append(v, st, src); key.title = 'The name of this sensor, for live-data.json';
    const rows = e.points.length > 1 ? e.points.map(p => { const b = el('button', 'rd'), a = el('b'), s = el('span', 'lvst'); b.append(el('span', '', p.name), a, s); b.onclick = () => { chosen = p; fill(); }; rds.append(b); return { p, b, a, s }; }) : [];
    const g = svg('svg', { viewBox: `0 0 ${CW} ${CH}`, role: 'img' }), T = {};
    T.base = svg('line', { x1: X0, x2: CW, y1: Y1, y2: Y1, stroke: '#2A2E2F' }, g); T.hi = svg('text', { x: X0 - 5, y: Y0 + 4, 'text-anchor': 'end' }, g); T.lo = svg('text', { x: X0 - 5, y: Y1 + 3, 'text-anchor': 'end' }, g);
    T.lim = svg('line', { x1: X0, x2: CW, stroke: '#969B9C', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, g); T.limT = svg('text', { x: X0 + 4 }, g);
    T.path = svg('path', { fill: 'none', stroke: '#e8772a', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g); T.end = svg('circle', { r: 4, fill: '#e8772a', stroke: '#0c1117', 'stroke-width': 2 }, g);
    T.from = svg('text', { x: X0, y: CH - 3 }, g); T.to = svg('text', { x: CW, y: CH - 3, 'text-anchor': 'end' }, g); T.to.textContent = 'now';
    T.cross = svg('line', { y1: Y0, y2: Y1, stroke: '#969B9C', visibility: 'hidden' }, g); T.dot = svg('circle', { r: 4, fill: '#e8772a', stroke: '#0c1117', 'stroke-width': 2, visibility: 'hidden' }, g);
    const tipEl = el('div', 'ct'), tv = el('b'), tt = el('span'); tipEl.append(tv, ' ', tt); ch.append(g, tipEl);
    g.onpointermove = (ev) => { const r = g.getBoundingClientRect(); T.at = (ev.clientX - r.left) / r.width * CW; hover(); }; g.onpointerleave = () => { T.at = null; hover(); };
    box.append(top, nm, why, rds, ch, key); U = { v, st, src, nm, why, rows, ch, g, T, tipEl, tv, tt, key }; fill();
  }
  const status = (e, r) => { e.className = 'lvst ' + r.state; e.replaceChildren(el('i', '', MARK[r.state]), r.word); };
  function fill() {
    if (!cur || !U) return; const off = ctx.suspended(); box.style.display = off ? 'none' : 'block'; if (off) return;
    const p = chosen, r = read(cur, p); U.v.textContent = r.value == null ? '–' : show(p, r.value); status(U.st, r); U.nm.textContent = p.name; U.why.textContent = r.why || '';
    U.src.textContent = r.real ? r.time ? `Live ${clock(r.time, 1)}` : 'Live sensor' : 'Simulated'; U.src.classList.toggle('real', r.real); U.key.textContent = p.key;
    for (const q of U.rows) { const a = read(cur, q.p); q.a.textContent = a.value == null ? '–' : show(q.p, a.value); status(q.s, a); q.b.classList.toggle('on', q.p === p); }
    chart(p, r);
  }
  function chart(p, r) {
    const T = U.T, now = Date.now() / 1000, t0 = now - SPAN, pts = [];
    if (feed.points[p.key]) pts.push(...p.past.filter(q => q[0] >= t0)); else if (r.value != null) { for (let i = 0; i <= 90; i++) { const t = t0 + SPAN * i / 90; pts.push([t, simulate(cur.d.id, p.sim, ids, t)]); } pts[90] = [now, r.value]; }
    U.ch.style.display = pts.length > 1 ? '' : 'none'; T.pts = pts; if (pts.length < 2) return;
    const vs = pts.map(q => q[1]); let lo = Math.min(...vs), hi = Math.max(...vs); const lim = p.normal?.[1]; if (lim != null && hi > lim - (hi - lo + 4)) hi = Math.max(hi, lim);
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(s => s >= (hi - lo) / 3) || (hi - lo); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi === lo) hi += step;
    T.x = (t) => X0 + (t - t0) / SPAN * (CW - X0 - 5); T.y = (v) => Y1 - (v - lo) / (hi - lo) * (Y1 - Y0);
    T.path.setAttribute('d', pts.map((q, i) => `${i ? 'L' : 'M'}${T.x(q[0]).toFixed(1)} ${T.y(q[1]).toFixed(1)}`).join('')); const e = pts.at(-1); T.end.setAttribute('cx', T.x(e[0])); T.end.setAttribute('cy', T.y(e[1]));
    T.hi.textContent = hi; T.lo.textContent = lo; T.from.textContent = clock(t0); const inside = lim != null && lim <= hi && lim >= lo; for (const q of [T.lim, T.limT]) q.setAttribute('visibility', inside ? 'visible' : 'hidden');
    if (inside) { const y = T.y(lim); T.lim.setAttribute('y1', y); T.lim.setAttribute('y2', y); T.limT.setAttribute('y', y < 22 ? y + 12 : y - 4); T.limT.textContent = `Highest normal ${lim} ${p.unit}`; }
    U.g.setAttribute('aria-label', `${p.name}, last ${Math.round(SPAN / 60)} minutes${r.real ? '' : ', simulated'}: lowest ${show(p, Math.min(...vs))}, highest ${show(p, Math.max(...vs))}`); hover();
  }
  function hover() {
    const T = U.T, on = T.at != null && T.pts?.length > 1; for (const q of [T.cross, T.dot]) q.setAttribute('visibility', on ? 'visible' : 'hidden'); U.tipEl.style.display = on ? 'block' : 'none'; if (!on) return;
    const q = T.pts.reduce((a, b) => Math.abs(T.x(b[0]) - T.at) < Math.abs(T.x(a[0]) - T.at) ? b : a), x = T.x(q[0]); T.cross.setAttribute('x1', x); T.cross.setAttribute('x2', x); T.dot.setAttribute('cx', x); T.dot.setAttribute('cy', T.y(q[1]));
    U.tv.textContent = show(chosen, q[1]); U.tt.textContent = clock(q[0]); U.tipEl.style.left = Math.max(15, Math.min(85, x / CW * 100)) + '%';
  }

  // ---- once a second, and when something changes
  const c = new THREE.Color();
  function tick() {
    const off = ctx.suspended(), hot = on && !off, sel = ctx.getSel();
    group.visible = hot; panel.style.display = hot && !(sel && innerWidth <= 700) ? 'block' : 'none'; btn.classList.toggle('on', hot);
    if (hot) { heatOf.forEach((e, i) => { const r = read(e, e.temp); tint.setColorAt(i, r.value == null ? c.set(NONE) : colour(r.value, c)); }); tint.instanceColor.needsUpdate = true; drawPanel(); }
    fill();
    const want = []; if (!off && of.has(sel)) want.push([of.get(sel), chosen, read(of.get(sel), chosen), true]);
    if (hot) for (const e of list) { if (e.o === sel || !e.o.visible) continue; const [p, r] = worst(e); if (RANK[r.state] && want.length < 7) want.push([e, p, r, false]); }
    want.forEach(([e, p, r, mine], i) => { const L = label(i); L.e = e; write(L, r.value == null ? r.word : show(p, r.value), `${mine ? p.name : called(e.d)}${r.real ? '' : ' · simulated'}`, r.state); L.s.visible = mine ? (place(L), true) : inSight(L) && !crowded(L, labels.slice(0, i)); });
    for (let i = want.length; i < labels.length; i++) { labels[i].s.visible = false; labels[i].e = null; }
  }
  let since = 0, sus = ctx.suspended();
  open(of.get(ctx.getSel()) || null); poll(); tick();
  return {
    update(dt) {
      since += dt; const s = ctx.suspended(); if (since > 1 || s !== sus) { since = 0; sus = s; tick(); }
      for (const L of labels) if (L.s.visible) place(L);
      if (!group.visible) return;
      const m = ctx.mode(); screen.visible = m !== 'model'; backs.scan.visible = m === 'scan'; backs.mixed.visible = m === 'mixed'; let ch = false;             // no tint on a device that is selected, being worked on or hidden
      heatOf.forEach((e, i) => { const show = e.o.visible && e.o !== ctx.getSel() && e.o.userData.out < 1e-3 && e.o.userData.lift < 1e-3; if (show !== e.shown) { e.shown = show; tint.setMatrixAt(i, show ? e.box : ZERO); ch = true; } });
      if (ch) tint.instanceMatrix.needsUpdate = true;
    },
    select(o) { open(of.get(o) || null); tick(); },
    // for the pointer's tooltip and the headset's wrist panel
    tip: (o) => { const e = of.get(o); if (!on || ctx.suspended() || !e) return ''; const r = read(e, e.points[0]); return r.value == null ? '' : ` · ${show(e.points[0], r.value)}`; },
    line: (o) => { const e = of.get(o); if (ctx.suspended() || !e) return null; const [p, r] = worst(e); return `${p.name}: ${r.value == null ? r.word.toLowerCase() : show(p, r.value)}${RANK[r.state] ? ` (${r.word.toLowerCase()})` : ''}${r.real ? '' : ', simulated'}`; },
    on: () => on, turn, _test: { read, list, feed, tick, tint },
  };
}
