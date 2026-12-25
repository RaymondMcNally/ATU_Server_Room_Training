// Procedural rack equipment with working parts.
// Local frame for every model: x across the rack (ears at ±0.2413 m), y up from the device
// bottom, front face at z = 0, body running back to z = -depth.
//
// build(info, opts) returns a model:
//   { group, parts, click(part, hit) -> message, update(dt), tick(dt), reset(), benchDetail }
// For servers the rack version is a light shell; call build(info, {detail:true}) for the bench.
// loadAssets() fetches the detailed models (models/assets) that dress these; see tools/blender.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const U = 0.04445;
const W = 0.434, EAR = 0.2413;

// ---------------------------------------------------------------- classification
export function classify(type) {
  const t = type.toLowerCase();
  if (t.includes('loose')) return null;
  if (t.includes('server')) return { kind: 'server', style: t.includes('dell') ? 'dell' : t.includes('hpe') ? 'hpe' : 'generic' };
  if (t.includes('patch panel')) return { kind: 'patch' };
  if (t.includes('switch')) return { kind: 'switch', ports: t.includes('48') ? 48 : 24 };
  if (t.includes('battery')) return { kind: 'battery' };
  if (t.includes('ups')) return { kind: 'ups' };
  if (t.includes('enclosure')) return { kind: 'enclosure' };
  if (t.includes('lab')) return { kind: 'appliance', style: 'lab' };
  if (t.includes('shelf')) return { kind: 'shelf' };
  return { kind: 'appliance', style: t.includes('chassis') ? 'chassis' : 'generic' };
}

// ---------------------------------------------------------------- textures
const texCache = {};
function canvasTex(key, w, h, draw) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (texCache[key] = t);
}
function bezelTex(style, aspect) {
  const w = 1024, h = Math.max(80, Math.round(w / aspect));
  return canvasTex(`bezel-${style}-${h}`, w, h, (g) => {
    if (style === 'hpe') {
      g.fillStyle = '#1b1d21'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a2d33';
      for (let x = 20; x < w - 20; x += 22) g.fillRect(x, h * 0.12, 12, h * 0.76);
      g.fillStyle = '#01a982'; g.fillRect(w / 2 - 90, h / 2 - h * 0.09, 180, h * 0.18);
      return;
    }
    if (style === 'generic') {
      g.fillStyle = '#202328'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0c0e';
      for (let y = 10; y < h - 6; y += 12) for (let x = 14 + ((y / 12) % 2) * 6; x < w - 10; x += 12) { g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); }
      g.fillStyle = '#2b2f35'; g.fillRect(w / 2 - 100, h / 2 - 22, 200, 44);
      g.fillStyle = '#cfd5dc'; g.font = '600 26px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SERVER', w / 2, h / 2 + 1);
      return;
    }
    g.fillStyle = '#1a1c20'; g.fillRect(0, 0, w, h);
    const r = Math.min(30, h / 3.2), dx = r * 1.5, dy = Math.sqrt(3) * r;
    g.lineWidth = Math.max(3, r / 6); g.strokeStyle = '#aeb6c0';
    for (let col = -1; col < w / dx + 1; col++) for (let row = -1; row < h / dy + 1; row++) {
      const cx = col * dx, cy = row * dy + (col % 2 ? dy / 2 : 0);
      if (Math.abs(cx - w / 2) < 120 && Math.abs(cy - h / 2) < r * 1.3) continue;
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; g.lineTo(cx + (r - 4) * Math.cos(a), cy + (r - 4) * Math.sin(a)); }
      g.closePath(); g.stroke();
    }
    g.fillStyle = '#2a2d33'; g.fillRect(w / 2 - 110, h / 2 - r, 220, 2 * r);
    g.fillStyle = '#d7dde4'; g.font = `600 ${Math.round(r * 0.95)}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SERVER', w / 2, h / 2 + 1);
  });
}
const grilleTex = () => canvasTex('grille', 256, 64, (g, w, h) => {
  g.fillStyle = '#26292e'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0c0e';
  for (let y = 6; y < h - 4; y += 7) for (let x = 6 + ((y / 7) % 2) * 3; x < w * 0.72; x += 7) { g.beginPath(); g.arc(x, y, 2.3, 0, 7); g.fill(); }
});
const ventTex = () => canvasTex('vent', 512, 128, (g, w, h) => {
  g.fillStyle = '#2c3036'; g.fillRect(0, 0, w, h); g.fillStyle = '#0c0d0f';
  for (let y = 8; y < h - 6; y += 10) for (let x = 8 + ((y / 10) % 2) * 5; x < w - 6; x += 10) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
});
const labelTex = () => canvasTex('label', 256, 128, (g, w, h) => {
  g.fillStyle = '#e9ecef'; g.fillRect(0, 0, w, h); g.fillStyle = '#222';
  g.font = '600 22px system-ui,sans-serif'; g.fillText('Asset tag', 14, 34);
  g.font = '18px ui-monospace,monospace'; g.fillText('ATU-TRAIN', 14, 66);
  for (let i = 0; i < 46; i++) g.fillRect(14 + i * 5, 84, (i * 7) % 3 + 1, 30);
});
const boardTex = () => canvasTex('board', 512, 512, (g, w, h) => {
  g.fillStyle = '#1d5a39'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2f7a50'; g.lineWidth = 2;
  for (let i = 0; i < 60; i++) { g.beginPath(); const x = (i * 97) % w, y = (i * 53) % h; g.moveTo(x, y); g.lineTo(x + 40 + (i % 5) * 20, y); g.lineTo(x + 40 + (i % 5) * 20, y + 30); g.stroke(); }
});
const labPanelTex = () => canvasTex('lab', 1024, 256, (g, w, h) => {
  g.fillStyle = '#244a8c'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7fa6e6'; g.lineWidth = 3; g.strokeRect(20, 20, w - 40, h - 40);
  g.fillStyle = '#0e1a2e'; g.fillRect(60, 60, 260, 110);
  g.fillStyle = '#5ef08f'; g.font = '600 34px ui-monospace,monospace'; g.fillText('CH1 12.0V', 80, 110); g.fillText('CH2  5.0V', 80, 152);
  g.fillStyle = '#dbe6f7'; g.font = '600 26px system-ui,sans-serif'; g.fillText('LAB TRAINER', 380, 80);
  g.font = '20px system-ui,sans-serif';
  ['IN', 'OUT', 'CLK', 'GND'].forEach((s, i) => g.fillText(s, 380 + i * 140, 215));
});
const portStripTex = (n) => canvasTex('strip' + n, 1024, 64, (g, w, h) => {
  g.fillStyle = '#f1f3f5'; g.fillRect(0, 0, w, h); g.fillStyle = '#20242a';
  g.font = '600 26px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < n; i++) g.fillText(String(i + 1), (i + 0.5) * w / n, h / 2);
});
function lcdTex(lines, warn) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = warn ? '#3a2306' : '#0c2a1a'; g.fillRect(0, 0, 256, 96);
  g.fillStyle = warn ? '#ffb347' : '#7dffb0'; g.font = '600 24px ui-monospace,monospace';
  lines.forEach((l, i) => g.fillText(l, 12, 34 + i * 32));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Hostname stickers, as a label printer would make them (horizontal, or vertical for rack ears)
const stickerCache = {};
function stickerMat(text, vertical = false) {
  const k = text + (vertical ? '|v' : '');
  if (stickerCache[k]) return stickerCache[k];
  const c = document.createElement('canvas'); c.width = vertical ? 64 : 320; c.height = vertical ? 320 : 64;
  const g = c.getContext('2d'); g.fillStyle = '#f6f6f2'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#111'; g.font = '700 38px ui-monospace,Menlo,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (vertical) { g.translate(32, 160); g.rotate(-Math.PI / 2); g.fillText(text, 0, 2); } else g.fillText(text, 160, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (stickerCache[k] = Object.assign(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), { userData: { keep: true } }));
}
function earSticker(group, info, H) {
  if (!info.hostname) return;
  group.add(box(0.019, Math.min(0.095, H - 0.006), 0.0006, stickerMat(info.hostname, true), -EAR + 0.012, H / 2, 0.0045));
}
const PWR_OFF = 0x0a0a0a, AMBER = 0xffa020;
// Fault lights blink amber (about 1 Hz), as on real equipment, so a fault can be spotted from across the room.
function blinker() {
  const items = []; let t = 0;
  return {
    add(mesh, active, steady) { items.push({ mesh, active, steady }); },
    tick(dt) {
      t += dt; const lit = (t % 1) < 0.55;
      for (const it of items) if (it.active()) it.mesh.material = ledMat(lit ? AMBER : PWR_OFF);
      else if (it.steady) it.mesh.material = ledMat(it.steady());
    },
  };
}

// ---------------------------------------------------------------- materials & helpers
let MAT = null;
function mats() {
  if (MAT) return MAT;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  MAT = {
    chassis: std({ color: 0x3a3e45, metalness: 0.7, roughness: 0.42 }),
    lid: std({ color: 0x4a4f57, metalness: 0.75, roughness: 0.35 }),
    face: std({ color: 0x24272c, metalness: 0.5, roughness: 0.5 }),
    ear: std({ color: 0x23262b, metalness: 0.4, roughness: 0.5 }),
    silver: std({ color: 0xb8bec6, metalness: 0.9, roughness: 0.25 }),
    alu: std({ color: 0xc9ced4, metalness: 0.85, roughness: 0.3 }),
    disk: std({ color: 0x6f757e, metalness: 0.7, roughness: 0.45 }),
    grille: std({ map: grilleTex(), metalness: 0.5, roughness: 0.5 }),
    vent: std({ map: ventTex(), metalness: 0.5, roughness: 0.5 }),
    label: std({ map: labelTex(), roughness: 0.8 }),
    board: std({ map: boardTex(), roughness: 0.7 }),
    lab: std({ map: labPanelTex(), roughness: 0.55 }),
    dimm: std({ color: 0x1f2226, metalness: 0.6, roughness: 0.4 }),
    gold: std({ color: 0xc9a227, metalness: 1, roughness: 0.3 }),
    fan: std({ color: 0x101113, roughness: 0.7 }),
    blade: std({ color: 0x2b2e33, roughness: 0.6 }),
    psu: std({ color: 0x2e3136, metalness: 0.6, roughness: 0.45 }),
    port: std({ color: 0x050506, roughness: 0.9 }),
    blue: std({ color: 0x2a62c9, roughness: 0.5 }),
    orange: std({ color: 0xe0782a, roughness: 0.5 }),
    battery: std({ color: 0x1c1e22, roughness: 0.6 }),
    batteryNew: std({ color: 0x2f3a4a, roughness: 0.5 }),
    shelf: std({ color: 0x1b1d21, metalness: 0.5, roughness: 0.5 }),
    white: std({ color: 0xe8eaed, roughness: 0.6 }),
    plug: std({ color: 0xffffff, roughness: 0.5 }),
    knob: std({ color: 0xd9dde2, metalness: 0.6, roughness: 0.35 }),
    bnc: std({ color: 0xb59a4a, metalness: 0.9, roughness: 0.3 }),
  };
  for (const k of ['chassis', 'lid', 'face', 'psu', 'shelf', 'ear', 'disk']) MAT[k].envMapIntensity = 0.35;
  MAT.chassis.metalness = 0.55; MAT.lid.metalness = 0.6;
  return MAT;
}
const ledCache = {};
const ledMat = (hex) => ledCache[hex] ??= Object.assign(new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 2.2, roughness: 0.3 }), { userData: { keep: true, led: true } });
const G = {};
const geo = (w, h, d) => G[`${w},${h},${d}`] ??= new THREE.BoxGeometry(w, h, d);
function box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(geo(w, h, d), mat); m.position.set(x, y, z); return m; }
function cyl(r, len, mat, x, y, z) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); return m; }

function part(name, off, opts = {}) {
  const g = new THREE.Group(); g.name = name;
  g.userData.part = { name, off: off ? new THREE.Vector3(...off) : null, k: 0, target: 0, ...opts };
  return g;
}
export function partOf(obj) { while (obj && !obj.userData.part) obj = obj.parent; return obj; }

// Shared bits every model gets: ears, a chassis shell or tub, and the part animator.
// A part moves between home and home+off (or to an absolute bench position `to`, optionally turned to `rotTo`),
// on a small arc when it is set aside. `subs` are child pieces that turn with it (drive handles, clips, latches).
function base(info) {
  const H = info.height_u * U - 0.0014, D = info.size[2];
  const group = new THREE.Group(), parts = [];
  const add = (p) => {
    const P = p.userData.part;
    P.home = p.position.clone(); P.homeQ = p.quaternion.clone();
    if (P.to) { P.off = new THREE.Vector3(...P.to).sub(P.home); P.arc ??= 0.12; }
    if (P.rotTo) P.rotQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...P.rotTo)).premultiply(P.homeQ);
    group.add(p); parts.push(p); return p;
  };
  const ears = () => {
    const M = mats();
    group.add(box(0.024, H, 0.004, M.ear, -EAR + 0.012, H / 2, 0.002));
    group.add(box(0.024, H, 0.004, M.ear, EAR - 0.012, H / 2, 0.002));
  };
  function pose(p) {
    const P = p.userData.part, k = P.k;
    if (P.off) { p.position.copy(P.home).addScaledVector(P.off, k); if (P.arc) p.position.y += Math.sin(Math.PI * k) * P.arc; }
    if (P.rotQ) p.quaternion.slerpQuaternions(P.homeQ, P.rotQ, k);
    if (P.subs) for (const sb of P.subs) sb.obj.rotation[sb.axis] = sb.base + sb.angle * Math.min(1, k * (sb.speed || 1));
  }
  function update(dt) {
    for (const p of parts) {
      const P = p.userData.part;
      if (Math.abs(P.k - P.target) > 1e-4) {
        P.k += (P.target - P.k) * Math.min(1, dt * 7);
        if (Math.abs(P.k - P.target) < 0.002) P.k = P.target;
        pose(p);
      } else if (P.pulseBack && P.target === 1) { P.target = 0; P.pulseBack = false; }
      if (P.rotor && !P.target && !P.stopped && info.power !== false) P.rotor.rotation.z += dt * 40;
    }
  }
  function reset() { for (const p of parts) { const P = p.userData.part; P.k = P.target = 0; pose(p); } }
  return { H, D, group, parts, add, ears, update, reset };
}
// Bench positions (device-local metres): the bench spans x ±0.75 around the device.
const ASIDE = { bezel: [0.5, 0.008, -0.12], lidX: -0.5, heatsink: [[0.5, 0.004, -0.36], [0.5, 0.004, -0.5]] };
// Simple tub (floor, sides, rear) for models that open up on the bench.
function tub(b, rearCutH = 0) {
  const M = mats(), { H, D, group } = b;
  group.add(box(W, 0.0015, D, M.chassis, 0, 0.00075, -D / 2));
  group.add(box(0.0015, H - 0.002, D, M.chassis, -W / 2, H / 2, -D / 2));
  group.add(box(0.0015, H - 0.002, D, M.chassis, W / 2, H / 2, -D / 2));
  group.add(box(W, H - rearCutH, 0.0015, M.chassis, 0, rearCutH + (H - rearCutH) / 2, -D));
  if (rearCutH) group.add(box(0.25, rearCutH, 0.0015, M.chassis, 0, rearCutH / 2, -D));
}
function lidPart(b, label = null) {
  const M = mats(), { H, D } = b;
  const lid = part('Top cover', null, { kind: 'lid', to: [ASIDE.lidX, 0.002, -D / 2] });
  lid.position.set(0, H - 0.00075, -D / 2);
  lid.add(box(W + 0.002, 0.0015, D, M.lid, 0, 0, 0));
  lid.add(box(W + 0.002, 0.012, 0.0015, M.lid, 0, -0.006, -D / 2));
  lid.add(box(0.18, 0.0004, 0.13, label || M.label, 0.08, 0.0012, D / 2 - 0.3));
  const latch = new THREE.Group(); latch.position.set(-0.11, 0.001, D / 2 - 0.09);
  latch.add(box(0.07, 0.004, 0.026, M.blue, 0, 0.002, -0.013)); lid.add(latch);
  lid.userData.part.subs = [{ obj: latch, axis: 'x', base: 0, angle: -0.9, speed: 3 }];
  return b.add(lid);
}
function psuPart(b, i, x, h, extra = 0.24) {
  const M = mats(), { D } = b;
  const p = part('PSU ' + i, [0, 0, -extra], { kind: 'psu' });
  p.position.set(x, h / 2 + 0.003, -D + 0.12);
  p.add(box(0.086, h, 0.25, M.psu, 0, 0, 0));
  p.add(box(0.086, h, 0.003, M.grille, 0, 0, -0.126));
  p.add(box(0.012, Math.min(0.03, h - 0.006), 0.02, M.orange, 0.03, 0, -0.135));
  p.add(box(0.014, 0.01, 0.006, M.port, -0.025, h * 0.15, -0.128));
  p.add(box(0.004, 0.004, 0.002, ledMat(0x37d66b), -0.03, -h / 2 + 0.006, -0.128));
  return b.add(p);
}
// Generic click handling shared by most models, with the real assembly order:
// cover → air shroud → heatsinks / memory; refit in reverse.
function commonClick(P, st, emit) {
  if (P.kind === 'lid') {
    if (P.target) {
      if (st.shroudOff) return 'Refit the air shroud before the cover';
      if (st.fansOut) return 'Refit all the fans before the cover';
      if (st.risersOut) return 'Refit the riser before the cover';
    }
    P.target = P.target ? 0 : 1; st.lid = !!P.target; emit(st.lid ? 'lid_open' : 'lid_closed');
    return st.lid ? 'Cover removed and set on the bench' : 'Cover refitted';
  }
  if (P.kind === 'psu') { P.target = P.target ? 0 : 1; emit('psu'); return P.target ? `${P.name} pulled (the redundant supply keeps it running)` : `${P.name} refitted`; }
  const need = P.needs || (P.needsLid ? 'lid' : null);
  if (need && !st.lid) return 'Remove the top cover first';
  if (need === 'shroud' && !st.shroudOff) return 'Remove the air shroud first';
  if (P.kind === 'shroud') {
    if (P.target && st.heatsinksOut) return 'Refit the heatsinks before the air shroud';
    P.target = P.target ? 0 : 1; st.shroudOff = !!P.target; emit(st.shroudOff ? 'shroud_off' : 'shroud_on');
    return st.shroudOff ? 'Air shroud lifted out' : 'Air shroud refitted';
  }
  if (P.kind === 'heatsink') {
    P.target = P.target ? 0 : 1; st.heatsinksOut += P.target ? 1 : -1; emit(P.target ? 'heatsink_off' : 'heatsink_on');
    return P.target ? `${P.name} unscrewed and set on the bench – CPU exposed` : `${P.name} refitted and screws tightened`;
  }
  if (P.kind === 'fan') { P.target = P.target ? 0 : 1; st.fansOut = (st.fansOut || 0) + (P.target ? 1 : -1); emit('fan'); return P.target ? `${P.name} lifted out` : `${P.name} refitted`; }
  if (P.kind === 'riser') { P.target = P.target ? 0 : 1; st.risersOut = (st.risersOut || 0) + (P.target ? 1 : -1); emit('riser'); return P.target ? `${P.name} lifted out with its card` : `${P.name} refitted`; }
  if (P.kind === 'dimm') { P.target = 1; P.pulseBack = true; emit('dimm', P.name); return `${P.name}: clips opened, module reseated`; }
  if (P.kind === 'module') { P.target = P.target ? 0 : 1; emit('module'); return P.target ? `${P.name} pulled out` : `${P.name} reinserted`; }
  if (P.kind === 'infotag') { P.target = P.target ? 0 : 1; emit('infotag'); return P.target ? 'Information tag pulled out (service tag and iDRAC details)' : 'Information tag pushed back'; }
  return null;
}

// ---------------------------------------------------------------- servers
const serverFault = (F) => !!F && (F.drive != null || F.psu != null || F.fan != null || F.dimm != null);
function serverLight(info, style, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  const F = info.faults || {}, fault = serverFault(F);
  group.add(box(W, H, D, M.chassis, 0, H / 2, -D / 2));
  b.ears();
  const bm = new THREE.MeshStandardMaterial({ map: bezelTex(style, 0.41 / (H - 0.006)), metalness: 0.3, roughness: 0.5 });
  group.add(box(0.41, H - 0.006, 0.012, bm, 0, H / 2, 0.012));
  if (info.hostname) group.add(box(0.085, 0.017, 0.0006, stickerMat(info.hostname), -0.15, H / 2, 0.0185));
  const idLed = box(0.004, 0.004, 0.002, ledMat(0x3d9bff), -EAR + 0.012, H - 0.01, 0.005); group.add(idLed);
  const sys = box(0.016, 0.006, 0.002, ledMat(0x3d9bff), -EAR + 0.012, 0.009, 0.006); group.add(sys);
  // status light strip along the bottom of the bezel: blue when healthy, blinking amber on a fault
  const strip = box(0.3, 0.0028, 0.001, ledMat(0x3d9bff), 0.02, 0.0055, 0.0186); group.add(strip);
  const bl = blinker(), on = () => info.power !== false;
  const pw = part('Power button', null, { kind: 'power' });
  pw.position.set(EAR - 0.012, H - 0.011, 0.005);
  pw.add(cyl(0.0055, 0.004, M.face, 0, 0, 0));
  const ring = cyl(0.0042, 0.005, ledMat(0x37d66b), 0, 0, 0.001); pw.add(ring);
  add(pw);
  // rear: power-supply status LEDs (seen from the hot aisle)
  [-0.168, 0.168].forEach((x, i) => {
    const l = box(0.012, 0.008, 0.002, ledMat(0x37d66b), x, 0.012, -D - 0.002); group.add(l);
    bl.add(l, () => F.psu === i, () => 0x37d66b);
  });
  bl.add(sys, () => fault && on(), () => on() ? 0x3d9bff : PWR_OFF);
  bl.add(strip, () => fault && on(), () => on() ? 0x3d9bff : PWR_OFF);
  function applyPower() {
    ring.material = ledMat(on() ? 0x37d66b : PWR_OFF);
    idLed.material = ledMat(on() ? 0x3d9bff : PWR_OFF);
  }
  applyPower();
  function click(p) {
    const P = p.userData.part;
    if (P.kind === 'power') {
      info.power = info.power === false; applyPower();
      emit(info.power ? 'power_on' : 'power_off');
      return info.power ? 'Power button pressed – server booting' : 'Power button pressed – operating system shut down, server off';
    }
    return null;
  }
  dressRack(b, info, { kind: 'server', style });
  return { ...b, click, tick: bl.tick, benchDetail: true };
}
// ---------- detail textures & materials for the bench server ----------
const carrierTex = () => canvasTex('carrier', 256, 96, (g, w, h) => {
  g.fillStyle = '#1c1e22'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#060607';
  const r = 5.2, dx = r * 1.75, dy = r * 1.52;
  for (let row = 0; row * dy < h + r; row++) for (let col = 0; col * dx < w * 0.78; col++) {
    const cx = 8 + col * dx + (row % 2 ? dx / 2 : 0), cy = 6 + row * dy;
    g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.fill();
  }
});
const hddTex = () => canvasTex('hdd', 256, 320, (g, w, h) => {
  g.fillStyle = '#c9ced4'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#f4f5f6'; g.fillRect(16, 20, w - 32, h * 0.62);
  g.fillStyle = '#1c1f24'; g.font = '700 30px system-ui,sans-serif'; g.fillText('8TB', 30, 66);
  g.font = '600 20px system-ui,sans-serif'; g.fillText('SAS 12Gb/s 7.2K', 30, 98); g.fillText('3.5" HDD', 30, 126);
  g.font = '15px ui-monospace,monospace'; g.fillText('P/N 0X1Y2Z  S/N ZA1B2C', 30, 158);
  for (let i = 0; i < 40; i++) g.fillRect(30 + i * 4.6, 176, (i * 7) % 3 + 1, 34);
  g.strokeStyle = '#9aa0a8'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h * 0.84, 34, 0, 7); g.stroke();
});
const serviceTex = (twoU = true) => canvasTex('service' + (twoU ? '' : '1u'), 512, 384, (g, w, h) => {
  g.fillStyle = '#eef0f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b5cad'; g.fillRect(0, 0, w, 40);
  g.fillStyle = '#fff'; g.font = '700 22px system-ui,sans-serif'; g.fillText('SYSTEM INFORMATION', 14, 28);
  g.strokeStyle = '#3a3f47'; g.lineWidth = 2; g.fillStyle = '#3a3f47'; g.font = '12px system-ui,sans-serif';
  g.strokeRect(20, 60, 300, 300);
  const lab = (x, y, ww, hh, t) => { g.strokeRect(x, y, ww, hh); g.fillText(t, x + 4, y + 14); };
  lab(30, 70, 280, 40, 'DRIVE BACKPLANE'); lab(30, 120, 280, 30, twoU ? 'FANS 1–6' : 'FANS 1–8');
  lab(40, 165, 100, 90, 'CPU 1'); lab(190, 165, 100, 90, 'CPU 2'); lab(30, 265, 120, 85, twoU ? 'RISER 1 / PSU 1' : 'PSU 1'); lab(170, 265, 130, 85, twoU ? 'RISER 2 / PSU 2' : 'PSU 2');
  g.font = '600 14px system-ui,sans-serif'; g.fillText('MEMORY POPULATION', 340, 80);
  g.font = '12px system-ui,sans-serif'; ['A1 A2 A3 A4 A5 A6', 'A7 A8 A9 A10 A11 A12', 'B1 B2 B3 B4 B5 B6', 'B7 B8 B9 B10 B11 B12'].forEach((t, i) => g.fillText(t, 340, 104 + i * 18));
  g.font = '600 14px system-ui,sans-serif'; g.fillText('JUMPERS', 340, 200);
  g.font = '12px system-ui,sans-serif'; g.fillText('PWRD_EN  NVRAM_CLR', 340, 220);
  g.fillText('Hot-swap: orange', 340, 260); g.fillText('Cold-swap: blue', 340, 278);
  g.fillStyle = '#f07c1e'; g.fillRect(450, 249, 14, 12); g.fillStyle = '#1f6fd1'; g.fillRect(450, 267, 14, 12);
});
const cpuTex = () => canvasTex('cpu', 256, 192, (g, w, h) => {
  g.fillStyle = '#b9bec6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8e949c'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = '#3a3f47'; g.font = '700 26px system-ui,sans-serif'; g.fillText('CPU', 24, 52);
  g.font = '16px ui-monospace,monospace'; g.fillText('20C 2.1GHz 150W', 24, 82); g.fillText('SRF9X  L123A456', 24, 106);
});
const tagTex = (info = {}) => canvasTex('tag' + (info.serviceTag || ''), 256, 256, (g, w, h) => {
  g.fillStyle = '#f3f4f6'; g.fillRect(0, 0, w, h); g.fillStyle = '#222';
  g.font = '700 20px system-ui,sans-serif'; g.fillText('Service Tag', 16, 34);
  g.font = '22px ui-monospace,monospace'; g.fillText(info.serviceTag || 'ATU7X2K', 16, 64);
  g.font = '600 16px ui-monospace,monospace'; g.fillText(info.hostname || '', 130, 34);
  g.font = '14px system-ui,sans-serif'; g.fillText('iDRAC: 10.20.4.17', 16, 98); g.fillText('MAC 4C:D9:8F:12:3A:7B', 16, 120);
  for (let y = 140; y < 236; y += 6) for (let x = 16; x < 112; x += 6) if ((x * 7 + y * 13) % 5 < 2) g.fillRect(x, y, 6, 6);
});
let XM = null;
function xmats() {
  if (XM) return XM;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = mats();
  M.service = keep(std({ map: serviceTex(), roughness: 0.8 })); M.service1 = keep(std({ map: serviceTex(false), roughness: 0.8 }));
  XM = {
    carrier: std({ map: carrierTex(), metalness: 0.4, roughness: 0.55 }),
    hddTop: std({ map: hddTex(), metalness: 0.6, roughness: 0.4 }),
    hddSide: std({ color: 0xaeb4bb, metalness: 0.8, roughness: 0.35 }),
    pcb: std({ color: 0x1f5c3a, roughness: 0.65 }),
    pcbDark: std({ color: 0x143a26, roughness: 0.65 }),
    plastic: std({ color: 0x131416, roughness: 0.85 }),
    blueT: std({ color: 0x1f6fd1, roughness: 0.45 }),
    orangeT: std({ color: 0xf07c1e, roughness: 0.45 }),
    copper: std({ color: 0xc27a43, metalness: 1, roughness: 0.3 }),
    fin: std({ color: 0xd2d6db, metalness: 0.85, roughness: 0.32 }),
    chip: std({ color: 0x0d0e10, roughness: 0.5 }),
    clip: std({ color: 0xe9ebee, roughness: 0.5 }),
    conn: std({ color: 0x1d1f23, roughness: 0.6 }),
    cpu: std({ map: cpuTex(), metalness: 0.7, roughness: 0.35 }),
    socket: std({ color: 0x2a2d33, metalness: 0.5, roughness: 0.5 }),
    choke: std({ color: 0x5b6068, metalness: 0.6, roughness: 0.4 }),
    cap: std({ color: 0x1a1b1e, metalness: 0.4, roughness: 0.4 }),
    capTop: std({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.3 }),
    sasCable: std({ color: 0x15171a, roughness: 0.7 }),
    pwrCable: std({ color: 0x1a1a1a, roughness: 0.7 }),
    vga: std({ color: 0x1d4ea8, roughness: 0.5 }),
    serial: std({ color: 0x1f8a7a, roughness: 0.5 }),
    tag: std({ map: tagTex(), roughness: 0.8 }),
    shroud: std({ color: 0x0f1012, roughness: 0.9 }),
    battery: std({ color: 0xc6cbd1, metalness: 0.9, roughness: 0.25 }),
    vent: M.vent, chassis: M.chassis, silver: M.silver, port: M.port, gold: M.gold,
  };
  return XM;
}
function inst(geom, mat, mats4) {
  const im = new THREE.InstancedMesh(geom, mat, mats4.length);
  mats4.forEach((m, i) => im.setMatrixAt(i, m));
  return im;
}
const T4 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
function tube(points, r, mat) {
  const c = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.Mesh(new THREE.TubeGeometry(c, 48, r, 8, false), mat);
}

// ---------- high-detail server for the bench (layout of a typical 1U/2U rack server) ----------
function serverDetailed(info, style, emit) {
  const M = mats(), X = xmats(), b = base(info), { H, D, group, add } = b;
  const twoU = info.height_u >= 2;
  const F = info.faults || {}, fault = serverFault(F);
  const failedBay = F.drive != null ? F.drive : -1;
  const st = { bezel: true, lid: false, shroudOff: false, heatsinksOut: 0, fansOut: 0, risersOut: 0, drivesOut: 0 };
  const powerLeds = [];
  const psuH = twoU ? 0.04 : 0.036;

  // chassis: floor, sides (with blue rail touch points), rear wall with PSU openings
  group.add(box(W, 0.0015, D, X.chassis, 0, 0.00075, -D / 2));
  for (const s of [-1, 1]) {
    group.add(box(0.0015, H - 0.002, D, X.chassis, s * W / 2, H / 2, -D / 2));
    group.add(box(0.002, 0.012, 0.05, X.blueT, s * (W / 2 + 0.001), H * 0.5, -0.3));
  }
  group.add(box(W, H - psuH - 0.004, 0.0015, X.vent, 0, psuH + 0.004 + (H - psuH - 0.004) / 2, -D));
  group.add(box(0.25, psuH + 0.004, 0.0015, X.chassis, 0, (psuH + 0.004) / 2, -D));

  // ---- front control panels
  b.ears();
  const lx = -EAR + 0.012, rx = EAR - 0.012;
  // status icons: drive, temperature, power, memory
  [failedBay >= 0, F.fan != null, F.psu != null, F.dimm != null].forEach((bad, i) => {
    const l = box(0.005, 0.0035, 0.002, ledMat(bad ? 0xffa020 : 0x37d66b), lx, H - 0.01 - i * 0.0065, 0.005); group.add(l);
    powerLeds.push([l, bad ? 0xffa020 : 0x37d66b]);
  });
  earSticker; // (hostname sticker is on the bezel)
  group.add(cyl(0.0035, 0.003, X.plastic, lx, 0.012, 0.005));
  const sysLed = box(0.016, 0.006, 0.002, ledMat(0x3d9bff), lx, 0.009, 0.005); group.add(sysLed);
  const bl = blinker();
  const pwr = part('Power button', null, { kind: 'power' });
  pwr.position.set(rx, H - 0.012, 0.005);
  pwr.add(cyl(0.0055, 0.004, X.plastic, 0, 0, 0));
  const pwrRing = cyl(0.0042, 0.005, ledMat(0x37d66b), 0, 0, 0.001); pwr.add(pwrRing);
  add(pwr);
  group.add(box(0.013, 0.006, 0.004, X.port, rx, H * 0.45, 0.004));
  if (twoU) group.add(box(0.016, 0.008, 0.004, X.vga, rx, 0.016, 0.004));
  group.add(box(0.008, 0.004, 0.004, X.port, rx, twoU ? 0.03 : 0.008, 0.004));
  // pull-out information tag (service tag, iDRAC details)
  const tag = part('Information tag', [0, 0, 0.075], { kind: 'infotag' });
  tag.position.set(-0.2062 + 0.012, 0.0022, -0.04);
  tag.add(box(0.024, 0.0012, 0.08, X.clip, 0, 0, 0));
  tag.add(box(0.024, 0.0004, 0.06, Object.assign(new THREE.MeshStandardMaterial({ map: tagTex(info), roughness: 0.8 }), { userData: { keep: true } }), 0, 0.0009, -0.005));
  tag.add(box(0.024, 0.004, 0.002, X.blueT, 0, 0.0015, 0.04));
  add(tag);

  // ---- hot-swap drive carriers
  const rows = twoU ? 3 : 1, cw = 0.1016, rh = (H - 0.008) / rows;
  const hddMats = [X.hddSide, X.hddSide, X.hddTop, X.pcbDark, X.hddSide, X.hddSide];
  for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) {
    const bay = r * 4 + c, failed = bay === failedBay;
    const p = part('Drive bay ' + bay, [0, 0, 0.12], { kind: 'drive', bay, failed, replaced: false });
    p.position.set(-2 * cw + cw * (c + 0.5), 0.004 + rh * (r + 0.5), 0);
    p.add(box(cw - 0.003, rh - 0.002, 0.003, X.carrier, 0, 0, -0.0015));
    const hinge = new THREE.Group(); hinge.position.set(-cw / 2 + 0.006, -rh * 0.22, 0.003);
    hinge.add(box(cw - 0.034, Math.max(0.006, rh * 0.3), 0.005, X.plastic, (cw - 0.034) / 2 + 0.002, 0, 0.001));
    p.add(hinge);
    p.add(box(0.012, Math.max(0.005, rh * 0.3), 0.004, X.orangeT, cw / 2 - 0.013, -rh * 0.22, 0.003));
    { const al = box(0.0025, 0.0025, 0.002, ledMat(0x37d66b), cw / 2 - 0.006, rh / 2 - 0.004, 0.001); p.add(al); powerLeds.push([al, 0x37d66b]); }
    const led = box(0.0025, 0.0025, 0.002, ledMat(failed ? 0xffa020 : 0x37d66b), cw / 2 - 0.0105, rh / 2 - 0.004, 0.001);
    p.add(led); p.userData.part.led = led;
    for (const s of [-1, 1]) p.add(box(0.003, rh - 0.006, 0.148, X.silver, s * (cw / 2 - 0.004), 0, -0.077));
    const hdd = new THREE.Mesh(new THREE.BoxGeometry(0.0915, Math.min(0.0254, rh - 0.005), 0.146), hddMats);
    hdd.position.set(0, 0, -0.078); p.add(hdd);
    p.add(box(0.03, 0.006, 0.004, X.conn, 0.02, -0.004, -0.153));
    p.userData.part.subs = [{ obj: hinge, axis: 'y', base: 0, angle: 1.15, speed: 2.5 }];
    add(p);
  }
  // ---- drive backplane with connectors
  group.add(box(W - 0.006, H - 0.006, 0.003, X.pcb, 0, H / 2, -0.158));
  for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) group.add(box(0.03, 0.006, 0.004, X.conn, -2 * cw + cw * (c + 0.5) + 0.02, 0.004 + rh * (r + 0.5) - 0.004, -0.155));
  for (const s of [-1, 1]) group.add(box(0.03, 0.01, 0.012, X.conn, s * 0.08, 0.02, -0.166));
  group.add(box(0.025, 0.012, 0.012, X.conn, 0.16, 0.02, -0.166));

  // ---- system board
  group.add(box(W - 0.008, 0.0016, D - 0.18, M.board, 0, 0.0025, -0.17 - (D - 0.18) / 2));
  const cz = -0.36, cpuX = [-0.1, 0.1];
  // SAS cables from backplane to the RAID controller, power cable to the backplane
  for (const s of [-1, 1]) group.add(tube([[s * 0.08, 0.02, -0.172], [s * 0.19, 0.01, -0.2], [s * 0.205, 0.007, -0.32], [s * 0.2, 0.007, -0.47], [s * 0.04, 0.03, -0.53]], 0.0028, X.sasCable));
  group.add(tube([[0.16, 0.02, -0.172], [0.21, 0.012, -0.22], [0.212, 0.012, -0.45], [0.12, 0.012, -0.5]], 0.0035, X.pwrCable));
  // power regulation (chokes and capacitors) and memory slots per CPU
  const chokes = [], caps = [], capTops = [];
  cpuX.forEach(cx => {
    for (let i = 0; i < 8; i++) chokes.push(T4(cx - 0.035 + i * 0.01, 0.0075, cz - 0.07));
    for (let i = 0; i < 10; i++) { caps.push(T4(cx - 0.04 + i * 0.009, 0.008, cz - 0.085)); capTops.push(T4(cx - 0.04 + i * 0.009, 0.0127, cz - 0.085)); }
  });
  group.add(inst(new THREE.BoxGeometry(0.008, 0.008, 0.008), X.choke, chokes));
  const capG = new THREE.CylinderGeometry(0.0032, 0.0032, 0.009, 12);
  group.add(inst(capG, X.cap, caps));
  group.add(inst(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0006, 12), X.capTop, capTops));
  // chipset heatsink, CMOS battery, jumpers
  const pch = new THREE.Group(); pch.position.set(-0.02, 0.0033, -0.48);
  pch.add(box(0.035, 0.002, 0.035, X.fin, 0, 0.001, 0));
  for (let f = 0; f < 9; f++) pch.add(box(0.0008, 0.009, 0.035, X.fin, -0.016 + f * 0.004, 0.0065, 0));
  group.add(pch);
  { const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.0102, 0.0102, 0.0032, 24), X.battery); cb.position.set(0.07, 0.005, -0.48); group.add(cb); }
  for (let i = 0; i < 3; i++) group.add(box(0.0025, 0.005, 0.005, X.conn, 0.1 + i * 0.004, 0.006, -0.47));

  // ---- CPUs, sockets, heatsinks (heat pipes, fins, captive screws)
  const hsH = Math.max(0.018, H - 0.024);
  cpuX.forEach((cx, ci) => {
    group.add(box(0.092, 0.003, 0.1, X.socket, cx, 0.0045, cz));
    group.add(box(0.0765, 0.004, 0.056, X.cpu, cx, 0.008, cz));
    const hs = part(`CPU ${ci + 1} heatsink`, null, { kind: 'heatsink', needs: 'shroud', to: ASIDE.heatsink[ci] });
    hs.position.set(cx, 0.0105, cz);
    hs.add(box(0.08, 0.004, 0.09, X.copper, 0, 0.002, 0));
    const fins = []; for (let f = 0; f < 26; f++) fins.push(T4(-0.039 + f * 0.0031, 0.004 + hsH / 2, 0));
    hs.add(inst(new THREE.BoxGeometry(0.0006, hsH, 0.088), X.fin, fins));
    for (let pp = 0; pp < 3; pp++) { const pipe = cyl(0.0028, 0.082, X.copper, 0, 0.0065, -0.025 + pp * 0.025); pipe.rotation.set(0, 0, Math.PI / 2); hs.add(pipe); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, hsH + 0.006, 12), X.silver);
      sc.position.set(sx * 0.036, 0.004 + (hsH + 0.006) / 2, sz * 0.041); hs.add(sc);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.002, 12), X.blueT);
      head.position.set(sx * 0.036, 0.004 + hsH + 0.007, sz * 0.041); hs.add(head);
    }
    add(hs);
    // memory: 6 slots each side of each CPU, with ejector clips
    const dH = Math.min(0.031, H - 0.014);
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 6; i++) {
      const x = cx + side * (0.056 + i * 0.0085);
      group.add(box(0.0036, 0.006, 0.138, X.conn, x, 0.0063, cz));
      const clips = [];
      for (const ez of [-1, 1]) { const cg = new THREE.Group(); cg.position.set(x, 0.006, cz + ez * 0.069); cg.add(box(0.0036, 0.01, 0.004, X.clip, 0, 0.005, 0)); group.add(cg); clips.push({ obj: cg, axis: 'x', base: 0, angle: ez * 0.5, speed: 4 }); }
      const name = `DIMM ${ci ? 'B' : 'A'}${side < 0 ? i + 1 : i + 7}`;
      const p = part(name, [0, 0.05, 0], { kind: 'dimm', needs: 'shroud' });
      p.position.set(x, 0.0075, cz);
      p.add(box(0.0012, dH, 0.1335, X.pcb, 0, dH / 2, 0));
      p.add(box(0.0014, 0.003, 0.128, X.gold, 0, 0.0015, 0));
      const chips = []; for (const sd of [-1, 1]) for (let k = 0; k < 9; k++) chips.push(T4(sd * 0.0011, dH * 0.55, -0.058 + k * 0.0145));
      p.add(inst(new THREE.BoxGeometry(0.001, Math.min(0.01, dH * 0.4), 0.011), X.chip, chips));
      p.userData.part.subs = clips;
      add(p);
    }
  });

  // ---- fan cage and hot-swap fans
  const nf = twoU ? 6 : 8, fw = twoU ? 0.066 : 0.048, fh = Math.min(0.066, H - 0.012), fz = -0.212;
  group.add(box(W - 0.006, 0.003, 0.046, X.chassis, 0, 0.004 + fh + 0.002, fz));
  for (const s of [-1, 1]) group.add(box(0.012, 0.004, 0.02, X.blueT, s * 0.2, 0.006 + fh + 0.002, fz));
  for (let i = 0; i < nf; i++) {
    const p = part('Fan ' + (i + 1), [0, 0.14, 0], { kind: 'fan', needs: 'lid' });
    p.position.set(-((nf - 1) * (fw + 0.004)) / 2 + i * (fw + 0.004), 0.004 + fh / 2, fz);
    p.add(box(fw, fh, 0.04, M.fan, 0, 0, 0));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(fw, fh) * 0.44, 0.0012, 6, 24), X.silver); ring.position.z = 0.0205; p.add(ring);
    for (const a of [0, Math.PI / 2]) { const bar = box(Math.min(fw, fh) * 0.86, 0.0012, 0.0012, X.silver, 0, 0, 0.0205); bar.rotation.z = a; p.add(bar); }
    const rotor = new THREE.Group();
    for (let k = 0; k < 7; k++) { const arm = new THREE.Group(); const bl = box(Math.min(fw, fh) * 0.38, 0.008, 0.002, M.blade, Math.min(fw, fh) * 0.19, 0, 0); bl.rotation.x = 0.5; arm.add(bl); arm.rotation.z = k / 7 * Math.PI * 2; rotor.add(arm); }
    rotor.position.z = 0.016; p.add(rotor); p.userData.part.rotor = rotor;
    p.add(box(0.018, 0.005, 0.012, X.orangeT, 0, fh / 2 + 0.0025, 0));
    p.add(box(0.014, 0.004, 0.006, X.conn, 0, -fh / 2 + 0.002, -0.022));
    const failed = F.fan === i;
    const fled = box(0.004, 0.003, 0.002, ledMat(failed ? 0xffa020 : 0x37d66b), fw / 2 - 0.006, fh / 2 - 0.004, 0.0205); p.add(fled);
    Object.assign(p.userData.part, { failed, replaced: false, led: fled, stopped: failed, idx: i });
    if (failed) rotor.rotation.z = 0.3;
    add(p);
  }

  // ---- air shroud over CPUs and memory
  const shH = H - 0.004, shZ = 0.22;
  const shroud = part('Air shroud', null, { kind: 'shroud', needs: 'lid', to: [ASIDE.lidX, 0.0035, -0.36] });
  shroud.position.set(0, 0.002, cz);
  shroud.add(box(0.428, 0.002, shZ, X.shroud, 0, shH - 0.001, 0));
  for (const s of [-1, 1]) shroud.add(box(0.002, shH - 0.004, shZ, X.shroud, s * 0.213, (shH - 0.004) / 2, 0));
  shroud.add(box(0.002, shH - 0.004, shZ, X.shroud, 0, (shH - 0.004) / 2, 0));
  const ramp = box(0.428, 0.002, 0.04, X.shroud, 0, shH - 0.012, shZ / 2 + 0.016); ramp.rotation.x = -0.45; shroud.add(ramp);
  shroud.add(box(0.07, 0.0004, 0.035, M.label, 0.1, shH + 0.0003, 0.02));
  for (const s of [-1, 1]) shroud.add(box(0.02, 0.004, 0.012, X.blueT, s * 0.18, shH + 0.002, -shZ / 2 + 0.01));
  add(shroud);

  // ---- rear: PERC RAID controller, network daughter card, risers with cards
  const perc = new THREE.Group(); perc.position.set(0, 0.026, -0.56);
  perc.add(box(0.1, 0.0016, 0.07, X.pcb, 0, 0, 0));
  perc.add(box(0.035, 0.009, 0.035, X.fin, -0.02, 0.0055, 0.005));
  for (const s of [-1, 1]) perc.add(box(0.02, 0.006, 0.01, X.conn, s * 0.04, 0.004, 0.03));
  for (const s of [-1, 1]) for (const z of [-1, 1]) perc.add(cyl(0.002, 0.024, X.silver, s * 0.045, -0.012, z * 0.03).rotateX(Math.PI / 2));
  group.add(perc);
  const ndc = new THREE.Group(); ndc.position.set(-0.01, 0.012, -D + 0.05);
  ndc.add(box(0.11, 0.0016, 0.08, X.pcb, 0, 0, 0));
  for (let i = 0; i < 4; i++) {
    ndc.add(box(0.0145, 0.012, 0.02, X.port, -0.04 + i * 0.017, 0.007, -0.031));
    ndc.add(box(0.003, 0.002, 0.001, ledMat(i < 2 ? 0x37d66b : 0xffa020), -0.044 + i * 0.017, 0.0115, -0.0415));
  }
  group.add(ndc);
  // rear I/O on the centre panel
  const rz = -D - 0.002;
  group.add(box(0.0145, 0.012, 0.006, X.port, 0.075, 0.016, rz));
  group.add(box(0.003, 0.0035, 0.001, X.blueT, 0.075, 0.025, rz - 0.003));
  for (let i = 0; i < 2; i++) group.add(box(0.013, 0.006, 0.006, X.port, 0.098, 0.012 + i * 0.009, rz));
  group.add(box(0.03, 0.009, 0.006, X.vga, -0.088, twoU ? 0.034 : 0.026, rz));
  group.add(box(0.028, 0.009, 0.006, X.serial, -0.088, 0.016, rz));
  group.add(cyl(0.0045, 0.004, ledMat(0x3d9bff), 0.116, twoU ? 0.036 : 0.03, rz));
  // PCIe risers with cards (2U: above each PSU)
  if (twoU) [-0.168, 0.168].forEach((rxp, i) => {
    const p = part(`Riser ${i + 1}`, [0, 0.16, 0], { kind: 'riser', needs: 'lid' });
    p.position.set(rxp, psuH + 0.006, -D + 0.12);
    const rh2 = H - psuH - 0.012;
    p.add(box(0.088, 0.0015, 0.22, X.chassis, 0, 0, 0));
    p.add(box(0.0015, rh2, 0.22, X.chassis, i ? 0.043 : -0.043, rh2 / 2, 0));
    p.add(box(0.07, 0.0016, 0.17, X.pcb, 0, rh2 * 0.55, 0.01));
    p.add(box(0.03, 0.007, 0.03, X.fin, 0.005, rh2 * 0.55 + 0.0045, 0.03));
    for (let k = 0; k < 3; k++) p.add(box(0.012, 0.0015, 0.012, X.chip, -0.025, rh2 * 0.55 + 0.0015, -0.03 + k * 0.025));
    p.add(box(0.08, rh2 - 0.004, 0.0015, X.vent, 0, rh2 / 2, -0.111));
    for (let k = 0; k < 2; k++) p.add(box(0.014, 0.01, 0.012, X.silver, -0.02 + k * 0.02, rh2 * 0.55, -0.118));
    p.add(box(0.018, 0.004, 0.02, X.blueT, 0, rh2 + 0.002, 0.08));
    add(p);
  });

  // ---- hot-swap power supplies
  const psus = [];
  [-0.168, 0.168].forEach((px, i) => {
    const p = part('PSU ' + (i + 1), [0, 0, -0.24], { kind: 'psu', idx: i, failed: F.psu === i, replaced: false });
    p.position.set(px, psuH / 2 + 0.003, -D + 0.12);
    p.add(box(0.086, psuH, 0.25, X.chassis, 0, 0, 0));
    p.add(box(0.086, psuH, 0.002, X.vent, 0, 0, -0.1255));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(psuH * 0.38, 0.0012, 6, 24), X.silver); ring.position.set(-0.015, 0, -0.127); p.add(ring);
    p.add(box(0.006, psuH * 0.8, 0.02, X.chassis, 0.036, 0, -0.135));
    p.add(box(0.006, psuH * 0.8, 0.02, X.chassis, 0.016, 0, -0.135));
    p.add(box(0.026, 0.006, 0.006, X.chassis, 0.026, psuH * 0.4, -0.145));
    p.add(box(0.008, 0.012, 0.01, X.orangeT, 0.026, -psuH * 0.25, -0.131));
    p.add(box(0.018, 0.012, 0.006, X.port, -0.028, psuH * 0.15, -0.128));
    const pl = box(0.004, 0.004, 0.002, ledMat(F.psu === i ? 0xffa020 : 0x37d66b), -0.028, -psuH / 2 + 0.006, -0.128); p.add(pl);
    p.userData.part.led = pl; psus.push(p);
    add(p);
  });

  // ---- front bezel (set down on the bench when removed) and top cover
  const bezel = part('Front bezel', null, { kind: 'bezel', to: ASIDE.bezel, rotTo: [-Math.PI / 2, 0, 0] });
  bezel.position.set(0, H / 2, 0.014);
  const bm = new THREE.MeshStandardMaterial({ map: bezelTex(style, 0.41 / (H - 0.006)), metalness: 0.3, roughness: 0.5 });
  bezel.add(box(0.41, H - 0.006, 0.012, bm, 0, 0, 0));
  bezel.add(box(0.012, 0.008, 0.006, X.silver, 0.19, 0, 0.008));
  if (info.hostname) bezel.add(box(0.085, 0.017, 0.0006, stickerMat(info.hostname), -0.15, 0, 0.0065));
  const strip = box(0.3, 0.0028, 0.001, ledMat(0x3d9bff), 0.02, -H / 2 + 0.0085, 0.0066); bezel.add(strip);
  add(bezel);
  lidPart(b, twoU ? M.service : M.service1);

  const on = () => info.power !== false;
  function applyPower() {
    const o = on();
    pwrRing.material = ledMat(o ? 0x37d66b : PWR_OFF);
    sysLed.material = ledMat(o ? (fault && !st.fixed ? 0xffa020 : 0x3d9bff) : PWR_OFF);
    for (const [l, c] of powerLeds) l.material = ledMat(o ? c : PWR_OFF);
  }
  applyPower();
  const faultOn = () => fault && !st.fixed && on();
  bl.add(sysLed, faultOn, () => on() ? 0x3d9bff : PWR_OFF);
  bl.add(strip, faultOn, () => on() ? 0x3d9bff : PWR_OFF);
  for (const p of b.parts) { const P = p.userData.part; if (P.led && P.failed) bl.add(P.led, () => P.failed && !P.replaced && on(), () => on() ? 0x37d66b : PWR_OFF); }
  const fixedNow = () => { st.fixed = true; sysLed.material = ledMat(on() ? 0x3d9bff : PWR_OFF); powerLeds.forEach(pl => { if (pl[1] === 0xffa020) { pl[1] = 0x37d66b; pl[0].material = ledMat(on() ? 0x37d66b : PWR_OFF); } }); };
  function click(p) {
    const P = p.userData.part;
    if (P.kind === 'power') {
      info.power = !on(); applyPower(); emit(on() ? 'power_on' : 'power_off');
      return on() ? 'Power button pressed – server booting' : 'Power button pressed – operating system shut down, server off';
    }
    if (P.kind === 'bezel') { P.target = P.target ? 0 : 1; st.bezel = !P.target; emit(P.target ? 'bezel_off' : 'bezel_on'); return P.target ? 'Bezel unlocked, removed and set on the bench' : 'Bezel refitted'; }
    if (P.kind === 'drive') {
      if (st.bezel) return 'Remove the bezel first';
      const faultyIn = failedBay >= 0 && !b.parts.find(q => q.userData.part.bay === failedBay).userData.part.replaced;
      if (!P.target) {
        const isBad = P.failed && !P.replaced;
        if (!isBad && on() && (faultyIn || st.drivesOut > 0)) emit('critical', `Drive ${P.bay} was healthy: pulling a second drive from a degraded RAID 5 array failed the virtual disk (data loss).`);
        else if (!isBad && on()) emit('mistake', `Pulled healthy drive ${P.bay} – the array went degraded`);
        P.target = 1; st.drivesOut++;
        emit(isBad ? 'drive_out_faulty' : 'drive_out', P.bay);
        return `Release button pressed – drive ${P.bay} ejected` + (isBad ? ' (faulty drive)' : '');
      }
      st.drivesOut--;
      if (P.failed && !P.replaced) {
        P.replaced = true; P.led.material = ledMat(0x37d66b); P.target = 0; fixedNow();
        emit('drive_replaced', P.bay); return `Replacement drive in bay ${P.bay} – array rebuilding`;
      }
      P.target = 0; emit('drive_in', P.bay); return `Drive ${P.bay} reinserted`;
    }
    if (P.kind === 'psu') {
      const other = psus[1 - P.idx].userData.part, isBad = P.failed && !P.replaced;
      if (!P.target) {
        const otherDown = other.target || (other.failed && !other.replaced);
        if (!isBad && otherDown && on()) emit('critical', `PSU ${P.idx + 1} was the only working supply – the server lost power (unplanned outage).`);
        else if (!isBad && on()) emit('mistake', `Pulled the healthy PSU ${P.idx + 1} – redundancy lost`);
        P.target = 1; emit(isBad ? 'psu_out_faulty' : 'psu_out', P.idx + 1);
        return isBad ? `Failed PSU ${P.idx + 1} released and pulled out` : `PSU ${P.idx + 1} pulled out`;
      }
      if (isBad) { P.replaced = true; P.led.material = ledMat(0x37d66b); P.target = 0; fixedNow(); emit('psu_replaced', P.idx + 1); return `Replacement PSU ${P.idx + 1} inserted – LED green, redundancy restored`; }
      P.target = 0; emit('psu_in', P.idx + 1); return `PSU ${P.idx + 1} refitted`;
    }
    if (P.kind === 'fan') {
      if (!st.lid) return 'Remove the top cover first';
      const isBad = P.failed && !P.replaced;
      if (!P.target) {
        if (!isBad) emit('mistake', `Removed healthy fan ${P.idx + 1}`);
        P.target = 1; st.fansOut++; emit(isBad ? 'fan_out_faulty' : 'fan_out', P.idx + 1);
        return isBad ? `Failed fan ${P.idx + 1} lifted out` : `Fan ${P.idx + 1} lifted out`;
      }
      st.fansOut--;
      if (isBad) { P.replaced = true; P.stopped = false; P.led.material = ledMat(0x37d66b); P.target = 0; fixedNow(); emit('fan_replaced', P.idx + 1); return `Replacement fan ${P.idx + 1} fitted – spinning up`; }
      P.target = 0; emit('fan_in', P.idx + 1); return `Fan ${P.idx + 1} refitted`;
    }
    if ((P.kind === 'dimm' || P.kind === 'heatsink' || P.kind === 'riser') && st.lid && (P.kind === 'riser' || st.shroudOff) && on()) {
      emit('critical', `${P.name} handled with the server powered on – memory, CPUs and cards are not hot-swappable. Shut down first.`);
    }
    if (P.kind === 'dimm' && F.dimm === P.name && !on() && st.shroudOff) { const r = commonClick(P, st, emit); fixedNow(); return r + ' – error cleared'; }
    if (P.kind === 'infotag' && st.bezel) return 'Remove the bezel first';
    return commonClick(P, st, emit);
  }
  dress(b, info, { kind: 'server', style });
  return { ...b, click, tick: bl.tick, benchDetail: false };
}

// ---------- modelled equipment (Blender, tools/blender) ----------
// The procedural builders in this file still make every part, with its behaviour, lights and labels. When a model of
// the device is loaded, each part's plain boxes are swapped for the matching node of the model (same name, same pivot)
// and the chassis for the model's static node. Lights, labels, displays and port sockets are marked `keep` and stay.
// Without a model (an unusual size, or a file that failed to load) the procedural version is what you see.
const ASSETS = {};                       // name -> { level, part, sub, clip, static, exterior, blank }
let LEVEL = null;
export const assetLevel = () => LEVEL;
// which model a device uses, and which variant of it
function assetKey(info, c = classify(info.type)) {
  const u = info.height_u; if (!c) return null;
  switch (c.kind) {
    case 'server': return u <= 2 ? [`server${u}u`, c.style] : null;
    case 'switch': return ['switch', String(c.ports)];
    case 'patch': return u === 1 ? ['patch', ''] : null;
    case 'ups': return ['ups', /apc/i.test(info.type) ? 'apc' : 'generic'];
    case 'battery': return ['upspack', ''];
    case 'enclosure': return ['enclosure', ''];
    case 'shelf': return ['shelf', ''];
    default:
      if (c.style === 'lab') return u === 3 ? ['lab3u', info.u_bottom % 2 ? 'B' : 'A'] : ['lab5u', ''];
      if (c.style === 'chassis') return ['chassis5u', ''];
      return [`app${u}u`, ''];
  }
}
const ASSET_FILES = new Set(['server1u', 'server2u', 'switch', 'patch', 'ups', 'upspack', 'enclosure', 'app1u', 'app2u', 'lab3u', 'lab5u', 'chassis5u', 'shelf']);
// load the models a room needs, at one level of detail ('full' or 'light')
export async function loadAssets(level, infos, base = '../models/assets/') {
  const names = [...new Set(infos.map(i => assetKey(i)?.[0]).filter(n => ASSET_FILES.has(n)))];
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]);
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), shared = {};
  const res = await Promise.allSettled(names.map(async n => [n, await loader.loadAsync(`${base}${n}_${level}.glb${globalThis.BUILD ? '?v=' + globalThis.BUILD : ''}`)]));
  const failed = [], next = {};
  res.forEach((r, i) => {
    if (r.status !== 'fulfilled') { failed.push(names[i]); return; }
    const [n, gltf] = r.value, A = { level, part: {}, sub: {}, clip: {}, static: {}, inner: null, exterior: null, blank: null, units: 0 };
    gltf.scene.traverse(o => {
      const x = o.userData || {};
      if (o.isMesh) {
        // the same material (metal, matte, grille ...) is shared by every model, which keeps the draw state changes down
        const m = shared[o.material.name] ??= o.material; o.material = m;
        if (/^(hex|perf)_/.test(m.name)) { m.transparent = false; m.alphaTest = 0.35; m.side = THREE.DoubleSide; }
        if (m.map) m.map.anisotropy = 8;
        if (m.name === 'vc_metal') { m.envMapIntensity = 0.55; m.metalness = 0.7; m.roughness = 0.55; }      // sheet steel, not chrome
      }
      const v = x.variant || '';
      if (x.role === 'part') A.part[x.part + '|' + v] = o;
      else if (x.role === 'clip') A.clip[x.idx] = o;
      else if (x.role === 'static') { if (x.inner) A.inner = o; else { A.static[v] = o; A.units = x.units; } }
      else if (x.role === 'exterior') A.exterior = o;
      else if (x.role === 'blank') A.blank = o;
    });
    next[n] = A;
  });
  if (names.length && failed.length === names.length) throw new Error('no equipment models could be loaded');
  for (const k of Object.keys(ASSETS)) delete ASSETS[k];
  Object.assign(ASSETS, next); LEVEL = level;
  if (failed.length) console.warn('equipment models not loaded:', failed.join(', '));
  return { level, failed };
}
function assetFor(info, c) {
  const k = assetKey(info, c), A = k && ASSETS[k[0]];
  return A && A.units === info.height_u ? { A, v: k[1] } : null;
}
const kept = (o) => [o.material].flat().some(m => m?.userData?.keep);
const keep = (m) => { m.userData.keep = true; return m; };
function nodeCopy(n, local) { const c = n.clone(true); if (local) { c.position.set(0, 0, 0); c.quaternion.identity(); } return c; }
function subOf(root, key) { let f = null; root.traverse(o => { if (!f && o.userData?.role === 'sub' && o.userData.key === key) f = o; }); return f; }
// part names carry numbers ("Drive bay 7", "CPU 2 heatsink", "DIMM B3"); models store one copy without them
const plain = (name) => name.replace(/ [AB]?\d+\b/, '');
const partNode = (A, name, v) => A.part[name + '|' + v] || A.part[name + '|'] || A.part[plain(name) + '|' + v] || A.part[plain(name) + '|'];
const bow = (amp, x) => amp * Math.sin(Math.PI * Math.min(1, Math.max(0, (x + 0.17) / 0.34)));
// swap the procedural boxes of a finished model `b` for the modelled ones
function dress(b, info, c) {
  const hit = assetFor(info, c); if (!hit) return b;
  const { A, v } = hit, { group, parts } = b, inner = [];
  for (const o of [...group.children]) {
    if (o.userData.part || kept(o)) continue;
    group.remove(o);
  }
  const st = A.static[v] || A.static['']; if (st) group.add(nodeCopy(st, false));
  if (A.inner) { const i = nodeCopy(A.inner, false); group.add(i); inner.push(i); }
  if (A.blank && b.blanks) for (const [x, y] of b.blanks) { const e = nodeCopy(A.blank, true); e.position.set(x, y, 0); group.add(e); }
  for (const p of parts) {
    const P = p.userData.part, n = partNode(A, P.name, P.variant || v); if (!n) continue;
    for (const q of [...p.children]) if (!kept(q) && !q.userData.part) p.remove(q);
    const copy = nodeCopy(n, true); p.add(copy);
    copy.traverse(o => { if (o.userData.inner) inner.push(o); });
    if (P.kind === 'bezel' && c.kind === 'server') for (const q of p.children) if (q !== copy) q.position.z = 0.0066 + bow(n.userData.bow || 0, q.position.x) + 0.0004;
    if (P.kind === 'bezel' && c.kind === 'ups') for (const q of p.children) { const g = q.geometry?.parameters; if (g && g.width === 0.07 && g.height === 0.014) q.position.set(-0.155, v === 'apc' ? -0.006 : 0, 0.0106); }     // name label on the flat part of the bezel
    if (P.kind === 'dimm') (P.subs || []).forEach((sb, i) => { const cn = A.clip[i]; if (cn) { const cc = nodeCopy(cn, true); cc.position.copy(sb.obj.position); group.add(cc); sb.obj = cc; } });
    else for (const sb of P.subs || []) { const so = subOf(copy, P.kind === 'drive' ? 'handle' : 'latch'); if (so) sb.obj = so; }
    if (P.rotor) { const r = subOf(copy, 'rotor'); if (r) { P.rotor = r; if (P.stopped) r.rotation.z = 0.3; } }
    if (P.kind === 'battery') P.body = copy;
  }
  // insides are only drawn once the device is out on the bench
  for (const o of inner) o.visible = false;
  if (inner.length) b.setBench = (on) => { for (const o of inner) o.visible = on; };
  return b;
}
// a server in the racks: the outer shell, bezel and power button only
function dressRack(b, info, c) {
  const hit = assetFor(info, c); if (!hit) return b;
  const { A, v } = hit, { group } = b, bz = partNode(A, 'Front bezel', v), amp = bz.userData.bow || 0;
  for (const o of [...group.children]) if (!o.userData.part && !kept(o)) group.remove(o);
  for (const o of group.children) if (!o.userData.part) {
    if (o.position.z > 0.015) o.position.z = 0.0205 + bow(amp, o.position.x) + 0.0004;
    if (o.position.z < -b.D) o.position.z = -b.D - 0.0075;      // power supply lights, in front of the supplies
  }
  group.add(nodeCopy(A.exterior, false), nodeCopy(bz, false));
  const pw = b.parts.find(p => p.userData.part.kind === 'power');
  if (pw) { for (const q of [...pw.children]) if (!kept(q)) pw.remove(q); pw.add(nodeCopy(partNode(A, 'Power button', v), true)); }
  return b;
}

// ---------------------------------------------------------------- port panels (switches, patch panels)
// RJ45 plug with a latch, tapered boot and a short tail of cable that droops the way the drawn lead does
let plugGeoCache = null;
function plugGeo() {
  if (plugGeoCache) return plugGeoCache;
  const at = (g, x, y, z, rx = 0) => { if (rx) g.rotateX(rx); g.translate(x, y, z); return g; };
  const boot = new THREE.CylinderGeometry(0.0034, 0.0056, 0.016, 8).rotateX(Math.PI / 2);
  return (plugGeoCache = mergeGeometries([
    at(new THREE.BoxGeometry(0.0108, 0.0078, 0.016), 0, 0, 0.001), at(new THREE.BoxGeometry(0.0118, 0.009, 0.006), 0, 0, 0.011), at(new THREE.BoxGeometry(0.004, 0.0012, 0.012), 0, 0.0056, 0.0085, 0.18),
    at(boot, 0, 0, 0.021), at(new THREE.CylinderGeometry(0.0026, 0.0026, 0.014, 7).rotateX(Math.PI / 2), 0, -0.0006, 0.034),
  ]));
}
function portPanel(info, cfg, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  const n = cfg.ports, rows = cfg.patch ? 1 : 2, net = info.net;
  const pitch = cfg.patch ? 0.0148 : 0.0134, gap = 0.006, groupOf = 6;
  const x0 = cfg.patch ? -0.2 : -0.205;
  group.add(box(W, H, D, cfg.patch ? M.face : M.chassis, 0, H / 2, -D / 2));
  b.ears();
  group.add(box(W - 0.002, H - 0.002, 0.003, M.face, 0, H / 2, 0.0015));
  earSticker(group, info, H);
  const pos = [];
  for (let i = 0; i < n; i++) {
    const col = cfg.patch ? i : Math.floor(i / 2), row = cfg.patch ? 0 : i % 2;
    const x = x0 + col * pitch + Math.floor(col / groupOf) * gap + pitch / 2;
    const y = rows === 1 ? H * 0.42 : H / 2 + (row === 0 ? 0.0072 : -0.0072);
    pos.push([x, y]);
  }
  // clickable sockets (instanced); with the detailed model they are invisible targets over its real sockets
  const modelled = !!assetFor(info, { kind: cfg.patch ? 'patch' : 'switch', ports: n });
  const holes = new THREE.InstancedMesh(modelled ? geo(0.0128, 0.0135, 0.004) : geo(0.0112, 0.0095, 0.004), modelled ? (M.target ??= keep(new THREE.MeshBasicMaterial({ visible: false }))) : M.port, n);
  const m4 = new THREE.Matrix4();
  pos.forEach(([x, y], i) => { m4.makeTranslation(x, y, 0.002); holes.setMatrixAt(i, m4); });
  const portsPart = part('Ports', null, { kind: 'ports' }); portsPart.add(holes);
  // plugs (instanced, hidden when unplugged), read from the room's patching
  const plugs = new THREE.InstancedMesh(plugGeo(), M.plug, n), up = new Array(n).fill(false), used = new Array(n).fill(false), colour = new THREE.Color();
  plugs.frustumCulled = false;
  function sync() {
    for (let i = 0; i < n; i++) {
      const q = net?.at(info.id, i + 1), e = q && q.lead.ends[q.i];
      used[i] = !!q; up[i] = !!net?.up(info.id, i + 1);
      m4.makeTranslation(pos[i][0], pos[i][1], 0.002 + (e?.loose ? 0.008 : 0)); if (!q) m4.scale(new THREE.Vector3(0, 0, 0));
      plugs.setMatrixAt(i, m4); plugs.setColorAt(i, colour.setHex(q ? q.lead.colour : 0xffffff));
    }
    plugs.instanceMatrix.needsUpdate = true; plugs.instanceColor.needsUpdate = true;
  }
  sync(); portsPart.add(plugs);
  // link LEDs (switches)
  let leds = null;
  if (!cfg.patch) {
    leds = new THREE.InstancedMesh(geo(0.003, 0.0018, 0.001), (M.portLed ??= keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.4 }))), n);
    pos.forEach(([x, y], i) => { m4.makeTranslation(x + 0.0042, y + (i % 2 === 0 ? 0.0068 : -0.0068), 0.0035); leds.setMatrixAt(i, m4); });
    group.add(leds);
  } else {
    const strip = (M.strip ??= keep(new THREE.MeshStandardMaterial({ map: portStripTex(n), roughness: 0.7 })));
    const len = pos[n - 1][0] - pos[0][0] + pitch;
    group.add(box(len, 0.006, 0.0008, strip, (pos[0][0] + pos[n - 1][0]) / 2, H * 0.78, 0.0035));
  }
  add(portsPart);
  if (!cfg.patch) {
    for (let s = 0; s < 4; s++) group.add(box(0.012, 0.009, 0.006, M.silver, 0.148 + s * 0.0145, H / 2 + (s % 2 ? -0.006 : 0.006), 0.003));
    group.add(box(0.012, 0.009, 0.004, M.blue, 0.2, H / 2 - 0.008, 0.003));
    group.add(box(0.003, 0.003, 0.002, ledMat(0x37d66b), 0.2, H / 2 + 0.008, 0.004));
    psuPart(b, 1, 0.16, H - 0.008, 0.18);
  }
  const off = new THREE.Color(0x1a2a1a), on = new THREE.Color(0x30ff70), act = new THREE.Color(0xffb020);
  let t = 0;
  function tick(dt) {
    if (!leds) return;
    t += dt; if (t < 0.12) return; t = 0;
    for (let i = 0; i < n; i++) leds.setColorAt(i, up[i] ? (Math.random() < 0.25 ? act : on) : off);
    leds.instanceColor.needsUpdate = true;
  }
  tick(1);
  const st = {};
  function click(p, hit) {
    const P = p.userData.part;
    if (P.kind === 'ports' && hit && hit.instanceId != null) return net?.tap ? net.tap(info.id, hit.instanceId + 1, emit) : null;
    return commonClick(P, st, emit);
  }
  dress(b, info, { kind: cfg.patch ? 'patch' : 'switch', ports: n });
  return { ...b, click, tick, benchDetail: false, ports: { n, pos: (p) => pos[p - 1], up: (p) => !cfg.patch && p % 2 === 1, sync } };
}

// ---------------------------------------------------------------- UPS and battery pack
// a replacement cartridge is a cleaner, bluer grey, so it can be told from the old one
function freshBattery(body, M) {
  if (body.isMesh) { body.material = M.batteryNew; return; }
  body.traverse(o => { if (o.isMesh && o.material.name === 'vc_matte') { o.material = o.material.clone(); o.material.color.setRGB(1.5, 1.9, 2.6); } });
}
function ups(info, emit, isPack) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  const faulty = !!(info.faults && info.faults.battery);
  tub(b); b.ears();
  group.add(box(W, 0.0015, D, M.chassis, 0, H - 0.00075, -D / 2));
  // battery cartridges behind the bezel
  const nb = 2, bw = 0.19;
  const bats = [];
  for (let i = 0; i < nb; i++) {
    const failed = faulty && i === 0;
    const p = part('Battery ' + (i + 1), [0, 0, 0.3], { kind: 'battery', failed, replaced: false });
    p.position.set(-0.1 + i * 0.2, H / 2, -0.004);
    const body = box(bw, H - 0.014, 0.36, M.battery, 0, 0, -0.18); p.add(body); p.userData.part.body = body;
    p.add(box(0.06, 0.008, 0.012, M.silver, 0, H / 2 - 0.016, 0.004));
    p.add(box(0.07, 0.022, 0.0006, M.label, 0, -0.005, 0.0005));
    add(p); bats.push(p);
  }
  // bezel with display
  const bezel = part('Front bezel', null, { kind: 'bezel', to: ASIDE.bezel, rotTo: [-Math.PI / 2, 0, 0] });
  bezel.position.set(0, H / 2, 0.016);
  const bm = new THREE.MeshStandardMaterial({ map: ventTex(), metalness: 0.4, roughness: 0.5 });
  bezel.add(box(0.41, H - 0.004, 0.014, bm, 0, 0, 0));
  let lcd = null;
  if (!isPack) {
    const lm = keep(new THREE.MeshStandardMaterial({ map: lcdTex(faulty ? ['REPLACE', 'BATTERY'] : ['ONLINE', 'LOAD 34%'], faulty), emissive: 0xffffff, emissiveIntensity: 0.25 }));
    lcd = box(0.07, 0.026, 0.002, lm, 0.12, 0.004, 0.008); bezel.add(lcd);
    if (info.hostname) bezel.add(box(0.07, 0.014, 0.0006, stickerMat(info.hostname), -0.12, -0.008, 0.0075));
    bezel.add(cyl(0.004, 0.004, M.silver, 0.17, 0.008, 0.008));
    bezel.add(cyl(0.004, 0.004, M.silver, 0.17, -0.006, 0.008));
    bezel.add(box(0.05, 0.008, 0.002, new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.5 }), -0.15, 0.01, 0.008));
  }
  const led = box(0.012, 0.008, 0.003, ledMat(0x37d66b), EAR - 0.012, H - 0.012, 0.005); group.add(led);
  const bl = blinker(); let fixedUps = false;
  bl.add(led, () => faulty && !fixedUps, () => 0x37d66b);
  add(bezel);
  // rear outlets
  for (let i = 0; i < (isPack ? 1 : 6); i++) group.add(box(0.022, 0.016, 0.006, M.port, -0.15 + i * 0.03, 0.02, -D - 0.002));
  if (!isPack) group.add(box(0.06, 0.02, 0.004, M.face, 0.14, H - 0.02, -D - 0.002));
  const st = { bezel: true };
  function click(p) {
    const P = p.userData.part;
    if (P.kind === 'bezel') { P.target = P.target ? 0 : 1; st.bezel = !P.target; emit(P.target ? 'bezel_off' : 'bezel_on'); return P.target ? 'Front bezel removed and set on the bench' : 'Front bezel refitted'; }
    if (P.kind === 'battery') {
      if (st.bezel) return 'Remove the front bezel first';
      if (!P.target) { P.target = 1; emit(P.failed && !P.replaced ? 'battery_out_faulty' : 'battery_out'); return `${P.name} disconnected and pulled out` + (P.failed && !P.replaced ? ' (failed cartridge)' : ''); }
      if (P.failed && !P.replaced) {
        P.replaced = true; freshBattery(P.body, M); P.target = 0; fixedUps = true;
        if (lcd) { lcd.material.map = lcdTex(['ONLINE', 'CHARGING'], false); lcd.material.needsUpdate = true; }
        emit('battery_replaced'); return 'New battery cartridge fitted – UPS self-test passed';
      }
      P.target = 0; emit('battery_in'); return `${P.name} reinserted`;
    }
    return commonClick(P, st, emit);
  }
  dress(b, info, { kind: isPack ? 'battery' : 'ups' });
  return { ...b, click, tick: bl.tick, benchDetail: false };
}

// ---------------------------------------------------------------- blade / storage enclosure
function enclosure(info, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  group.add(box(W, H, D - 0.52, M.chassis, 0, H / 2, -0.52 - (D - 0.52) / 2));
  group.add(box(W, 0.004, 0.52, M.chassis, 0, H - 0.002, -0.26));
  group.add(box(W, 0.004, 0.52, M.chassis, 0, 0.002, -0.26));
  group.add(box(0.003, H, 0.52, M.chassis, -W / 2, H / 2, -0.26));
  group.add(box(0.003, H, 0.52, M.chassis, W / 2, H / 2, -0.26));
  b.ears();
  const sw = 0.0485, sh = (H - 0.03) / 2;
  const bays = (info.bays || 'BBBBBBBB/BBBBBB--').split('/'); b.blanks = [];
  for (let r = 0, i = -1; r < 2; r++) for (let c = 0; c < 8; c++) {
    const kind = (bays[1 - r] || '')[c] || '-', blank = kind === '-'; if (!blank) i++;
    const y = 0.012 + sh * (r + 0.5) + (r ? 0.006 : 0), x = -0.194 + sw * (c + 0.5);
    if (blank) { b.blanks.push([x, y]); group.add(box(sw - 0.002, sh - 0.004, 0.004, M.face, x, y, -0.002)); continue; }
    const p = part(`Blade ${i + 1}`, [0, 0, 0.32], { kind: 'module', variant: kind === 'S' ? 'storage' : '' });
    p.position.set(x, y, 0);
    p.add(box(sw - 0.002, sh - 0.004, 0.004, M.grille, 0, 0, -0.002));
    p.add(box(sw - 0.006, sh - 0.008, 0.5, M.psu, 0, 0, -0.254));
    p.add(box(0.008, sh * 0.5, 0.008, M.silver, -sw / 2 + 0.008, 0, 0.004));
    p.add(box(0.004, 0.004, 0.002, ledMat(0x37d66b), sw / 2 - 0.008, sh / 2 - 0.012, 0.001));
    p.add(box(0.004, 0.004, 0.002, ledMat(0x3d9bff), sw / 2 - 0.008, sh / 2 - 0.02, 0.001));
    add(p);
  }
  group.add(box(0.03, 0.05, 0.004, M.face, 0, H - 0.012, 0.004));
  for (let i = 0; i < 4; i++) psuPart(b, i + 1, -0.15 + i * 0.1, 0.07);
  for (let i = 0; i < 6; i++) group.add(box(0.06, 0.06, 0.004, M.grille, -0.16 + i * 0.064, H - 0.07, -D - 0.002));
  const st = {};
  dress(b, info, { kind: 'enclosure' });
  return { ...b, click: (p) => commonClick(p.userData.part, st, emit), tick() {}, benchDetail: false };
}

// ---------------------------------------------------------------- appliances (lab kit, chassis, generic)
function appliance(info, style, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  tub(b); b.ears();
  if (style === 'lab') {
    group.add(box(W - 0.004, H - 0.004, 0.004, M.lab, 0, H / 2, -0.002));
    const n = Math.min(4, Math.floor(H / 0.03));
    for (let i = 0; i < 4; i++) group.add(cyl(0.008, 0.012, M.knob, -0.02 + i * 0.05, H * 0.62, 0.006));
    for (let i = 0; i < 4; i++) group.add(cyl(0.005, 0.01, M.bnc, -0.02 + i * 0.05 + 0.02, H * 0.22, 0.005));
    group.add(box(0.012, 0.012, 0.006, ledMat(0x37d66b), 0.19, H * 0.8, 0.003));
    void n;
  } else if (style === 'chassis') {
    group.add(box(W - 0.004, H - 0.004, 0.004, M.vent, 0, H / 2, -0.002));
    group.add(box(0.1, 0.03, 0.003, lcdMatSmall(['READY', 'TEMP 24C']), 0.12, H - 0.03, 0.002));
    for (const s of [-1, 1]) { group.add(box(0.012, H * 0.6, 0.012, M.silver, s * 0.2, H / 2, 0.03)); group.add(box(0.012, 0.012, 0.03, M.silver, s * 0.2, H * 0.8, 0.015)); group.add(box(0.012, 0.012, 0.03, M.silver, s * 0.2, H * 0.2, 0.015)); }
  } else {
    group.add(box(W - 0.004, H - 0.004, 0.004, M.vent, 0, H / 2, -0.002));
    group.add(box(0.12, Math.min(0.016, H * 0.4), 0.003, M.face, 0.12, H / 2, 0.001));
    for (let i = 0; i < 3; i++) group.add(box(0.004, 0.003, 0.002, ledMat([0x37d66b, 0x37d66b, 0x3d9bff][i]), 0.08 + i * 0.012, H / 2, 0.004));
  }
  group.add(box(W - 0.01, 0.002, D - 0.1, M.board, 0, 0.003, -D / 2));
  const mod = part(style === 'lab' ? 'Trainer module' : 'Controller board', [0, 0.1, 0], { kind: 'module', needsLid: true });
  mod.position.set(-0.05, 0.004, -D / 2);
  mod.add(box(0.2, Math.min(0.03, H - 0.012), 0.16, M.board, 0, Math.min(0.015, (H - 0.012) / 2), 0));
  mod.add(box(0.06, Math.min(0.02, H - 0.014), 0.06, M.alu, 0.04, Math.min(0.02, H - 0.014) / 2 + 0.002, 0));
  add(mod);
  group.add(box(0.12, Math.min(0.06, H - 0.01), 0.18, M.psu, 0.14, Math.min(0.06, H - 0.01) / 2 + 0.004, -D + 0.11));
  for (let i = 0; i < 3; i++) group.add(box(0.014, 0.012, 0.006, M.port, -0.1 + i * 0.02, 0.014, -D - 0.002));
  lidPart(b);
  const st = { lid: false };
  dress(b, info, { kind: 'appliance', style });
  return { ...b, click: (p) => commonClick(p.userData.part, st, emit), tick() {}, benchDetail: false };
}
function lcdMatSmall(lines) { return keep(new THREE.MeshStandardMaterial({ map: lcdTex(lines, false), emissive: 0xffffff, emissiveIntensity: 0.2 })); }

// ---------------------------------------------------------------- shelf with small devices
function shelf(info, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  b.ears();
  group.add(box(W, 0.003, D, M.shelf, 0, 0.0015, -D / 2));
  group.add(box(W, 0.012, 0.003, M.shelf, 0, 0.006, 0));
  const names = ['Router', 'Firewall', '8-port switch'];
  names.forEach((nm, i) => {
    const w = 0.12, h = Math.min(0.035, H - 0.01), d = 0.14;
    const p = part(nm, [0, 0.12, 0.05], { kind: 'module' });
    p.position.set(-0.14 + i * 0.14, 0.003, -0.09);
    p.add(box(w, h, d, i === 1 ? M.orange : M.face, 0, h / 2, 0));
    for (let k = 0; k < (i === 2 ? 8 : 4); k++) {
      p.add(box(0.009, 0.007, 0.003, M.port, -w / 2 + 0.012 + k * 0.0125, h * 0.4, d / 2 + 0.001));
      p.add(box(0.002, 0.002, 0.001, ledMat(0x37d66b), -w / 2 + 0.012 + k * 0.0125, h * 0.4 + 0.006, d / 2 + 0.002));
    }
    p.add(box(0.004, 0.004, 0.002, ledMat(0x3d9bff), w / 2 - 0.01, h * 0.75, d / 2 + 0.001));
    add(p);
  });
  const st = {};
  dress(b, info, { kind: 'shelf' });
  return { ...b, click: (p) => commonClick(p.userData.part, st, emit), tick() {}, benchDetail: false };
}

// ---------------------------------------------------------------- entry point
export function build(info, { detail = false, emit = () => {} } = {}) {
  const c = classify(info.type);
  if (!c) return null;
  let m;
  switch (c.kind) {
    case 'server': m = detail ? serverDetailed(info, c.style, emit) : serverLight(info, c.style, emit); break;
    case 'switch': m = portPanel(info, { ports: c.ports, patch: false, initialPlugged: true }, emit); break;
    case 'patch': m = portPanel(info, { ports: 24, patch: true, initialPlugged: true }, emit); break;
    case 'ups': m = ups(info, emit, false); break;
    case 'battery': m = ups(info, emit, true); break;
    case 'enclosure': m = enclosure(info, emit); break;
    case 'shelf': m = shelf(info, emit); break;
    default: m = appliance(info, c.style, emit);
  }
  m.kind = c.kind; m.group.name = info.id + (detail ? '_detail' : '_model');
  return m;
}
