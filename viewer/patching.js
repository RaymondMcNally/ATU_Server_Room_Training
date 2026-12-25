// The room's patching: which port is connected to which, and the path each lead takes through the racks.
// A lead has two ends. An end is { id: device id, port: number, loose?: true } or null while it is in your hand.
// Ports on patch panels and switches read their plugs and link lights from here (viewer/equipment.js, portPanel);
// viewer/cables.js draws the leads and handles tapping, tracing and unplugging them.
import * as THREE from 'three';
import { classify } from './equipment.js';

const COLOURS = [0x3b82f6, 0xeab308, 0xef4444, 0x22c55e, 0xd946ef, 0xe5e7eb];
export const OWN_COLOUR = 0xa3e635;           // leads you add yourself: lime, so they stand out from the existing ones
const LENGTHS = [0.5, 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30];   // patch leads you can actually buy (m)

const kindOf = (d) => classify(d.type)?.kind;
export const portCount = (d) => { const c = classify(d.type); return c?.kind === 'switch' ? c.ports : c?.kind === 'patch' ? 24 : c?.kind === 'server' ? 4 : 0; };
// what a port is called on the labels: servers have network ports at the rear
export const portName = (d, p) => kindOf(d) === 'server' ? `network port ${p}` : `port ${p}`;

export function createNet(devs) {
  const byId = new Map(devs.map(d => [d.id, d]));
  const at = new Map();                       // "id:port" -> { lead, i }
  const leads = new Set(), listeners = new Set();
  let seq = 0;
  const key = (id, port) => id + ':' + port;
  const changed = (...ids) => { for (const f of listeners) f(new Set(ids)); };
  function make(a, b, colour, own = false) {
    const lead = { n: ++seq, ends: [a && { ...a }, b && { ...b }], colour, own };
    leads.add(lead); lead.ends.forEach((e, i) => { if (e) at.set(key(e.id, e.port), { lead, i }); });
    return lead;
  }
  function removeQuiet(lead) { for (const e of lead.ends) if (e) at.delete(key(e.id, e.port)); leads.delete(lead); return lead.ends.filter(Boolean).map(e => e.id); }

  // The starting point, the same every time: about half the ports in use. Switch ports go in turn to a patch panel
  // port and to a server, taking the nearest free one (same rack, then along the row).
  function baseline() {
    leads.clear(); at.clear(); seq = 0;
    const rackNo = (d) => +d.rack.slice(1), far = (a, b) => (a.rack[0] === b.rack[0] ? 0 : 100) + Math.abs(rackNo(a) - rackNo(b)) + Math.abs(a.u_bottom - b.u_bottom) / 100;
    const used = (d, share) => { let s = d.u_bottom * 31 + d.rack.charCodeAt(1) * 7 + d.rack.charCodeAt(0); const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280); const o = []; for (let p = 1; p <= portCount(d); p++) if (r() < share) o.push(p); return o; };
    const panels = devs.filter(d => kindOf(d) === 'patch').map(d => ({ d, free: used(d, 0.5) }));
    const servers = devs.filter(d => kindOf(d) === 'server').map(d => ({ d, free: [1, 2] }));
    const take = (pool, d, spread) => { const c = pool.filter(q => q.free.length && q.d.rack[0] === d.rack[0]).sort((a, b) => spread ? b.free.length - a.free.length : far(a.d, d) - far(b.d, d))[0]; return c ? { id: c.d.id, port: c.free.shift() } : null; };
    // one lead per switch per round, so every switch gets its share; now and then one goes to the emptiest panel in the row
    const switches = devs.filter(d => kindOf(d) === 'switch').map(d => ({ d, ports: used(d, portCount(d) > 24 ? 0.32 : 0.5) }));
    for (let j = 0; j < 48; j++) switches.forEach(({ d, ports }, k) => {
      const p = ports[j]; if (!p) return;
      const b = j % 3 === 2 ? take(servers, d) || take(panels, d) : take(panels, d, j % 4 === 3) || take(servers, d);
      if (b) make({ id: d.id, port: p }, b, COLOURS[(k + (kindOf(byId.get(b.id)) === 'server' ? 3 : 0) + (j % 7 === 6 ? 1 : 0)) % COLOURS.length]);
    });
  }
  baseline();

  const net = {
    leads, byId,
    on(f) { listeners.add(f); },
    at: (id, port) => at.get(key(id, port)) || null,
    // a link is up when both ends are plugged in and neither is loose
    up(id, port) { const q = net.at(id, port); return !!q && q.lead.ends.every(e => e && !e.loose); },
    ofDevice: (id) => [...leads].filter(l => l.ends.some(e => e?.id === id)),
    held: () => [...leads].find(l => l.ends.some(e => !e)) || null,
    reset() { baseline(); changed(...byId.keys()); },
    // scenario set-up: make ports free, or leave one with a plug that isn't pushed home
    free(id, ports) { const ids = [id]; for (const p of ports) { const q = net.at(id, p); if (q) ids.push(...removeQuiet(q.lead)); } changed(...ids); },
    loosen(id, port) {
      let q = net.at(id, port);
      if (!q) {
        const d = byId.get(id), s = devs.find(x => kindOf(x) === 'server' && x.rack[0] === d.rack[0] && [3, 4, 1, 2].some(p => !net.at(x.id, p)));
        if (!s) return; make({ id, port }, { id: s.id, port: [3, 4, 1, 2].find(p => !net.at(s.id, p)) }, COLOURS[0]); q = net.at(id, port);
      }
      q.lead.ends[q.i].loose = true; changed(id);
    },
    reseat(id, port) { const q = net.at(id, port); if (q) { delete q.lead.ends[q.i].loose; changed(id); } },
    start(id, port) { const l = make({ id, port }, null, OWN_COLOUR, true); changed(id); return l; },
    plug(lead, id, port) { const i = lead.ends.findIndex(e => !e); lead.ends[i] = { id, port }; at.set(key(id, port), { lead, i }); changed(id, ...lead.ends.map(e => e.id)); },
    unplug(id, port) { const q = net.at(id, port); if (!q) return null; q.lead.ends[q.i] = null; at.delete(key(id, port)); changed(id, ...q.lead.ends.filter(Boolean).map(e => e.id)); return q.lead; },
    remove(lead) { changed(...removeQuiet(lead)); },
    label(e) { const d = byId.get(e.id); return `${d.hostname || d.type} ${portName(d, e.port)}`; },
  };
  return net;
}
export const linkKey = (lead) => lead.ends.map(e => `${e.id}:${e.port}`).sort().join('=');
export const leadSize = (m) => LENGTHS.find(l => l >= m) || Math.ceil(m);

// ---------------------------------------------------------------- the path of a lead
// Leads run as they do in the real room: out of the port, along to the gap at the side of the rack, up or down that
// gap, and along the top from rack to rack. Between the two rows they cross over the hot aisle, above the racks.
// `end` is { p: port mouth, n: outward direction, d: device, up: leaves upwards, rear: at the back, moved: slid out or on
// the bench, local: the port in the device's own coordinates, world(x, y, z): those coordinates in the room }.
const RUN = { side: 0.291, front: 0.045, top: 1.915, over: 2.04 };
const jit = (n, k) => (((n * 7919 + k * 104729) % 1000) / 1000 - 0.5) * 2;       // steady per-lead spread, so bundles look like bundles
export function rackOf(d, racks) { const r = racks.find(q => q.id === d.rack); return { x: r.center_x, n: d.front_normal[2], front: d.center[2] + d.front_normal[2] * d.size[2] / 2 }; }

export function route(lead, A, B, racks) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), n = lead.n, legs = [];
  const RA = rackOf(A.d, racks), RB = rackOf(B.d, racks), sameRack = A.d.rack === B.d.rack, sameRow = RA.n === RB.n;
  // which side of each rack: the nearer one for a lead inside a rack, towards the other rack otherwise
  let sA, sB;
  if (sameRack) { const m = (A.rear ? 0 : A.p.x - RA.x) + (B.rear ? 0 : B.p.x - RB.x); sA = sB = m >= 0 ? 1 : -1; }
  else { sA = Math.abs(RB.x - RA.x) < 0.3 ? (A.p.x >= RA.x ? 1 : -1) : Math.sign(RB.x - RA.x); sB = Math.abs(RB.x - RA.x) < 0.3 ? sA : -sA; }
  const lane = (R, s, y) => V(R.x + s * (RUN.side + jit(n, 1) * 0.02), y, R.front + R.n * (RUN.front + jit(n, 2) * 0.014));
  const leave = (E, R, s) => {
    const o = E.n, out = [E.p.clone().addScaledVector(o, 0.026), E.p.clone().addScaledVector(o, 0.044 + (n % 5) * 0.0035)];
    const bottom = E.d.center[1] - E.d.size[1] / 2, topY = E.d.center[1] + E.d.size[1] / 2;
    if (E.moved) {                                                    // slid out or on the bench: round the side of the device and back to the rack
      const away = o.z * R.n > 0, L = E.local, gap = 0.265 + (n % 6) * 0.0045, lift = L.y - 0.004 - (n % 5) * 0.003;
      const w = E.world(1, 0, 0).x - E.world(0, 0, 0).x > 0 ? s : -s, z1 = L.z + (E.rear ? -1 : 1) * (0.06 + (n % 5) * 0.004);
      out[1] = E.world(L.x, lift, z1);
      out.push(E.world(w * gap, lift, z1));
      if (away) out.push(E.world(w * gap, lift, E.rear ? 0.06 : -E.d.size[2] - 0.05));
      return { pts: out, y: bottom };
    }
    // the top row of a switch leaves upwards, everything else downwards, clear of the port numbers
    const y = E.up ? topY + 0.002 + (n % 7) * 0.0013 : bottom - 0.001 - (n % 7) * 0.0013;
    out.push(V(out[1].x, y, out[1].z));
    if (E.rear) { const x = R.x + s * (RUN.side + jit(n, 3) * 0.012); out.push(V(x, y, out[1].z)); return { pts: out, y }; }
    out.push(V(R.x + s * (RUN.side + jit(n, 1) * 0.02), y, out[1].z)); return { pts: out, y };
  };
  const a = leave(A, RA, sA), b = leave(B, RB, sB), mid = [];
  if (sameRack) mid.push(lane(RA, sA, a.y), lane(RB, sB, b.y));
  else {
    const y = sameRow ? RUN.top + jit(n, 4) * 0.022 : RUN.over + jit(n, 4) * 0.012;
    mid.push(lane(RA, sA, a.y), lane(RA, sA, y));
    if (!sameRow) mid.push(V(lane(RB, sB, y).x, y, lane(RA, sA, y).z));
    mid.push(lane(RB, sB, y), lane(RB, sB, b.y));
  }
  const pts = [...a.pts, ...mid, ...b.pts.reverse()].filter((p, i, q) => !i || p.distanceTo(q[i - 1]) > 0.004);
  // describe it for the student
  const sideName = (R, s) => (s * R.n > 0 ? 'right' : 'left');        // as you face the front of the rack
  if (sameRack) legs.push(`down the ${sideName(RA, sA)}-hand side of rack ${A.d.rack}`);
  else legs.push(`up the ${sideName(RA, sA)} side of ${A.d.rack}`, sameRow ? 'along the top of the racks' : 'over the hot aisle', `down the ${sideName(RB, sB)} side of ${B.d.rack}`);
  return { pts, legs };
}
// round the corners of a path; returns the points of the smooth line
export function rounded(pts, r = 0.028, steps = 5) {
  const out = [pts[0].clone()];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], u = pts[i - 1].clone().sub(p), v = pts[i + 1].clone().sub(p), lu = u.length(), lv = v.length();
    const c = Math.min(r, lu * 0.48, lv * 0.48); u.multiplyScalar(c / lu); v.multiplyScalar(c / lv);
    const a = p.clone().add(u), b = p.clone().add(v);
    for (let k = 0; k <= steps; k++) { const t = k / steps, s = 1 - t; out.push(new THREE.Vector3().addScaledVector(a, s * s).addScaledVector(p, 2 * s * t).addScaledVector(b, t * t)); }
  }
  out.push(pts[pts.length - 1].clone());
  return out;
}
export const lengthOf = (pts) => pts.reduce((s, p, i) => i ? s + p.distanceTo(pts[i - 1]) : 0, 0);
