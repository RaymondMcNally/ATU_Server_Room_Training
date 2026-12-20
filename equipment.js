// Procedural rack equipment with working parts.
// Local frame for every model: x across the rack (ears at ±0.2413 m), y up from the device
// bottom, front face at z = 0, body running back to z = -depth.
//
// build(info, opts) returns a model:
//   { group, parts, click(part, hit) -> message, update(dt), tick(dt), reset(), benchDetail }
// For servers the rack version is a light shell; call build(info, {detail:true}) for the bench.
import * as THREE from 'three';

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
const ledMat = (hex) => ledCache[hex] ??= new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 2.2, roughness: 0.3 });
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
function base(info) {
  const H = info.height_u * U - 0.0014, D = info.size[2];
  const group = new THREE.Group(), parts = [];
  const add = (p) => { p.userData.part.home = p.position.clone(); group.add(p); parts.push(p); return p; };
  const ears = () => {
    const M = mats();
    group.add(box(0.024, H, 0.004, M.ear, -EAR + 0.012, H / 2, 0.002));
    group.add(box(0.024, H, 0.004, M.ear, EAR - 0.012, H / 2, 0.002));
  };
  function update(dt) {
    for (const p of parts) {
      const P = p.userData.part;
      if (P.off && Math.abs(P.k - P.target) > 1e-4) {
        P.k += (P.target - P.k) * Math.min(1, dt * 8);
        if (Math.abs(P.k - P.target) < 0.002) P.k = P.target;
        p.position.copy(P.home).addScaledVector(P.off, P.k);
        if (P.fade) { P.mat.opacity = 1 - P.k; p.visible = P.k < 0.98; }
      } else if (P.pulseBack && P.target === 1) { P.target = 0; P.pulseBack = false; }
      if (P.rotor && !P.target) P.rotor.rotation.z += dt * 40;
    }
  }
  function reset() {
    for (const p of parts) { const P = p.userData.part; P.k = P.target = 0; p.position.copy(P.home); if (P.fade) { P.mat.opacity = 1; p.visible = true; } }
  }
  return { H, D, group, parts, add, ears, update, reset };
}
// Simple tub (floor, sides, rear) for models that open up on the bench.
function tub(b, rearCutH = 0) {
  const M = mats(), { H, D, group } = b;
  group.add(box(W, 0.0015, D, M.chassis, 0, 0.00075, -D / 2));
  group.add(box(0.0015, H - 0.002, D, M.chassis, -W / 2, H / 2, -D / 2));
  group.add(box(0.0015, H - 0.002, D, M.chassis, W / 2, H / 2, -D / 2));
  group.add(box(W, H - rearCutH, 0.0015, M.chassis, 0, rearCutH + (H - rearCutH) / 2, -D));
  if (rearCutH) group.add(box(0.25, rearCutH, 0.0015, M.chassis, 0, rearCutH / 2, -D));
}
function lidPart(b, label = true) {
  const M = mats(), { H, D } = b;
  const lid = part('Top cover', [0, Math.max(0.2, H + 0.1), -0.06], { kind: 'lid' });
  lid.position.set(0, H - 0.00075, -D / 2);
  lid.add(box(W + 0.002, 0.0015, D, M.lid, 0, 0, 0));
  if (label) lid.add(box(0.11, 0.0004, 0.055, M.label, 0.1, 0.001, D / 2 - 0.16));
  lid.add(box(0.05, 0.004, 0.02, M.blue, -0.12, 0.002, D / 2 - 0.06));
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
// Generic click handling shared by most models
function commonClick(P, st, emit) {
  if (P.kind === 'lid') { P.target = P.target ? 0 : 1; st.lid = !!P.target; emit(st.lid ? 'lid_open' : 'lid_closed'); return st.lid ? 'Cover removed' : 'Cover refitted'; }
  if (P.kind === 'psu') { P.target = P.target ? 0 : 1; emit('psu'); return P.target ? `${P.name} pulled (redundant supply keeps it running)` : `${P.name} refitted`; }
  if (P.needsLid && !st.lid) return 'Remove the top cover first';
  if (P.kind === 'fan') { P.target = P.target ? 0 : 1; emit('fan'); return P.target ? `${P.name} lifted out` : `${P.name} refitted`; }
  if (P.kind === 'dimm') { P.target = 1; P.pulseBack = true; emit('dimm'); return `${P.name} reseated`; }
  if (P.kind === 'module') { P.target = P.target ? 0 : 1; emit('module'); return P.target ? `${P.name} pulled out` : `${P.name} reinserted`; }
  return null;
}

// ---------------------------------------------------------------- servers
function serverLight(info, style) {
  const M = mats(), b = base(info), { H, D, group } = b;
  group.add(box(W, H, D, M.chassis, 0, H / 2, -D / 2));
  b.ears();
  const bm = new THREE.MeshStandardMaterial({ map: bezelTex(style, 0.41 / (H - 0.006)), metalness: 0.3, roughness: 0.5 });
  group.add(box(0.41, H - 0.006, 0.012, bm, 0, H / 2, 0.012));
  group.add(box(0.004, 0.004, 0.002, ledMat(0x3d9bff), -EAR + 0.012, H - 0.01, 0.005));
  group.add(box(0.006, 0.006, 0.003, ledMat(0x37d66b), EAR - 0.012, H - 0.01, 0.005));
  if (info.faultKind === 'drive') group.add(box(0.012, 0.003, 0.002, ledMat(0xffa020), EAR - 0.012, 0.012, 0.006));
  return { ...b, click: () => null, tick() {}, benchDetail: true };
}
function serverDetailed(info, style, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  const failedBay = info.faultKind === 'drive' ? info.faultArg : -1;
  tub(b, 0.046);
  b.ears();
  group.add(box(0.004, 0.004, 0.002, ledMat(0x3d9bff), -EAR + 0.012, H - 0.01, 0.005));
  group.add(cyl(0.0045, 0.004, ledMat(0x37d66b), EAR - 0.012, H - 0.012, 0.005));
  let sysLed = box(0.012, 0.003, 0.002, ledMat(failedBay >= 0 ? 0xffa020 : 0x3d9bff), EAR - 0.012, 0.012, 0.005); group.add(sysLed);
  group.add(box(W - 0.004, H - 0.006, 0.004, M.board, 0, H / 2, -0.152));
  // drives: 4 across, 3 rows in 2U, 1 row in 1U
  const rows = info.height_u >= 2 ? 3 : 1, cw = 0.1016, rh = (H - 0.008) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) {
    const bay = r * 4 + c, failed = bay === failedBay;
    const p = part('Drive bay ' + bay, [0, 0, 0.12], { kind: 'drive', bay, failed, replaced: false });
    p.position.set(-2 * cw + cw * (c + 0.5), 0.004 + rh * (r + 0.5), 0);
    p.add(box(cw - 0.002, rh - 0.002, 0.004, M.grille, 0, 0, -0.002));
    p.add(box(cw - 0.03, 0.004, 0.006, M.silver, -0.006, -rh / 2 + 0.005, 0.002));
    p.add(box(0.098, rh - 0.004, 0.145, M.disk, 0, 0, -0.077));
    const led = box(0.004, 0.003, 0.002, ledMat(failed ? 0xffa020 : 0x37d66b), cw / 2 - 0.01, rh / 2 - 0.004, 0.001);
    p.add(led); p.userData.part.led = led;
    add(p);
  }
  const bezel = part('Front bezel', [0, 0, 0.22], { kind: 'bezel', fade: true });
  bezel.position.set(0, H / 2, 0.014);
  const bm = new THREE.MeshStandardMaterial({ map: bezelTex(style, 0.41 / (H - 0.006)), metalness: 0.3, roughness: 0.5, transparent: true });
  bezel.add(box(0.41, H - 0.006, 0.012, bm, 0, 0, 0)); bezel.userData.part.mat = bm; add(bezel);
  group.add(box(W - 0.006, 0.002, D - 0.2, M.board, 0, 0.003, -0.17 - (D - 0.2) / 2));
  // fans
  const fh = Math.min(0.068, H - 0.012);
  for (let i = 0; i < 6; i++) {
    const p = part('Fan ' + (i + 1), [0, 0.12, 0], { kind: 'fan', needsLid: true });
    p.position.set(-0.18 + i * 0.072, 0.004 + fh / 2, -0.21);
    p.add(box(0.066, fh, 0.038, M.fan, 0, 0, 0));
    const rotor = new THREE.Group();
    for (let k = 0; k < 7; k++) { const arm = new THREE.Group(); const bl = box(fh * 0.38, 0.008, 0.002, M.blade, fh * 0.19, 0, 0); bl.rotation.x = 0.5; arm.add(bl); arm.rotation.z = k / 7 * Math.PI * 2; rotor.add(arm); }
    rotor.position.z = 0.02; p.add(rotor); p.userData.part.rotor = rotor;
    p.add(box(0.02, 0.006, 0.01, M.orange, 0, fh / 2 + 0.003, 0));
    add(p);
  }
  // CPUs + DIMMs
  const hsH = Math.min(0.05, H - 0.016), dH = Math.min(0.031, H - 0.012), cz = -0.21 - 0.15;
  [-0.1, 0.1].forEach((cx, ci) => {
    const hs = new THREE.Group(); hs.position.set(cx, 0.004, cz);
    hs.add(box(0.09, 0.006, 0.1, M.alu, 0, 0.003, 0));
    for (let f = 0; f < 16; f++) hs.add(box(0.0012, hsH, 0.1, M.alu, -0.042 + f * 0.0056, 0.006 + hsH / 2, 0));
    group.add(hs);
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 6; i++) {
      const p = part(`DIMM ${ci ? 'B' : 'A'}${side < 0 ? i + 1 : i + 7}`, [0, 0.05, 0], { kind: 'dimm', needsLid: true });
      p.position.set(cx + side * (0.056 + i * 0.0085), 0.004, cz);
      p.add(box(0.0014, dH, 0.133, M.dimm, 0, dH / 2 + 0.002, 0));
      p.add(box(0.0016, 0.004, 0.128, M.gold, 0, 0.002, 0));
      add(p);
    }
  });
  group.add(box(0.15, H - 0.016, 0.14, M.chassis, -0.02, (H - 0.016) / 2 + 0.004, -D + 0.1));
  const ph = Math.min(0.04, H - 0.006);
  psuPart(b, 1, -0.168, ph); psuPart(b, 2, 0.168, ph);
  for (let i = 0; i < 4; i++) { group.add(box(0.014, 0.012, 0.006, M.port, -0.06 + i * 0.018, 0.012, -D - 0.002)); group.add(box(0.003, 0.002, 0.001, ledMat(i < 2 ? 0x37d66b : 0xffa020), -0.064 + i * 0.018, 0.019, -D - 0.005)); }
  group.add(box(0.03, 0.01, 0.004, M.blue, 0.04, 0.012, -D - 0.002));
  lidPart(b);
  const st = { bezel: true, lid: false };
  function click(p) {
    const P = p.userData.part;
    if (P.kind === 'bezel') { P.target = P.target ? 0 : 1; st.bezel = !P.target; emit(P.target ? 'bezel_off' : 'bezel_on'); return P.target ? 'Bezel removed' : 'Bezel refitted'; }
    if (P.kind === 'drive') {
      if (st.bezel) return 'Remove the bezel first';
      if (!P.target) { P.target = 1; emit(P.failed && !P.replaced ? 'drive_out_faulty' : 'drive_out', P.bay); return `Drive ${P.bay} ejected` + (P.failed && !P.replaced ? ' (faulty drive)' : ''); }
      if (P.failed && !P.replaced) {
        P.replaced = true; P.led.material = ledMat(0x37d66b); P.target = 0; sysLed.material = ledMat(0x3d9bff);
        emit('drive_replaced', P.bay); return `Replacement drive in bay ${P.bay} – array rebuilding`;
      }
      P.target = 0; emit('drive_in', P.bay); return `Drive ${P.bay} reinserted`;
    }
    return commonClick(P, st, emit);
  }
  return { ...b, click, tick() {}, benchDetail: false };
}

// ---------------------------------------------------------------- port panels (switches, patch panels)
function portPanel(info, cfg, emit) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  const n = cfg.ports, rows = cfg.patch ? 1 : 2, cols = n / rows;
  const pitch = cfg.patch ? 0.0148 : 0.0134, gap = 0.006, groupOf = cfg.patch ? 6 : 6;
  const x0 = cfg.patch ? -0.2 : -0.205;
  group.add(box(W, H, D, cfg.patch ? M.face : M.chassis, 0, H / 2, -D / 2));
  b.ears();
  group.add(box(W - 0.002, H - 0.002, 0.003, M.face, 0, H / 2, 0.0015));
  const pos = [];
  for (let i = 0; i < n; i++) {
    const col = cfg.patch ? i : Math.floor(i / 2), row = cfg.patch ? 0 : i % 2;
    const x = x0 + col * pitch + Math.floor(col / groupOf) * gap + pitch / 2;
    const y = rows === 1 ? H * 0.42 : H / 2 + (row === 0 ? 0.0072 : -0.0072);
    pos.push([x, y]);
  }
  // clickable port holes (instanced)
  const holes = new THREE.InstancedMesh(geo(0.0112, 0.0095, 0.004), M.port, n);
  const m4 = new THREE.Matrix4();
  pos.forEach(([x, y], i) => { m4.makeTranslation(x, y, 0.002); holes.setMatrixAt(i, m4); });
  const portsPart = part('Ports', null, { kind: 'ports' }); portsPart.add(holes);
  // plugs (instanced, hidden when unplugged)
  const plugGeo = new THREE.BoxGeometry(0.0108, 0.009, 0.045); plugGeo.translate(0, 0, 0.0225);
  const plugs = new THREE.InstancedMesh(plugGeo, M.plug, n);
  const palette = [0x3b82f6, 0xeab308, 0x22c55e, 0xf97316, 0xe5e7eb, 0xef4444];
  const plugged = new Array(n).fill(false);
  let seed = info.u_bottom * 31 + info.rack.charCodeAt(1) * 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  pos.forEach((_, i) => { plugged[i] = cfg.initialPlugged && rnd() < 0.45 && !(info.freePorts || []).includes(i + 1); plugs.setColorAt(i, new THREE.Color(palette[Math.floor(rnd() * palette.length)])); });
  function setPlug(i) {
    const [x, y] = pos[i];
    m4.makeTranslation(x, y, 0.002); if (!plugged[i]) m4.scale(new THREE.Vector3(0, 0, 0));
    plugs.setMatrixAt(i, m4); plugs.instanceMatrix.needsUpdate = true;
  }
  pos.forEach((_, i) => setPlug(i));
  portsPart.add(plugs);
  // link LEDs (switches)
  let leds = null;
  if (!cfg.patch) {
    leds = new THREE.InstancedMesh(geo(0.003, 0.0018, 0.001), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.4 }), n);
    pos.forEach(([x, y], i) => { m4.makeTranslation(x + 0.0035, y + (i % 2 === 0 ? 0.0068 : -0.0068), 0.0035); leds.setMatrixAt(i, m4); });
    group.add(leds);
  } else {
    const strip = new THREE.MeshStandardMaterial({ map: portStripTex(n), roughness: 0.7 });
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
    for (let i = 0; i < n; i++) leds.setColorAt(i, plugged[i] ? (Math.random() < 0.25 ? act : on) : off);
    leds.instanceColor.needsUpdate = true;
  }
  tick(1);
  const st = {};
  function click(p, hit) {
    const P = p.userData.part;
    if (P.kind === 'ports' && hit && hit.instanceId != null) {
      const i = hit.instanceId; plugged[i] = !plugged[i]; setPlug(i);
      emit(plugged[i] ? 'plug' : 'unplug', i + 1);
      return `Port ${i + 1} ${plugged[i] ? 'patched' : 'unplugged'}`;
    }
    return commonClick(P, st, emit);
  }
  return { ...b, click, tick, benchDetail: false };
}

// ---------------------------------------------------------------- UPS and battery pack
function ups(info, emit, isPack) {
  const M = mats(), b = base(info), { H, D, group, add } = b;
  const faulty = info.faultKind === 'battery';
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
  const bezel = part('Front bezel', [0, 0, 0.22], { kind: 'bezel', fade: true });
  bezel.position.set(0, H / 2, 0.016);
  const bm = new THREE.MeshStandardMaterial({ map: ventTex(), metalness: 0.4, roughness: 0.5, transparent: true });
  bezel.add(box(0.41, H - 0.004, 0.014, bm, 0, 0, 0)); bezel.userData.part.mat = bm;
  let lcd = null;
  if (!isPack) {
    const lm = new THREE.MeshStandardMaterial({ map: lcdTex(faulty ? ['REPLACE', 'BATTERY'] : ['ONLINE', 'LOAD 34%'], faulty), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0.25, transparent: true });
    lcd = box(0.07, 0.026, 0.002, lm, 0.12, 0.004, 0.008); bezel.add(lcd);
    bezel.add(cyl(0.004, 0.004, M.silver, 0.17, 0.008, 0.008));
    bezel.add(cyl(0.004, 0.004, M.silver, 0.17, -0.006, 0.008));
    bezel.userData.part.extraMats = [lm];
    const label = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.5, transparent: true });
    bezel.add(box(0.05, 0.008, 0.002, label, -0.15, 0.01, 0.008)); bezel.userData.part.extraMats.push(label);
  }
  const led = box(0.006, 0.006, 0.003, ledMat(faulty ? 0xffa020 : 0x37d66b), EAR - 0.012, H - 0.012, 0.005); group.add(led);
  add(bezel);
  // rear outlets
  for (let i = 0; i < (isPack ? 1 : 6); i++) group.add(box(0.022, 0.016, 0.006, M.port, -0.15 + i * 0.03, 0.02, -D - 0.002));
  if (!isPack) group.add(box(0.06, 0.02, 0.004, M.face, 0.14, H - 0.02, -D - 0.002));
  const st = { bezel: true };
  function setBezelOpacity(o) { (bezel.userData.part.extraMats || []).forEach(m => m.opacity = o); }
  const baseUpdate = b.update;
  function update(dt) { baseUpdate(dt); setBezelOpacity(bm.opacity); }
  function click(p) {
    const P = p.userData.part;
    if (P.kind === 'bezel') { P.target = P.target ? 0 : 1; st.bezel = !P.target; emit(P.target ? 'bezel_off' : 'bezel_on'); return P.target ? 'Front bezel removed' : 'Front bezel refitted'; }
    if (P.kind === 'battery') {
      if (st.bezel) return 'Remove the front bezel first';
      if (!P.target) { P.target = 1; emit(P.failed && !P.replaced ? 'battery_out_faulty' : 'battery_out'); return `${P.name} disconnected and pulled out` + (P.failed && !P.replaced ? ' (failed cartridge)' : ''); }
      if (P.failed && !P.replaced) {
        P.replaced = true; P.body.material = M.batteryNew; P.target = 0; led.material = ledMat(0x37d66b);
        if (lcd) { lcd.material.map = lcdTex(['ONLINE', 'CHARGING'], false); lcd.material.needsUpdate = true; }
        emit('battery_replaced'); return 'New battery cartridge fitted – UPS self-test passed';
      }
      P.target = 0; emit('battery_in'); return `${P.name} reinserted`;
    }
    return commonClick(P, st, emit);
  }
  return { ...b, update, click, tick() {}, benchDetail: false };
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
  for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) {
    const i = r * 8 + c, blank = i >= 13;
    const y = 0.012 + sh * (r + 0.5) + (r ? 0.006 : 0), x = -0.194 + sw * (c + 0.5);
    if (blank) { group.add(box(sw - 0.002, sh - 0.004, 0.004, M.face, x, y, -0.002)); continue; }
    const p = part(`Blade ${i + 1}`, [0, 0, 0.32], { kind: 'module' });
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
  return { ...b, click: (p) => commonClick(p.userData.part, st, emit), tick() {}, benchDetail: false };
}
function lcdMatSmall(lines) { return new THREE.MeshStandardMaterial({ map: lcdTex(lines, false), emissive: 0xffffff, emissiveIntensity: 0.2 }); }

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
  return { ...b, click: (p) => commonClick(p.userData.part, st, emit), tick() {}, benchDetail: false };
}

// ---------------------------------------------------------------- entry point
export function build(info, { detail = false, emit = () => {} } = {}) {
  const c = classify(info.type);
  if (!c) return null;
  let m;
  switch (c.kind) {
    case 'server': m = detail ? serverDetailed(info, c.style, emit) : serverLight(info, c.style); break;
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
