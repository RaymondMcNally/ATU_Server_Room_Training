// Easter egg: the cardboard box in a room can be opened, and a rabbit hops out, roams the room for a while
// and vanishes in a puff. Set up per room in room.json:
//   "easterEgg": { "device": "LOOSE_A5_Box", "name": "Ray", "seconds": 30,
//                  "roam": [[minX, minZ, maxX, maxZ], ...] }      floor areas he may hop in (model coordinates)
// He lives in the scene (not the model), so he shows in the training model, the combined view and the scan.
import * as THREE from 'three';

export function initEaster(ctx) {
  const cfg = ctx.room.easterEgg; if (!cfg) return null;
  const box = ctx.devices.find(o => o.name === cfg.device); if (!box) return null;
  const NAME = cfg.name || 'Ray', SECONDS = cfg.seconds || 30;
  const roam = cfg.roam || [];
  const d = box.userData.info, C = new THREE.Vector3(...d.center), S = new THREE.Vector3(...d.size), N = new THREE.Vector3(...d.front_normal).setY(0).normalize();
  const top = C.y + S.y / 2;

  // ---- the box's flaps: two halves hinged on the front and back top edges
  const card = new THREE.MeshStandardMaterial({ color: 0xa8814f, roughness: 0.9, side: THREE.DoubleSide });
  const cardIn = new THREE.MeshStandardMaterial({ color: 0x8a6a3f, roughness: 0.95, side: THREE.DoubleSide });
  const flaps = new THREE.Group(); flaps.position.set(C.x, top + 0.001, C.z); flaps.rotation.y = Math.atan2(N.x, N.z); flaps.visible = false;
  const hw = S.x / 2 + 0.004, hd = S.z / 2 + 0.004;
  const mkFlap = (sign) => {
    const hinge = new THREE.Group(); hinge.position.z = sign * hd;
    const m = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.004, hd), card); m.position.z = -sign * hd / 2; hinge.add(m);
    flaps.add(hinge); return hinge;
  };
  const flapF = mkFlap(1), flapB = mkFlap(-1);
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(hw * 1.9, hd * 1.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a120a }));
  hole.position.y = -0.002; flaps.add(hole);                      // dark inside, seen once the flaps lift
  ctx.scene.add(flaps);

  // ---- Ray: a small low-poly rabbit, facing +z in his own frame
  const fur = new THREE.MeshStandardMaterial({ color: 0x9c7a55, roughness: 0.85 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd9c7ad, roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xe8a2a8, roughness: 0.8 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 });
  const ball = (r, m, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), m); o.scale.set(sx, sy, sz); return o; };
  const rabbit = new THREE.Group(), bodyPivot = new THREE.Group(); rabbit.add(bodyPivot);
  const body = ball(0.08, fur, 1, 0.9, 1.45); body.position.set(0, 0.085, -0.01); bodyPivot.add(body);
  const tum = ball(0.06, belly, 0.95, 0.8, 1.2); tum.position.set(0, 0.07, 0.02); bodyPivot.add(tum);
  for (const sx of [-1, 1]) { const h = ball(0.055, fur, 0.8, 1, 1.15); h.position.set(sx * 0.05, 0.065, -0.06); bodyPivot.add(h);
    const foot = ball(0.03, fur, 0.7, 0.45, 1.9); foot.position.set(sx * 0.055, 0.014, -0.02); bodyPivot.add(foot);
    const paw = ball(0.018, fur, 0.8, 1.3, 1); paw.position.set(sx * 0.03, 0.025, 0.1); bodyPivot.add(paw); }
  const tail = ball(0.03, white); tail.position.set(0, 0.11, -0.13); bodyPivot.add(tail);
  const head = new THREE.Group(); head.position.set(0, 0.15, 0.1); bodyPivot.add(head);
  head.add(ball(0.05, fur, 1, 0.95, 1.05));
  const muzzle = ball(0.026, belly, 1.2, 0.9, 1); muzzle.position.set(0, -0.012, 0.042); head.add(muzzle);
  const nose = ball(0.008, pink); nose.position.set(0, -0.004, 0.066); head.add(nose);
  for (const sx of [-1, 1]) { const e = ball(0.009, black); e.position.set(sx * 0.03, 0.012, 0.035); head.add(e);
    const shine = ball(0.003, white); shine.position.set(sx * 0.031, 0.016, 0.043); head.add(shine); }
  const ears = [-1, 1].map(sx => {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.022, 0.035, -0.01); pivot.rotation.set(-0.25, 0, sx * 0.18);
    const ear = ball(0.02, fur, 0.75, 3.4, 0.4); ear.position.y = 0.065; pivot.add(ear);
    const inner = ball(0.014, pink, 0.6, 3.0, 0.25); inner.position.set(0, 0.065, 0.006); pivot.add(inner);
    head.add(pivot); return pivot;
  });
  // name label: always faces the camera
  const tagC = document.createElement('canvas'); tagC.width = 256; tagC.height = 96;
  const tg = tagC.getContext('2d'); tg.fillStyle = 'rgba(12,14,15,.78)'; tg.beginPath(); tg.roundRect(8, 14, 240, 68, 34); tg.fill();
  tg.fillStyle = '#ffffff'; tg.font = '600 46px "Space Grotesk", system-ui, sans-serif'; tg.textAlign = 'center'; tg.textBaseline = 'middle'; tg.fillText(NAME, 128, 50);
  const tagTex = new THREE.CanvasTexture(tagC); tagTex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthTest: false }));
  tag.scale.set(0.2, 0.075, 1); tag.position.y = 0.36; tag.renderOrder = 20; rabbit.add(tag);
  rabbit.traverse(o => { if (o.isMesh) o.castShadow = false; });
  rabbit.visible = false; ctx.scene.add(rabbit);

  // puff of smoke when he vanishes
  const puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false });
  const puffs = Array.from({ length: 10 }, () => { const p = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), puffMat.clone()); p.visible = false; ctx.scene.add(p); return p; });

  // ---- where he may hop
  const inRoam = (x, z) => roam.some(r => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  function nextTarget(p) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, dist = 0.25 + Math.random() * 0.45;
      const x = p.x + Math.sin(a) * dist, z = p.z + Math.cos(a) * dist;
      if (inRoam(x, z) && inRoam((x + p.x) / 2, (z + p.z) / 2)) return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  // ---- state
  let secs = SECONDS, gone = null;                                  // escape() can give him less time, and wants to know when he is gone
  let state = 'closed', t = 0, hop = null, pause = 0, endsAt = 0, flapK = 0, flapTarget = 0, puffT = -1;
  const pos = new THREE.Vector3(), yaw = { v: 0 };
  const start = () => {
    if (state !== 'closed' && state !== 'open') return;
    flaps.visible = true; flapTarget = 1; state = 'opening'; t = 0;
  };
  const close = () => { if (state === 'open' || state === 'closed') { flapTarget = 0; state = 'closed'; } };
  function beginHop(to, height, dur) { hop = { from: pos.clone(), to, h: height, dur, t: 0 }; const dx = to.x - pos.x, dz = to.z - pos.z; if (dx * dx + dz * dz > 1e-6) yaw.v = Math.atan2(dx, dz); }
  function vanish() {
    state = 'vanish'; puffT = 0;
    puffs.forEach((p, i) => { const a = i / puffs.length * Math.PI * 2; p.userData.v = new THREE.Vector3(Math.cos(a) * 0.35, 0.25 + Math.random() * 0.3, Math.sin(a) * 0.35);
      p.position.copy(pos).add(new THREE.Vector3(0, 0.1, 0)); p.scale.setScalar(0.6); p.material.opacity = 0.85; p.visible = true; });
    ctx.toast(`${NAME} has vanished. Is he back in the box?`);
  }

  function update(dt) {
    // flaps
    if (Math.abs(flapK - flapTarget) > 1e-3) { flapK += Math.sign(flapTarget - flapK) * Math.min(Math.abs(flapTarget - flapK), dt * 2.2);
      const e = flapK < 0.5 ? 2 * flapK * flapK : 1 - Math.pow(-2 * flapK + 2, 2) / 2;
      flapF.rotation.x = e * 1.95; flapB.rotation.x = -e * 1.95; if (flapK <= 0 && flapTarget === 0) flaps.visible = false; }
    t += dt;
    if (state === 'opening' && t > 0.75) {
      // he pops up inside the box, then jumps out over the front edge
      state = 'emerging'; rabbit.visible = true; rabbit.scale.setScalar(1);
      pos.set(C.x, top - 0.16, C.z); yaw.v = Math.atan2(N.x, N.z);
      beginHop(new THREE.Vector3(C.x, top - 0.01, C.z).addScaledVector(N, 0.04), 0.12, 0.35);
      ctx.toast(`${NAME} the rabbit has escaped from the box!`);
    }
    if (hop) {
      hop.t += dt; const k = Math.min(1, hop.t / hop.dur);
      pos.lerpVectors(hop.from, hop.to, k); pos.y = hop.from.y + (hop.to.y - hop.from.y) * k + 4 * hop.h * k * (1 - k);
      bodyPivot.rotation.x = -0.5 * Math.sin(k * Math.PI) * (k < 0.5 ? 1 : -0.6);          // stretch on take-off, tuck on landing
      ears.forEach(e => e.rotation.x = -0.25 - 0.5 * Math.sin(k * Math.PI));
      if (k >= 1) {
        hop = null; bodyPivot.rotation.x = 0; pause = 0.15 + Math.random() * (Math.random() < 0.2 ? 1.6 : 0.5);
        if (state === 'emerging') {                                                    // on the rim: now down to the floor
          state = 'leaping'; const land = C.clone().addScaledVector(N, S.z / 2 + 0.35); land.y = 0; beginHop(land, 0.22, 0.55);
        } else if (state === 'leaping') { state = 'roaming'; endsAt = performance.now() + secs * 1000; }   // real seconds, even if frames drop
      }
    } else if (state === 'roaming') {
      pause -= dt;
      // idle: sniff and twitch
      head.rotation.x = Math.sin(t * 9) * 0.05; ears[0].rotation.z = -0.18 + Math.sin(t * 3.1) * 0.12; ears[1].rotation.z = 0.18 + Math.sin(t * 2.3 + 1) * 0.12;
      if (performance.now() > endsAt) vanish();
      else if (pause <= 0) { const to = nextTarget(pos); if (to) beginHop(to, 0.1 + Math.random() * 0.12, 0.32 + Math.random() * 0.12); else pause = 0.4; }
    }
    if (rabbit.visible) {
      rabbit.position.copy(pos);
      let dy = yaw.v - rabbit.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); rabbit.rotation.y += dy * Math.min(1, dt * 14);
      tag.position.y = 0.36 + Math.sin(t * 2) * 0.01;
    }
    if (state === 'vanish') {
      puffT += dt; rabbit.scale.setScalar(Math.max(0, 1 - puffT * 3));
      puffs.forEach(p => { p.position.addScaledVector(p.userData.v, dt); p.userData.v.multiplyScalar(1 - dt * 2); p.scale.setScalar(0.6 + puffT * 2.2); p.material.opacity = Math.max(0, 0.85 - puffT * 1.1); });
      if (puffT > 0.8) { rabbit.visible = false; puffs.forEach(p => p.visible = false); state = 'open'; ctx.changed?.(); const f = gone; gone = null; secs = SECONDS; f?.(); }
    }
  }
  return {
    isEgg: o => o === box,
    label: () => state === 'open' ? 'Close the box' : state === 'closed' ? 'Open the box' : `${NAME} is out!`,
    busy: () => !['open', 'closed'].includes(state),
    toggle() { if (state === 'open') close(); else start(); ctx.changed?.(); },
    escape(seconds, done) { if (!['open', 'closed'].includes(state)) { done?.(); return; } secs = seconds; gone = done; start(); ctx.changed?.(); },      // for a game: out he comes
    box: () => ({ center: C.clone(), normal: N.clone(), rack: d.rack, name: NAME }),
    update,
    get state() { return state; },
    get at() { return rabbit.visible ? pos.toArray() : null; },
    pose(x, z, a) { hop = null; bodyPivot.rotation.x = 0; pos.set(x, 0, z); rabbit.position.copy(pos); yaw.v = rabbit.rotation.y = a; },          // for taking his picture
  };
}
