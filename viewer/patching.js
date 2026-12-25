// The path each patch lead takes through the racks. Which port is connected to which is in net.js.
import * as THREE from 'three';
export * from './net.js';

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
