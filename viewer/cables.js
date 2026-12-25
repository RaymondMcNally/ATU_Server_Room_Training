// Patch leads: drawing them, plugging them in, tracing where they go.
//   tap a free port        a lead is plugged in and its other end is in your hand; tap the other port to finish
//   tap a port in use      the whole route lights up, with both ends labelled, even behind the racks
//   tap that port again    unplugs it, and the end is in your hand
// The state lives in net.js, the paths in patching.js. All leads that are showing share one mesh, so the whole room is a single draw call.
import * as THREE from 'three';
import { route, rounded, lengthOf, leadSize, linkKey, portName } from './patching.js';

const R = 0.0027;
const CSS = `
#lead{position:fixed;left:12px;bottom:62px;z-index:3;display:none;align-items:center;gap:10px;flex-wrap:wrap;max-width:min(680px,calc(100vw - 376px));background:#101820f2;border:1px solid var(--line);border-radius:12px;padding:9px 10px 9px 14px}
#lead .dot{width:12px;height:12px;border-radius:50%;flex:none} #lead .tx{flex:1;min-width:220px} #lead b{font-weight:600} #lead .s{color:var(--mute);font-size:12.5px;margin-top:2px}
#lead .bt{display:flex;gap:6px;flex-wrap:wrap}
#ports{margin-top:10px} #ports summary{cursor:pointer;color:var(--mute);font-size:12.5px} #ports .pl{max-height:170px;overflow:auto;margin-top:6px}
#ports .p{display:flex;gap:8px;align-items:center;width:100%;text-align:left;background:none;border:0;border-radius:6px;padding:4px 6px;font-size:12.5px;color:var(--ink);cursor:pointer} #ports .p:hover,#ports .p.on{background:#1d2733}
#ports .p i{width:9px;height:9px;border-radius:50%;flex:none} #ports .p span:first-of-type{width:46px;color:var(--mute)}
@media (max-width:900px){#lead{max-width:none;right:12px;bottom:auto;top:calc(var(--hd,58px) + var(--hud,0px) + 2px);padding:7px 10px}}`;

export function initCables(ctx) {
  const { net, scene, racks, modelled, toast, light } = ctx;
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const bar = document.createElement('div'); bar.id = 'lead'; document.body.append(bar);
  const dev = new Map(modelled.map(o => [o.name, o]));
  const root = new THREE.Group(); root.name = 'patch-leads'; scene.add(root);
  const RAD = light ? 5 : 7, STEPS = light ? 3 : 5;
  let mode = 'selected', traced = null, tracedAt = null, dirty = true, since = 1, preview = null, aimPt = null;
  try { const m = localStorage.getItem('leads'); if (['selected', 'all', 'off'].includes(m)) mode = m; } catch (e) { /* no storage */ }

  // ---- meshes
  const matAll = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  const all = new THREE.Mesh(new THREE.BufferGeometry(), matAll); all.frustumCulled = false; root.add(all);
  const matHot = new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0.75 });
  const matGhost = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.38, depthTest: false, depthWrite: false });
  const hot = new THREE.Mesh(new THREE.BufferGeometry(), matHot), ghost = new THREE.Mesh(hot.geometry, matGhost); ghost.renderOrder = 8;
  const matPrev = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthTest: false, depthWrite: false, color: 0xa3e635 });
  const prev = new THREE.Mesh(new THREE.BufferGeometry(), matPrev); prev.renderOrder = 8;
  const hand = new THREE.Mesh(new THREE.BufferGeometry(), matHot);
  for (const m of [hot, ghost, prev, hand]) { m.frustumCulled = false; m.visible = false; root.add(m); }
  const pulses = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); m.renderOrder = 9; m.visible = false; root.add(m); return m; });
  const plugEnd = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.009, 0.026), matHot); plugEnd.visible = false; root.add(plugEnd);
  const labels = [0, 1].map(() => makeLabel()); labels.forEach(l => root.add(l.s));
  root.traverse(o => { o.raycast = () => {}; });                       // leads never get in the way of tapping a port

  function makeLabel() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 144; const g = c.getContext('2d');
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.renderOrder = 10; s.visible = false; s.center.set(0.5, -0.35);
    return { s, set(a, b, col) {
      g.clearRect(0, 0, 512, 144); g.fillStyle = '#0f161eee'; g.beginPath(); g.roundRect(3, 3, 506, 138, 26); g.fill(); g.lineWidth = 5; g.strokeStyle = '#' + col.toString(16).padStart(6, '0'); g.stroke();
      g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = '600 52px system-ui,sans-serif'; g.fillText(a, 256, 62, 480); g.fillStyle = '#b8c2cf'; g.font = '42px system-ui,sans-serif'; g.fillText(b, 256, 116, 480); t.needsUpdate = true;
    } };
  }
  // tube along a smoothed path, written into shared arrays
  const _t = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _pt = new THREE.Vector3();
  function tube(pts, r, col, out) {
    const base = out.pos.length / 3; _pt.set(0, 0, 0);
    pts.forEach((p, i) => {
      _t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
      if (!i) _u.set(Math.abs(_t.y) < 0.9 ? 0 : 1, Math.abs(_t.y) < 0.9 ? 1 : 0, 0);
      _u.addScaledVector(_t, -_u.dot(_t)).normalize(); _v.crossVectors(_t, _u);              // carry the frame along so the tube doesn't twist
      for (let k = 0; k < RAD; k++) {
        const a = 2 * Math.PI * k / RAD, x = Math.cos(a), y = Math.sin(a); _p.set(_u.x * x + _v.x * y, _u.y * x + _v.y * y, _u.z * x + _v.z * y);
        out.pos.push(p.x + _p.x * r, p.y + _p.y * r, p.z + _p.z * r); out.nor.push(_p.x, _p.y, _p.z); if (out.col) out.col.push(col.r, col.g, col.b);
      }
      if (i) for (let k = 0; k < RAD; k++) { const n = (k + 1) % RAD, A = base + (i - 1) * RAD, B = base + i * RAD; out.idx.push(A + k, A + n, B + k, A + n, B + n, B + k); }
    });
  }
  function build(mesh, list, r, colours) {
    const out = { pos: [], nor: [], idx: [], col: colours ? [] : null }, c = new THREE.Color();
    list.forEach(({ pts, colour }) => tube(pts, r, c.setHex(colour), out));
    const g = mesh.geometry; g.dispose();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3)); if (colours) g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
    g.setIndex(out.idx); g.boundingSphere = null; g.boundingBox = null;
  }

  // ---- where the ends are
  const moved = (o) => { const u = o.userData; return u.out > 0.01 || u.lift > 0.01 || Math.abs(u.model.spin) > 0.01; };
  function endOf(e) {
    const o = dev.get(e.id), d = o.userData.info, M = o.userData.model, pp = M.model.ports, rear = !pp;
    const l = rear ? new THREE.Vector3(-0.054 + (e.port - 1) * 0.017, 0.018, -d.size[2] - 0.003) : new THREE.Vector3(pp.pos(e.port)[0], pp.pos(e.port)[1], 0.002 + (e.loose ? 0.008 : 0));
    M.holder.updateWorldMatrix(true, false);
    const local = l.clone(), mw = M.holder.matrixWorld, p = l.applyMatrix4(mw), n = new THREE.Vector3(0, 0, rear ? -1 : 1).transformDirection(M.holder.matrixWorld);
    return { p, n, d, rear, up: !rear && pp.up(e.port), moved: moved(o), local, world: (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(mw) };
  }
  function pathOf(lead, ends = lead.ends) { const r = route(lead, endOf(ends[0]), endOf(ends[1]), racks); return { ...r, line: rounded(r.pts, 0.028, STEPS) }; }

  // ---- what is showing
  const isoOk = (l) => { const iso = ctx.iso(); return !iso || l.ends.some(e => e && net.byId.get(e.id).rack === iso); };
  function showing() {
    const sel = ctx.getSel()?.name, out = [];
    for (const l of net.leads) {
      if (l === traced || l.ends.some(e => !e) || !isoOk(l)) continue;
      if (mode === 'all' || l.own || (mode === 'selected' && sel && l.ends.some(e => e.id === sel))) out.push(l);
    }
    return out;
  }
  let hotLine = null, hotLen = 0;
  function rebuild() {
    dirty = false; since = 0;
    build(all, showing().map(l => ({ pts: pathOf(l).line, colour: l.colour })), R, true);
    const held = net.held(), dim = !!(traced || held);
    matAll.transparent = dim; matAll.opacity = dim ? 0.22 : 1; matAll.depthWrite = !dim; matAll.needsUpdate = true;
    hotLine = null;
    if (traced && !net.leads.has(traced)) traced = null;
    if (traced && traced.ends.every(Boolean)) {
      const p = pathOf(traced); hotLine = p.line; hotLen = lengthOf(hotLine); build(hot, [{ pts: hotLine, colour: traced.colour }], R * 1.35);
      setHot(traced.colour);
      traced.ends.forEach((e, i) => { const E = endOf(e), d = E.d; labels[i].set(d.hostname || d.type, portName(d, e.port), traced.colour); labels[i].s.position.copy(E.p).addScaledVector(E.n, 0.05); });
    } else if (held) { setHot(held.colour); const e = held.ends.find(Boolean), E = endOf(e); labels[0].set(E.d.hostname || E.d.type, portName(E.d, e.port), held.colour); labels[0].s.position.copy(E.p).addScaledVector(E.n, 0.05); }
    hot.visible = ghost.visible = !!hotLine; labels[0].s.visible = !!hotLine || !!held; labels[1].s.visible = !!hotLine;
    drawBar(); drawPorts();
  }
  function setHot(c) { matHot.color.setHex(c); matHot.emissive.setHex(c); matGhost.color.setHex(c); }
  const touch = () => { dirty = true; };

  // ---- describing a lead
  function about(l) {
    const p = pathOf(l), m = lengthOf(p.line) + 0.15;                  // a little slack at each end
    return { len: m, buy: leadSize(m), via: p.legs.join(', ') };
  }
  const other = (l, id, port) => l.ends.find(e => e && !(e.id === id && e.port === port));
  const metres = (m) => (m < 9.9 ? (Math.ceil(m * 10 - 0.01) / 10).toFixed(1) : Math.ceil(m)) + ' m';
  const btn = (label, fn, on) => { const b = document.createElement('button'); b.textContent = label; if (on) b.className = 'on'; b.onclick = fn; return b; };
  // Sabotage: how the traced lead compares with the records, as a sentence
  const recordOf = () => { if (!tracedAt) return ''; const i = tracedAt.lastIndexOf(':'), t = ctx.record?.(tracedAt.slice(0, i), +tracedAt.slice(i + 1)) || ''; return t && t.slice(2, 3).toUpperCase() + t.slice(3) + '. '; };
  function drawBar() {
    const held = net.held(), l = held || traced; document.body.classList.toggle('leading', !!l); bar.style.display = l && !document.body.classList.contains('scan') ? 'flex' : 'none'; if (!l) return;
    bar.replaceChildren(); const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = '#' + l.colour.toString(16).padStart(6, '0');
    const tx = document.createElement('div'); tx.className = 'tx'; const a = document.createElement('b'), s = document.createElement('div'); s.className = 's'; tx.append(a, s);
    const bt = document.createElement('div'); bt.className = 'bt'; bar.append(dot, tx, bt);
    if (held) {
      a.textContent = `Lead in hand, plugged into ${net.label(held.ends.find(Boolean))}`; s.textContent = 'Select the other device (tap it, or use Devices) and tap the port for this end.';
      bt.append(btn('Put lead away', drop));
    } else {
      const q = about(l); a.textContent = `${net.label(l.ends[0])} → ${net.label(l.ends[1])}`;
      s.textContent = `${recordOf()}Route: ${q.via}. About ${metres(q.len)}: use a ${q.buy} m lead.${net.up(l.ends[0].id, l.ends[0].port) ? '' : ' Link is down: one plug is loose.'}`;
      const sel = ctx.getSel()?.name, far = l.ends[0].id === sel ? 1 : 0;
      bt.append(btn('Go to other end', () => goEnd(l.ends[far])), btn('Whole route', () => whole(l)), btn('Close', () => { untrace(); }));
    }
  }
  function drawPorts() {
    const el = ctx.portsEl(), o = ctx.getSel(); if (!el) return; const pp = o?.userData.model?.model.ports; const show = pp && !ctx.secret?.(); el.style.display = show ? 'block' : 'none'; if (!show) return;
    const rows = net.ofDevice(o.name).flatMap(l => l.ends.map((e, i) => e?.id === o.name ? { p: e.port, l, to: l.ends[1 - i], loose: e.loose } : null).filter(Boolean)).sort((a, b) => a.p - b.p);
    const open = el.querySelector('details')?.open ?? false; el.replaceChildren(); const det = document.createElement('details'); det.open = open; const sum = document.createElement('summary'); sum.textContent = `${rows.length} of ${pp.n} ports in use: show connections`;
    const pl = document.createElement('div'); pl.className = 'pl';
    for (const r of rows) {
      const b = document.createElement('button'); b.className = 'p' + (r.l === traced ? ' on' : ''); const i = document.createElement('i'); i.style.background = '#' + r.l.colour.toString(16).padStart(6, '0'); const s1 = document.createElement('span'), s2 = document.createElement('span');
      s1.textContent = `Port ${r.p}`; s2.textContent = r.to ? net.label(r.to) : 'in your hand'; b.append(i, s1, s2); b.onclick = () => { if (r.to) trace(r.l, `${o.name}:${r.p}`); }; pl.append(b);
    }
    det.append(sum, pl); el.append(det);
  }

  // ---- views
  function goEnd(e) {
    const E = endOf(e), o = dev.get(e.id); ctx.select(o);
    const side = E.p.x - E.d.center[0] > 0 ? -1 : 1;
    ctx.goView(E.p.clone().addScaledVector(E.n, 0.62).add(new THREE.Vector3(side * 0.1 * Math.abs(E.n.z), 0.16, 0)).toArray(), E.p.toArray()); touch();
  }
  function whole(l) {
    const p = pathOf(l), b = new THREE.Box3().setFromPoints(p.line), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    const E = endOf(l.ends[0]), n = net.byId.get(l.ends[0].id).front_normal[2], cross = net.byId.get(l.ends[0].id).front_normal[2] !== net.byId.get(l.ends[1].id).front_normal[2];
    const w = Math.max(s.x / Math.max(0.5, ctx.aspect()), s.y, 0.7); void E;
    if (cross) ctx.goView([c.x + 2.6 + w * 0.7, 3.6 + w * 0.3, c.z + n * (2.2 + w * 0.6)], [c.x, 1.3, c.z]);
    else ctx.goView([c.x + w * 0.25, c.y + 0.25 + w * 0.12, c.z + n * (0.75 + w * 1.15)], [c.x, c.y, c.z]);
  }

  // ---- actions
  function trace(l, atKey) { traced = l; tracedAt = atKey || null; rebuild(); }
  function untrace() { traced = null; tracedAt = null; rebuild(); }
  function drop() {
    const h = net.held(); preview = null; if (!h) { rebuild(); return; }
    // in a game, somebody else's lead goes back where it came from
    if (h.was && ctx.putBack?.(h) && !net.at(h.was.id, h.was.port)) { net.plug(h, h.was.id, h.was.port); toast(`That lead was in use, so it has gone back into port ${h.was.port}`); }
    else { net.remove(h); toast('Lead put away'); }
    rebuild(); ctx.emit(null, 'away', h.tag);
  }
  function tap(id, port, emit) {
    const q = net.at(id, port), held = net.held(), d = net.byId.get(id), nm = (p) => portName(d, p);
    if (q && q.lead.ends[q.i].loose) { net.reseat(id, port); emit('reseat', port); trace(q.lead, `${id}:${port}`); return `Port ${port}: loose plug pushed home until it clicked – link up`; }
    if (held) {
      if (q && q.lead === held) { const back = held.was && ctx.putBack?.(held); drop(); return back ? null : 'Lead unplugged and put away'; }
      if (q && ctx.exchange?.()) {                                    // Sabotage: this one goes in, and the lead that was there is in your hand
        const out = q.lead; net.unplug(id, port); net.plug(held, id, port); preview = null; traced = null; tracedAt = null; rebuild();
        emit(out.own ? 'unplug_own' : 'unplug', port); emit(held.own ? 'plug' : 'replug', port); const k = linkKey(held); for (const e of held.ends) ctx.emit(e.id, 'link', k);
        return `The lead in your hand is now in port ${port}. The one that was there is in your hand`;
      }
      if (q) return ctx.secret?.() ? `Port ${port} is in use. Pick a free port` : `Port ${port} is in use (it goes to ${net.label(other(q.lead, id, port))}). Pick a free port`;
      net.plug(held, id, port); preview = null; trace(held, null);
      const info = about(held); emit(held.own ? 'plug' : 'replug', port);
      const key = linkKey(held); for (const e of held.ends) ctx.emit(e.id, 'link', key);
      return `Patched: ${net.label(held.ends[0])} to ${net.label(held.ends[1])}. About ${metres(info.len)}: a ${info.buy} m lead`;
    }
    if (!q) { net.start(id, port); traced = null; emit('plug', port); rebuild(); return `Lead plugged into ${nm(port)}. Now tap the port for the other end`; }
    if (traced === q.lead && tracedAt === `${id}:${port}`) {
      const own = q.lead.own; net.unplug(id, port); traced = null; tracedAt = null; emit(own ? 'unplug_own' : 'unplug', port); rebuild();
      return `Port ${port} unplugged. The end is in your hand: tap another port, or put the lead away`;
    }
    trace(q.lead, `${id}:${port}`); return `Port ${port} goes to ${net.label(other(q.lead, id, port))}${ctx.record?.(id, port) ?? ''}. Tap the port again to unplug it`;
  }
  net.tap = tap;
  net.on((ids) => { for (const id of ids) dev.get(id)?.userData.model.model.ports?.sync(); touch(); });

  // ---- pointing: the end in your hand follows the pointer, and a free port under it shows the route it would take
  function aim(point, port) { aimPt = point ? point.clone() : null; const h = net.held(); preview = h && port && !net.at(port.id, port.port) ? port : null; }
  let lastPrev = '';
  function drawHand() {
    const h = net.held(); hand.visible = plugEnd.visible = false; prev.visible = false; if (!h) { lastPrev = ''; return; }
    const e = h.ends.find(Boolean), E = endOf(e);
    if (preview) {
      const k = `${e.id}:${e.port}>${preview.id}:${preview.port}`, ends = h.ends.map(x => x || preview);
      if (k !== lastPrev) { build(prev, [{ pts: pathOf(h, ends).line, colour: h.colour }], R * 1.2); lastPrev = k; }
      prev.visible = true; return;
    }
    lastPrev = '';
    const a = E.p.clone().addScaledVector(E.n, 0.026), a2 = E.p.clone().addScaledVector(E.n, 0.06);
    let z = aimPt; const D = z ? z.distanceTo(a2) : 0;
    if (!z || D > 3.5 || D < 0.03) z = a2.clone().add(new THREE.Vector3(0.05, -0.24, 0)).addScaledVector(E.n, 0.03);
    const sag = 0.05 + 0.12 * Math.min(1.5, z.distanceTo(a2)), mid = a2.clone().lerp(z, 0.5); mid.y -= sag;
    const c = new THREE.CatmullRomCurve3([a, a2, mid, z], false, 'centripetal'); build(hand, [{ pts: c.getPoints(26), colour: h.colour }], R * 1.35); hand.visible = plugEnd.visible = true;
    plugEnd.position.copy(z); plugEnd.lookAt(z.clone().add(c.getTangent(1)));
  }

  // ---- per frame
  let time = 0; const cam = new THREE.Vector3(), pos = new Map();
  function update(dt, camera) {
    time += dt; since += dt; root.visible = ctx.visible(); if (!root.visible) { if (bar.style.display !== 'none') bar.style.display = 'none'; return; }
    // redraw while a device with leads slides out or turns
    for (const o of modelled) { const u = o.userData, s = u.out * 3 + u.lift * 7 + u.model.spin * 11, w = pos.get(o); if (w === undefined || Math.abs(w - s) > 0.02) { pos.set(o, s); if (w !== undefined) dirty = true; } }
    if (dirty && since > 0.06) rebuild();
    drawHand();
    camera.getWorldPosition(cam);
    for (const l of labels) if (l.s.visible) { const k = Math.max(0.03, cam.distanceTo(l.s.position) * 0.115); l.s.scale.set(k, k * 144 / 512, 1); }
    pulses.forEach((m, i) => {
      m.visible = !!hotLine; if (!hotLine) return;
      let s = ((time * 0.7 / Math.max(hotLen, 1.2) + i / pulses.length) % 1) * hotLen, k = 1;
      for (; k < hotLine.length - 1; k++) { const L = hotLine[k].distanceTo(hotLine[k - 1]); if (s <= L) break; s -= L; }
      const L = hotLine[k].distanceTo(hotLine[k - 1]) || 1; m.position.lerpVectors(hotLine[k - 1], hotLine[k], Math.min(1, s / L));
      m.scale.setScalar(Math.max(1, cam.distanceTo(m.position) * 0.6));
    });
  }

  // ---- show: selected device / all / off
  const NAMES = { selected: 'Leads: selected', all: 'Leads: all', off: 'Leads: off' }, bLeads = document.getElementById('bLeads');
  const label = () => { bLeads.textContent = NAMES[mode]; bLeads.classList.toggle('on', mode === 'all'); };
  function setMode(m) { mode = m; try { localStorage.setItem('leads', m); } catch (e) { /* no storage */ } label(); touch(); }
  bLeads.onclick = () => setMode({ selected: 'all', all: 'off', off: 'selected' }[mode]); label();
  addEventListener('keydown', e => { if (e.key === 'Escape') { if (net.held()) drop(); else if (traced) untrace(); } });

  return {
    update, touch, aim, tap, trace, untrace, drop, setMode, mode: () => mode, held: () => net.held(), traced: () => traced, goEnd, whole,
    // scenarios: back to the starting leads, then free or loosen the ports the task needs
    prepare(list) { traced = null; tracedAt = null; preview = null; net.reset(); for (const [o, f] of list) { if (f.free) net.free(o.name, f.free); if (f.loose) for (const p of f.loose) net.loosen(o.name, p); } touch(); },
    portTip(id, port) { const q = net.at(id, port); if (!q) return net.held() ? `Port ${port}: free, tap to connect` : `Port ${port}: free`; const t = other(q.lead, id, port); if (t && ctx.secret?.()) return `Port ${port}: in use`; return `Port ${port} → ${t ? net.label(t) : 'lead in your hand'}`; },
    vrInfo() {
      const h = net.held(); if (h) return { held: true, title: 'Lead in hand', text: `Plugged into ${net.label(h.ends.find(Boolean))}. Point at the port for the other end and pull the trigger.` };
      if (!traced) return null; const q = about(traced); return { held: false, title: 'Patch lead', text: `${net.label(traced.ends[0])} to ${net.label(traced.ends[1])}. ${recordOf()}Route: ${q.via}. About ${metres(q.len)}: use a ${q.buy} m lead.` };
    },
    _test: { all, hot, root, showing: () => showing().length, tris: () => (all.geometry.index?.count || 0) / 3 },
  };
}
