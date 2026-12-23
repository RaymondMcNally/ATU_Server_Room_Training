// WebXR (VR) mode for the Quest browser and other headsets.
// Room-scale walking from a 'local-floor' origin, teleport by pointing at the floor, snap-turn on the
// thumbstick, and controller or hand-pinch rays that drive the same interactions as the mouse.
// A canvas-drawn wrist panel replaces the HTML panels, which are not visible inside a headset.
import * as THREE from 'three';

const PW = 640, PH = 860;            // panel canvas pixels
const PM = [0.2, 0.2 * PH / PW];     // panel size in metres

export function initVR(ctx) {
  const { renderer, scene, camera, controls, room } = ctx;
  const btn = document.getElementById('bVR');
  if (!navigator.xr || !btn) return null;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.xr.setFoveation?.(1);
  navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (ok) btn.style.display = ''; }).catch(() => {});

  // ---- player rig: the dolly is moved by teleport / snap turn; the headset moves the camera inside it
  const dolly = new THREE.Group(); dolly.name = 'vr-dolly'; scene.add(dolly);
  let session = null, saved = null;
  btn.onclick = async () => {
    if (session) { session.end(); return; }
    try {
      session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      await renderer.xr.setSession(session);
      session.addEventListener('end', onEnd);
      onStart();
    } catch (e) { session = null; ctx.toast('Could not start VR: ' + (e.message || e)); }
  };
  function goSpot(k) {
    const s = (room.vrSpots || {})[k]; if (!s) return;
    dolly.position.set(s[0], 0, s[2]); dolly.rotation.set(0, s[3] || 0, 0);
  }
  function onStart() {
    saved = { p: camera.position.clone(), q: camera.quaternion.clone() };
    controls.enabled = false;
    dolly.position.set(...room.vrStart.pos); dolly.rotation.set(0, room.vrStart.rotY || 0, 0);
    dolly.add(camera); camera.position.set(0, 0, 0); camera.quaternion.identity();
    panel.visible = true; page = 'main'; draw();
    ctx.onEnter?.();
  }
  function onEnd() {
    session = null; scene.add(camera); camera.position.copy(saved.p); camera.quaternion.copy(saved.q);
    controls.enabled = true; panel.visible = false; ctx.onExit?.();
  }

  // ---- wrist panel (canvas texture)
  const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PM[0], PM[1]), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
  panel.renderOrder = 10; panel.visible = false; scene.add(panel);
  let page = 'main', note = '', noteT = 0, buttons = [], showHint = false;
  const wrap = (text, x, y, w, lh, maxLines = 99) => {
    const words = String(text).split(/\s+/); let line = '', n = 0;
    for (const wd of words) {
      const t = line ? line + ' ' + wd : wd;
      if (g.measureText(t).width > w && line) { g.fillText(line, x, y); y += lh; line = wd; if (++n >= maxLines) return y; }
      else line = t;
    }
    if (line) { g.fillText(line, x, y); y += lh; }
    return y;
  };
  const button = (label, x, y, w, h, fn, on) => {
    g.fillStyle = on ? '#3d8bff' : '#1f2630'; g.strokeStyle = '#3a4552'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); g.stroke();
    g.fillStyle = '#e8ecf1'; g.font = '600 24px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, y + h / 2 + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    buttons.push({ x, y, w, h, fn, label });
  };
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function draw() {
    buttons = [];
    g.clearRect(0, 0, PW, PH);
    g.fillStyle = '#121820ee'; g.beginPath(); g.roundRect(0, 0, PW, PH, 26); g.fill();
    g.fillStyle = '#8b96a5'; g.font = '22px system-ui,sans-serif'; g.fillText('ATU Server Rooms · VR', 24, 40);
    g.fillStyle = '#e8ecf1'; g.font = '600 26px system-ui,sans-serif'; wrap(room.name, 24, 74, PW - 48, 30, 1);
    let y = 112;
    const si = ctx.scen?.vrInfo?.(), run = si?.run;
    if (page === 'list') {
      g.fillStyle = '#ffb020'; g.font = '600 26px system-ui,sans-serif'; g.fillText('Start a scenario', 24, y + 10); y += 30;
      for (const s of si.list) { button(`${s.title}`, 24, y, PW - 48, 64, () => { ctx.scen.start(s.id); page = 'scenario'; showHint = false; }); y += 74; }
      button('Back', 24, PH - 84, 180, 60, () => { page = 'main'; });
    } else if (page === 'scenario' && run) {
      g.fillStyle = '#ffb020'; g.font = '600 28px system-ui,sans-serif'; y = wrap(run.title, 24, y + 10, PW - 48, 32, 2);
      g.fillStyle = '#8b96a5'; g.font = '22px system-ui,sans-serif';
      g.fillText(`${fmt(run.ms)} · stage ${Math.min(run.stage + 1, run.stages)}/${run.stages} · hints ${run.hints} · mistakes ${run.mistakes.length}`, 24, y + 6); y += 26;
      g.fillStyle = '#0c1117'; g.beginPath(); g.roundRect(20, y, PW - 40, 420, 14); g.fill();
      g.fillStyle = '#d7dde4'; g.font = '20px ui-monospace,Menlo,monospace';
      let ty = y + 32;
      const body = run.status === 'active' ? (showHint && run.lastHint ? `HINT ${run.hints}: ${run.lastHint}` : run.ticket)
        : `${run.status === 'passed' ? (run.mistakes.length ? 'COMPLETED WITH MISTAKES' : 'COMPLETED') : 'FAILED'}\n${run.reason || ''}\n\n${run.debrief.join('\n')}`;
      for (const para of body.split('\n')) { ty = para.trim() ? wrap(para, 34, ty, PW - 70, 24, 17) : ty + 12; if (ty > y + 405) break; }
      y += 436;
      if (run.status === 'active') {
        button('Ticket', 24, y, 186, 60, () => { showHint = false; }, !showHint);
        button('Hint', 227, y, 186, 60, () => { ctx.scen.nextHint(); showHint = true; }, showHint);
        button('Abandon', 430, y, 186, 60, () => { ctx.scen.abandon(); page = 'main'; });
      } else {
        button('Try again', 24, y, 290, 60, () => { ctx.scen.start(si.lastId); showHint = false; });
        button('Close', 326, y, 290, 60, () => { ctx.scen.close(); page = 'main'; });
      }
      button('Back', 24, PH - 84, 180, 60, () => { page = 'main'; });
    } else {
      page = 'main';
      const o = ctx.getSel(), d = o?.userData.info;
      if (d) {
        g.fillStyle = '#8b96a5'; g.font = '22px system-ui,sans-serif'; g.fillText(`Rack ${d.rack} · U${d.u_bottom ?? '–'}${d.height_u > 1 ? '–' + d.u_top : ''}`, 24, y + 8);
        g.fillStyle = '#e8ecf1'; g.font = '600 30px system-ui,sans-serif'; y = wrap(d.hostname || d.type, 24, y + 46, PW - 48, 34, 1);
        g.fillStyle = '#b8c2cf'; g.font = '24px system-ui,sans-serif'; y = wrap(d.type, 24, y + 2, PW - 48, 28, 2);
        y += 10;
        if (o.userData.model) {
          const onBench = ctx.getBench() === o;
          button(onBench ? 'Return to rack' : 'Work on bench', 24, y, 290, 64, () => ctx.click('bBench'), onBench);
          if (onBench) button(o.userData.model.spinT ? 'Turn to front' : 'Turn around', 326, y, 290, 64, () => ctx.click('bTurn'));
          y += 76;
        }
        button('Deselect', 24, y, 290, 60, () => ctx.select(null)); y += 74;
      } else {
        g.fillStyle = '#b8c2cf'; g.font = '24px system-ui,sans-serif';
        y = wrap('Point and pull the trigger (or pinch) to select a device or operate a part. Point at the floor to teleport. Push the thumbstick left or right to turn.', 24, y + 10, PW - 48, 30) + 10;
      }
      if (run) button(`Scenario: ${run.title}`, 24, y, PW - 48, 64, () => { page = 'scenario'; }, run.status === 'active');
      else button('Scenarios', 24, y, PW - 48, 64, () => { page = 'list'; });
      y += 78;
      const spots = Object.keys(room.vrSpots || {});
      spots.forEach((k, i) => button(room.viewNames?.[k] || k, 24 + i * 152, y, 140, 56, () => goSpot(k)));
      y += 70;
      button('Exit VR', 24, PH - 84, 180, 60, () => session?.end());
    }
    if (note && performance.now() - noteT < 5000) {
      g.fillStyle = '#101820'; g.strokeStyle = '#3d8bff'; g.lineWidth = 2; g.beginPath(); g.roundRect(220, PH - 92, PW - 240, 76, 12); g.fill(); g.stroke();
      g.fillStyle = '#e8ecf1'; g.font = '19px system-ui,sans-serif'; wrap(note, 234, PH - 64, PW - 268, 22, 3);
    }
    tex.needsUpdate = true;
  }

  // ---- controllers / hands
  const tmpM = new THREE.Matrix4(), ray = new THREE.Raycaster();
  ray.far = 12;
  const ctrls = [0, 1].map(i => {
    const c = renderer.xr.getController(i), gr = renderer.xr.getControllerGrip(i);
    dolly.add(c); dolly.add(gr);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x7fb2ff, transparent: true, opacity: 0.8 }));
    c.add(line);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.11), new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6 }));
    body.position.z = 0.03; gr.add(body);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
    dot.renderOrder = 11; dot.visible = false; scene.add(dot);
    const C = { c, gr, line, dot, src: null, turnLatch: false };
    c.addEventListener('connected', e => { C.src = e.data; body.visible = !e.data.hand; });
    c.addEventListener('disconnected', () => { C.src = null; });
    c.addEventListener('select', () => onSelect(C));
    return C;
  });
  const leftGrip = () => ctrls.find(C => C.src?.handedness === 'left')?.gr;
  function setRay(C) {
    tmpM.identity().extractRotation(C.c.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(C.c.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
  }
  function panelHit() {
    if (!panel.visible) return null;
    const h = ray.intersectObject(panel, false)[0]; if (!h) return null;
    const px = h.uv.x * PW, py = (1 - h.uv.y) * PH;
    return { h, b: buttons.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) };
  }
  // what the ray is pointing at, in priority order: panel, part, device, floor
  function target(C) {
    setRay(C);
    const ph = panelHit(); if (ph) return { kind: 'panel', point: ph.h.point, b: ph.b };
    const p = ctx.pickPartRay(ray); if (p) return { kind: 'part', point: ctx.lastHit().point, p, hit: ctx.lastHit() };
    const dh = ctx.pickDeviceRay(ray); if (dh) return { kind: 'device', point: dh.point, o: dh.object };
    const fh = ray.intersectObjects(ctx.floorTargets(), true).find(h => visible(h.object) && [].concat(h.object.material).some(m => m && m.visible !== false));
    if (fh && /^floor/i.test(fh.object.name || '')) return { kind: 'floor', point: fh.point };
    if (fh) return { kind: 'blocked', point: fh.point };
    // beyond the scanned floor: allow the open floor of the room, inside its bounds
    const B = room.vrBounds, d = ray.ray.direction, o = ray.ray.origin;
    if (B && d.y < -0.05) {
      const t = -o.y / d.y, x = o.x + d.x * t, z = o.z + d.z * t;
      if (t < ray.far && x > B[0] && x < B[2] && z > B[1] && z < B[3]) return { kind: 'floor', point: new THREE.Vector3(x, 0, z) };
    }
    return null;
  }
  function visible(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
  function onSelect(C) {
    const t = target(C); if (!t) return;
    if (t.kind === 'panel') { t.b?.fn(); draw(); return; }
    if (t.kind === 'part') { const m = ctx.clickPart(t.p, t.hit); if (m) notify(m); return; }
    if (t.kind === 'device') { ctx.select(t.o); page = 'main'; draw(); return; }
    if (t.kind === 'floor') {
      const head = new THREE.Vector3(); camera.getWorldPosition(head);
      dolly.position.x += t.point.x - head.x; dolly.position.z += t.point.z - head.z;
    }
  }
  function snapTurn(C, dir) {
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    const a = -dir * Math.PI / 6;
    dolly.position.sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(head); dolly.position.y = 0;
    dolly.rotation.y += a;
  }
  function notify(m) { note = m; noteT = performance.now(); draw(); }

  // ---- per frame
  let redraw = 0;
  const off = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.07, -0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.0, 0, 0)), new THREE.Vector3(1, 1, 1));
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  function update(dt) {
    if (!renderer.xr.isPresenting) return;
    for (const C of ctrls) {
      const t = C.src ? target(C) : null;
      const len = t ? ray.ray.origin.distanceTo(t.point) : 3;
      C.line.scale.z = len; C.line.material.color.setHex(t?.kind === 'floor' ? 0x5fd38a : t?.kind === 'blocked' || !t ? 0x7fb2ff : 0xffb020);
      C.dot.visible = !!t; if (t) C.dot.position.copy(t.point);
      const gp = C.src?.gamepad;
      if (gp && gp.axes.length >= 4 && C.src.handedness === 'right') {
        const x = gp.axes[2];
        if (Math.abs(x) > 0.7 && !C.turnLatch) { C.turnLatch = true; snapTurn(C, Math.sign(x)); }
        if (Math.abs(x) < 0.3) C.turnLatch = false;
      }
    }
    // panel: on the left wrist when available, otherwise floating at the lower left of view
    const lg = leftGrip();
    if (lg && lg.visible) { tmpM.multiplyMatrices(lg.matrixWorld, off); tmpM.decompose(panel.position, panel.quaternion, tmpS); }
    else {
      camera.getWorldPosition(tmpV); camera.getWorldQuaternion(tmpQ);
      const want = new THREE.Vector3(-0.18, -0.12, -0.45).applyQuaternion(tmpQ).add(tmpV);
      panel.position.lerp(want, Math.min(1, dt * 3)); panel.quaternion.slerp(tmpQ, Math.min(1, dt * 3));
    }
    redraw += dt; if (redraw > 0.5) { redraw = 0; draw(); }
  }
  return { update, notify, presenting: () => renderer.xr.isPresenting, refresh: draw,
    // for testing outside a headset
    _test: { target: (i) => { const t = target(ctrls[i]); if (!t) return { none: true, ray: [ray.ray.origin.toArray(), ray.ray.direction.toArray()] }; return { kind: t.kind, p: t.point.toArray().map(v => +v.toFixed(2)), o: t.o?.name, ray: [ray.ray.origin.toArray(), ray.ray.direction.toArray()], hits: ray.intersectObjects(ctx.floorTargets(), true).slice(0, 4).map(h => h.object.name + '@' + h.distance.toFixed(2)) }; }, canvas: cv, dolly, camera, scene, panel, page: () => page, labels: () => buttons.map(b => b.label), setPage: (p) => { page = p; draw(); }, press: (label) => { const b = buttons.find(x => x.label === label); b?.fn(); draw(); return !!b; } } };
}
