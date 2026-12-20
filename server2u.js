// Procedural 2U rack server: a light shell for the rack, and a detailed model with
// working parts (bezel, hot-swap drives, lid, fans, DIMMs, PSUs) for the bench.
// Local frame: x across the rack (ears at ±0.2413 m), y up from the bottom, front face at z=0,
// body running back to z=-D.
import * as THREE from 'three';

export const U = 0.04445;
const W = 0.434, EAR = 0.2413, D = 0.72;

// ---------- textures ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
let TEX = null;
function textures() {
  if (TEX) return TEX;
  const bezel = canvasTex(1024, 200, (g, w, h) => {
    g.fillStyle = '#1a1c20'; g.fillRect(0, 0, w, h);
    const r = 30, dx = r * 1.5, dy = Math.sqrt(3) * r;
    g.lineWidth = 5; g.strokeStyle = '#aeb6c0';
    for (let col = -1; col < w / dx + 1; col++) for (let row = -1; row < h / dy + 1; row++) {
      const cx = col * dx, cy = row * dy + (col % 2 ? dy / 2 : 0);
      if (Math.abs(cx - w / 2) < 120 && Math.abs(cy - h / 2) < 40) continue;
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; g.lineTo(cx + (r - 4) * Math.cos(a), cy + (r - 4) * Math.sin(a)); }
      g.closePath(); g.stroke();
    }
    g.fillStyle = '#2a2d33'; g.fillRect(w / 2 - 110, h / 2 - 30, 220, 60);
    g.fillStyle = '#d7dde4'; g.font = '600 30px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('2U SERVER', w / 2, h / 2 + 1);
  });
  const grille = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#26292e'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0c0e';
    for (let y = 6; y < h - 4; y += 7) for (let x = 6 + ((y / 7) % 2) * 3; x < w * 0.72; x += 7) { g.beginPath(); g.arc(x, y, 2.3, 0, 7); g.fill(); }
  });
  const label = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#e9ecef'; g.fillRect(0, 0, w, h); g.fillStyle = '#222';
    g.font = '600 22px system-ui,sans-serif'; g.fillText('Service tag', 14, 34);
    g.font = '18px ui-monospace,monospace'; g.fillText('ATU-SRV-2U', 14, 66);
    for (let i = 0; i < 46; i++) g.fillRect(14 + i * 5, 84, (i * 7) % 3 + 1, 30);
  });
  const board = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1d5a39'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2f7a50'; g.lineWidth = 2;
    for (let i = 0; i < 60; i++) { g.beginPath(); const x = (i * 97) % w, y = (i * 53) % h; g.moveTo(x, y); g.lineTo(x + 40 + (i % 5) * 20, y); g.lineTo(x + 40 + (i % 5) * 20, y + 30); g.stroke(); }
  });
  TEX = { bezel, grille, label, board };
  return TEX;
}

// ---------- materials (shared) ----------
let MAT = null;
function mats() {
  if (MAT) return MAT;
  const t = textures();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  MAT = {
    chassis: std({ color: 0x3a3e45, metalness: 0.7, roughness: 0.42 }),
    lid: std({ color: 0x4a4f57, metalness: 0.75, roughness: 0.35 }),
    dark: std({ color: 0x15171a, metalness: 0.3, roughness: 0.6 }),
    ear: std({ color: 0x23262b, metalness: 0.4, roughness: 0.5 }),
    silver: std({ color: 0xb8bec6, metalness: 0.9, roughness: 0.25 }),
    alu: std({ color: 0xc9ced4, metalness: 0.85, roughness: 0.3 }),
    disk: std({ color: 0x6f757e, metalness: 0.7, roughness: 0.45 }),
    bezel: std({ map: t.bezel, metalness: 0.3, roughness: 0.5, transparent: true }),
    grille: std({ map: t.grille, metalness: 0.5, roughness: 0.5 }),
    label: std({ map: t.label, roughness: 0.8 }),
    board: std({ map: t.board, roughness: 0.7 }),
    dimm: std({ color: 0x1f2226, metalness: 0.6, roughness: 0.4 }),
    dimmGold: std({ color: 0xc9a227, metalness: 1, roughness: 0.3 }),
    fan: std({ color: 0x101113, roughness: 0.7 }),
    blade: std({ color: 0x2b2e33, roughness: 0.6 }),
    psu: std({ color: 0x2e3136, metalness: 0.6, roughness: 0.45 }),
    port: std({ color: 0x050506, roughness: 0.9 }),
    blue: std({ color: 0x2a62c9, roughness: 0.5 }),
    orange: std({ color: 0xe0782a, roughness: 0.5 }),
  };
  return MAT;
}
const ledMat = (hex) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 2.2, roughness: 0.3 });

const G = {};
function geo(w, h, d) { const k = w + ',' + h + ',' + d; return G[k] ??= new THREE.BoxGeometry(w, h, d); }
function box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(geo(w, h, d), mat); m.position.set(x, y, z); return m; }

// A part is a Group that animates between home and home+off when toggled.
function part(name, off, opts = {}) {
  const g = new THREE.Group(); g.name = name;
  g.userData.part = { name, off: new THREE.Vector3(...off), k: 0, target: 0, ...opts };
  return g;
}
function finishPart(g) { g.userData.part.home = g.position.clone(); return g; }

// ---------- light shell (used in the rack) ----------
export function buildLight(units = 2) {
  const M = mats(), H = units * U - 0.0014;
  const g = new THREE.Group(); g.name = 'light';
  g.add(box(W, H, D, M.chassis, 0, H / 2, -D / 2));
  g.add(box(0.024, H, 0.004, M.ear, -EAR + 0.012, H / 2, 0.002));
  g.add(box(0.024, H, 0.004, M.ear, EAR - 0.012, H / 2, 0.002));
  const bz = box(0.41, H - 0.006, 0.012, M.bezel, 0, H / 2, 0.012); g.add(bz);
  g.add(box(0.004, 0.004, 0.002, ledMat(0x3d9bff), -EAR + 0.012, H - 0.012, 0.005));
  g.add(box(0.006, 0.006, 0.003, ledMat(0x37d66b), EAR - 0.012, H - 0.012, 0.005));
  return g;
}

// ---------- detailed model (used on the bench) ----------
export function buildDetailed({ units = 2, failedBay = -1, onEvent = () => {} } = {}) {
  const M = mats(), H = units * U - 0.0014;
  const root = new THREE.Group(); root.name = 'detailed';
  const parts = [];
  const add = (p) => { finishPart(p); root.add(p); parts.push(p); return p; };

  // chassis tub: floor, sides, front-ear block, rear panel
  root.add(box(W, 0.0015, D, M.chassis, 0, 0.00075, -D / 2));
  root.add(box(0.0015, H - 0.002, D, M.chassis, -W / 2, H / 2, -D / 2));
  root.add(box(0.0015, H - 0.002, D, M.chassis, W / 2, H / 2, -D / 2));
  root.add(box(W, H - 0.046, 0.0015, M.chassis, 0, 0.046 + (H - 0.046) / 2, -D));
  root.add(box(0.25, 0.046, 0.0015, M.chassis, 0, 0.023, -D));
  // ears with status LEDs and power button
  root.add(box(0.024, H, 0.004, M.ear, -EAR + 0.012, H / 2, 0.002));
  root.add(box(0.024, H, 0.004, M.ear, EAR - 0.012, H / 2, 0.002));
  root.add(box(0.004, 0.004, 0.002, ledMat(0x3d9bff), -EAR + 0.012, H - 0.012, 0.005));
  const pwr = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 20), ledMat(0x37d66b));
  pwr.rotation.x = Math.PI / 2; pwr.position.set(EAR - 0.012, H - 0.014, 0.005); root.add(pwr);
  const ledFront = box(0.012, 0.003, 0.002, ledMat(failedBay >= 0 ? 0xffa020 : 0x3d9bff), EAR - 0.012, 0.016, 0.005); root.add(ledFront);

  // drive backplane
  root.add(box(W - 0.004, H - 0.006, 0.004, M.board, 0, H / 2, -0.152));

  // 12 x 3.5" hot-swap drives (4 across, 3 high), bay 0 bottom-left
  const cw = 0.1016, rh = (H - 0.008) / 3, x0 = -2 * cw, y0 = 0.004;
  const drives = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const bay = r * 4 + c, failed = bay === failedBay;
    const p = part('Drive bay ' + bay, [0, 0, 0.12], { kind: 'drive', bay, failed, replaced: false });
    p.position.set(x0 + cw * (c + 0.5), y0 + rh * (r + 0.5), 0);
    p.add(box(cw - 0.002, rh - 0.002, 0.004, M.grille, 0, 0, -0.002));           // carrier front
    p.add(box(cw - 0.03, 0.004, 0.006, M.silver, -0.006, -rh / 2 + 0.005, 0.002)); // latch handle
    p.add(box(0.098, rh - 0.004, 0.145, M.disk, 0, 0, -0.077));                       // disk body
    p.add(box(0.03, 0.012, 0.0005, M.label, 0.01, 0, -0.08).rotateY(0));
    const led = box(0.004, 0.003, 0.002, ledMat(failed ? 0xffa020 : 0x37d66b), cw / 2 - 0.01, rh / 2 - 0.004, 0.001);
    led.name = 'led'; p.add(led); p.userData.part.led = led;
    add(p); drives.push(p);
  }

  // bezel (must come off before drives)
  const bezel = part('Front bezel', [0, 0, 0.22], { kind: 'bezel', fade: true });
  bezel.position.set(0, H / 2, 0.014);
  const bm = M.bezel.clone(); bezel.add(box(0.41, H - 0.006, 0.012, bm, 0, 0, 0)); bezel.userData.part.mat = bm;
  add(bezel);

  // motherboard
  root.add(box(W - 0.006, 0.002, 0.52, M.board, 0, 0.003, -0.45));
  // fan wall: 6 hot-swap fans
  const fans = [];
  for (let i = 0; i < 6; i++) {
    const p = part('Fan ' + (i + 1), [0, 0.12, 0], { kind: 'fan' });
    p.position.set(-0.18 + i * 0.072, 0.004 + 0.034, -0.21);
    p.add(box(0.066, 0.068, 0.038, M.fan, 0, 0, 0));
    const rotor = new THREE.Group();
    for (let b = 0; b < 7; b++) { const bl = box(0.026, 0.008, 0.002, M.blade, 0.013, 0, 0); const arm = new THREE.Group(); arm.add(bl); arm.rotation.z = b / 7 * Math.PI * 2; bl.rotation.x = 0.5; rotor.add(arm); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 16), M.blade); hub.rotation.x = Math.PI / 2; rotor.add(hub);
    rotor.position.z = 0.02; rotor.name = 'rotor'; p.add(rotor); p.userData.part.rotor = rotor;
    p.add(box(0.02, 0.006, 0.01, M.orange, 0, 0.037, 0)); // pull tab
    add(p); fans.push(p);
  }
  // CPUs with heatsinks, DIMMs either side
  const dimms = [];
  [-0.1, 0.1].forEach((cx, ci) => {
    const hs = new THREE.Group(); hs.position.set(cx, 0.004, -0.36);
    hs.add(box(0.09, 0.006, 0.1, M.alu, 0, 0.003, 0));
    for (let f = 0; f < 16; f++) hs.add(box(0.0012, 0.05, 0.1, M.alu, -0.042 + f * 0.0056, 0.031, 0));
    root.add(hs);
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 6; i++) {
      const p = part(`DIMM ${ci ? 'B' : 'A'}${side < 0 ? i + 1 : i + 7}`, [0, 0.05, 0], { kind: 'dimm', pulse: true });
      p.position.set(cx + side * (0.056 + i * 0.0085), 0.004, -0.36);
      p.add(box(0.0014, 0.031, 0.133, M.dimm, 0, 0.0175, 0));
      p.add(box(0.0016, 0.004, 0.128, M.dimmGold, 0, 0.002, 0));
      add(p); dimms.push(p);
    }
  });
  // PCIe riser cage
  root.add(box(0.15, 0.07, 0.16, M.chassis, -0.02, 0.04, -0.62));
  root.add(box(0.12, 0.05, 0.002, M.board, -0.02, 0.04, -0.6));
  // two hot-swap PSUs at the rear
  const psus = [];
  [-0.168, 0.168].forEach((px, i) => {
    const p = part('PSU ' + (i + 1), [0, 0, -0.24], { kind: 'psu' });
    p.position.set(px, 0.024, -D + 0.12);
    p.add(box(0.086, 0.04, 0.25, M.psu, 0, 0, 0));
    p.add(box(0.086, 0.04, 0.003, M.grille, 0, 0, -0.126));
    p.add(box(0.012, 0.03, 0.02, M.orange, 0.03, 0, -0.135));
    p.add(box(0.014, 0.01, 0.006, M.port, -0.025, 0.006, -0.128));
    const led = box(0.004, 0.004, 0.002, ledMat(0x37d66b), -0.03, -0.012, -0.128); p.add(led);
    add(p); psus.push(p);
  });
  // rear I/O: 4 x RJ45, VGA, 2 x USB, iDRAC-style mgmt port
  for (let i = 0; i < 4; i++) { root.add(box(0.014, 0.012, 0.006, M.port, -0.06 + i * 0.018, 0.012, -D - 0.002)); root.add(box(0.003, 0.002, 0.001, ledMat(i < 2 ? 0x37d66b : 0xffa020), -0.064 + i * 0.018, 0.019, -D - 0.005)); }
  root.add(box(0.03, 0.01, 0.004, M.blue, 0.04, 0.012, -D - 0.002));
  root.add(box(0.012, 0.006, 0.004, M.port, 0.07, 0.01, -D - 0.002));
  root.add(box(0.012, 0.006, 0.004, M.port, 0.07, 0.02, -D - 0.002));
  // lid with service label
  const lid = part('Top cover', [0, 0.2, -0.06], { kind: 'lid' });
  lid.position.set(0, H - 0.00075, -D / 2);
  lid.add(box(W + 0.002, 0.0015, D, M.lid, 0, 0, 0));
  lid.add(box(0.11, 0.0004, 0.055, M.label, 0.1, 0.001, 0.2));
  lid.add(box(0.05, 0.004, 0.02, M.blue, -0.12, 0.002, 0.3)); // release latch
  add(lid);

  // state + rules
  const state = { bezel: true, lid: false };
  function click(p) {
    const P = p.userData.part;
    if (P.kind === 'bezel') { P.target = P.target ? 0 : 1; state.bezel = !P.target; onEvent(P.target ? 'bezel_off' : 'bezel_on'); return P.target ? 'Bezel removed' : 'Bezel refitted'; }
    if (P.kind === 'drive') {
      if (state.bezel) return 'Remove the bezel first';
      if (!P.target) { P.target = 1; onEvent('drive_out', P); return `Drive ${P.bay} ejected` + (P.failed && !P.replaced ? ' (faulty drive)' : ''); }
      if (P.failed && !P.replaced) {
        P.replaced = true; P.led.material = ledMat(0x37d66b);
        P.target = 0; onEvent('drive_replaced', P);
        ledFront.material = ledMat(0x3d9bff);
        return `Replacement drive inserted in bay ${P.bay} – rebuilding`;
      }
      P.target = 0; onEvent('drive_in', P); return `Drive ${P.bay} reinserted`;
    }
    if (P.kind === 'lid') { P.target = P.target ? 0 : 1; state.lid = !!P.target; onEvent(state.lid ? 'lid_open' : 'lid_closed'); return state.lid ? 'Cover removed' : 'Cover refitted'; }
    if (!state.lid && (P.kind === 'fan' || P.kind === 'dimm')) return 'Remove the top cover first';
    if (P.kind === 'fan') { P.target = P.target ? 0 : 1; onEvent('fan', P); return P.target ? `${P.name} lifted out` : `${P.name} refitted`; }
    if (P.kind === 'dimm') { P.target = 1; P.pulseBack = true; onEvent('dimm', P); return `${P.name} reseated`; }
    if (P.kind === 'psu') { P.target = P.target ? 0 : 1; onEvent('psu', P); return P.target ? `${P.name} pulled (redundant supply keeps the server up)` : `${P.name} refitted`; }
  }
  function update(dt) {
    for (const p of parts) {
      const P = p.userData.part;
      if (Math.abs(P.k - P.target) > 1e-4) {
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
    state.bezel = true; state.lid = false;
  }
  return { group: root, parts, click, update, reset, state };
}

// Find the part group a picked mesh belongs to.
export function partOf(obj) { while (obj && !obj.userData.part) obj = obj.parent; return obj; }
