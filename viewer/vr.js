// WebXR VR and AR (passthrough) modes for the Quest browser and other headsets.
// AR: the room is placed in the real world full size on the floor, as a tabletop miniature, or lined up
// with the real racks from two floor points. Placement moves and scales the dolly (the XR origin) so
// the room's own coordinates never change and every interaction keeps working.
// Room-scale walking from a 'local-floor' origin, teleport by pointing at the floor, snap-turn on the
// thumbstick, and controller or hand-pinch rays that drive the same interactions as the mouse.
// A canvas-drawn wrist panel replaces the HTML panels, which are not visible inside a headset.
import * as THREE from 'three';

const PW = 640, PH = 860;            // panel canvas pixels
const PM = [0.2, 0.2 * PH / PW];     // panel size in metres

export function initVR(ctx) {
  const { renderer, scene, camera, controls, room } = ctx;
  const btn = document.getElementById('bVR'), btnAR = document.getElementById('bAR');
  if (!navigator.xr || !btn) return null;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.xr.setFoveation?.(1);
  navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (ok) btn.style.display = ''; }).catch(() => {});
  if (btnAR) navigator.xr.isSessionSupported('immersive-ar').then(ok => { if (ok) btnAR.style.display = ''; }).catch(() => {});
  const AR = room.ar || {};
  const TABLE_SCALE = AR.tableScale || 15;              // tabletop miniature: 1:15
  const CENTRE = new THREE.Vector3(...(AR.centre || [0, 0, 0]));

  // ---- player rig: the dolly is moved by teleport / snap turn; the headset moves the camera inside it
  const dolly = new THREE.Group(); dolly.name = 'vr-dolly'; scene.add(dolly);
  let session = null, saved = null, isAR = false;
  // placing: null, 'floor', 'table', 'align1', 'align2'
  let placing = null, alignP1 = null, placedAs = null;
  async function start(ar) {
    if (session) { session.end(); return; }
    try {
      const optionalFeatures = ['local-floor', 'bounded-floor', 'hand-tracking'];
      if (ar) optionalFeatures.push('hit-test', 'anchors', 'plane-detection');
      session = await navigator.xr.requestSession(ar ? 'immersive-ar' : 'immersive-vr', { optionalFeatures });
      isAR = ar;
      await renderer.xr.setSession(session);
      session.addEventListener('end', onEnd);
      onStart();
    } catch (e) { session = null; ctx.toast(`Could not start ${ar ? 'AR' : 'VR'}: ` + (e.message || e)); }
  }
  btn.onclick = () => start(false);
  if (btnAR) btnAR.onclick = () => start(true);
  function goSpot(k) {
    const s = (room.vrSpots || {})[k]; if (!s) return;
    dolly.position.set(s[0], 0, s[2]); dolly.rotation.set(0, s[3] || 0, 0);
  }
  function onStart() {
    saved = { p: camera.position.clone(), q: camera.quaternion.clone() };
    controls.enabled = false;
    dolly.add(camera); camera.position.set(0, 0, 0); camera.quaternion.identity();
    dolly.scale.setScalar(1);
    if (isAR) {
      // start with a tabletop miniature in front of the user, then ask them to place it
      place('table', new THREE.Vector3(0, 0.85, -0.8), new THREE.Vector3(0, 1.6, 0));
      placing = 'table'; reticle.visible = true;
      notify('Point at a table or the floor and pull the trigger (or pinch) to place the room.');
    } else {
      dolly.position.set(...room.vrStart.pos); dolly.rotation.set(0, room.vrStart.rotY || 0, 0);
    }
    panel.visible = true; page = 'main'; draw();
    ctx.onEnter?.(isAR);
    for (const C of ctrls) if (C.src) requestHits(C);
  }
  function onEnd() {
    for (const C of ctrls) { C.hits?.cancel?.(); C.hits = null; }
    session = null; scene.add(camera); camera.position.copy(saved.p); camera.quaternion.copy(saved.q);
    dolly.scale.setScalar(1); dolly.position.set(0, 0, 0); dolly.rotation.set(0, 0, 0);
    placing = null; reticle.visible = false; markers.forEach(m => m.visible = false);
    controls.enabled = true; panel.visible = false; ctx.onExit?.(isAR); isAR = false;
  }

  // ---- AR placement. Points are in the real-world (reference) space, which is the dolly's local space.
  // Dolly matrix D maps real -> room coordinates: D = T · Ry(phi) · S(s). Placing room point A at real
  // point p means T = A - Ry(phi)·s·p.
  const yawOf = v => Math.atan2(v.x, v.z);
  function setDolly(A, p, phi, s) {
    dolly.rotation.set(0, phi, 0); dolly.scale.setScalar(s);
    const rp = p.clone().multiplyScalar(s).applyAxisAngle(new THREE.Vector3(0, 1, 0), phi);
    dolly.position.copy(A).sub(rp);
  }
  // full size or tabletop: room centre at p, with Row A's fronts facing the user
  function place(kind, p, head) {
    const toUser = head.clone().sub(p); toUser.y = 0;
    const phi = -yawOf(toUser.lengthSq() > 1e-6 ? toUser : new THREE.Vector3(0, 0, 1));
    setDolly(CENTRE, p, phi, kind === 'table' ? TABLE_SCALE : 1);
    placedAs = kind;
  }
  // line the room up with the real racks: two floor points along the front of a rack row
  function align(p1, p2) {
    const a = new THREE.Vector3(...AR.alignA.pos), b = new THREE.Vector3(...AR.alignB.pos);
    const vReal = p2.clone().sub(p1), vModel = b.clone().sub(a); vReal.y = 0; vModel.y = 0;
    setDolly(a, new THREE.Vector3(p1.x, 0, p1.z), yawOf(vModel) - yawOf(vReal), 1);
    placedAs = 'aligned';
    const diff = (vReal.length() - vModel.length()) * 100;
    notify(`Lined up with the real racks. Measured ${vReal.length().toFixed(2)} m between the corners; the model has ${vModel.length().toFixed(2)} m` +
      (Math.abs(diff) > 5 ? ` (${diff > 0 ? '+' : ''}${diff.toFixed(0)} cm: check the corners and align again).` : '.'));
  }
  function localHead() { const h = camera.position.clone(); h.y = 0; return h; }   // camera is in the dolly: local = real space
  function onPlace(p) {
    if (placing === 'floor' || placing === 'table') { place(placing, p, camera.position); placing = null; }
    else if (placing === 'align1') { alignP1 = p.clone(); markers[0].position.copy(p); markers[0].visible = true; placing = 'align2';
      notify(`Now the second point: ${AR.alignB.label}.`); return; }
    else if (placing === 'align2') { markers[1].position.copy(p); markers[1].visible = true; align(alignP1, p); placing = null; }
    reticle.visible = !!placing; draw();
  }
  function startPlacing(kind) {
    placing = kind; reticle.visible = true; markers.forEach(m => m.visible = false);
    if (kind === 'align1') notify(`Stand facing the real racks. Point at the floor at the ${AR.alignA.label} and pull the trigger.`);
    else notify(kind === 'table' ? 'Point at a table and pull the trigger to set the miniature down.' : 'Point at the floor where the middle of the room should be and pull the trigger.');
    draw();
  }
  void localHead;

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
    if (g.measureText(label).width > w - 16) g.font = '600 19px system-ui,sans-serif';
    g.fillText(label, x + w / 2, y + h / 2 + 1, w - 12); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    buttons.push({ x, y, w, h, fn, label });
  };
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  // ---- games: the same card and status bar as on the page (gameui.js), drawn on the panel
  const TONE = { bad: '#ff8a7c', good: '#6fdc9a' };
  function row(list, y, h = 60) { const w = (PW - 48 - 12 * (list.length - 1)) / list.length; list.forEach((q, i) => button(q.label, 24 + i * (w + 12), y, w, h, q.fn, q.primary || q.on)); }
  function drawCard(ui, V) {
    const K = V.card; let y = 118; const foot = K.buttons?.length ? PH - 90 : PH - 20, act = (q) => () => ui.press(q);
    g.fillStyle = TONE[K.tone] || '#ffb020'; g.font = '600 32px system-ui,sans-serif'; y = wrap(K.title, 24, y + 10, PW - 48, 36, 2) + 4;
    g.fillStyle = '#d7dde4'; const need = (K.keypad ? 420 : 0) + (K.big ? 140 : 0) + (K.choices ? K.choices.length * 70 : 0) + (K.list ? K.list.length * 66 : 0);
    const small = (K.text || []).join(' ').length > 330 || need > 480; g.font = `${small ? 21 : 24}px system-ui,sans-serif`;
    for (const t of K.text || []) y = wrap(t, 24, y + 6, PW - 48, small ? 26 : 30, 12) + 6;
    if (K.field?.value) { g.fillStyle = '#ffffff'; g.font = 'italic 22px system-ui,sans-serif'; y = wrap(`“${K.field.value}”`, 24, y + 8, PW - 48, 28, 7) + 8; }
    if (K.big) { g.fillStyle = '#0c1117'; g.beginPath(); g.roundRect(24, y, PW - 48, 124, 16); g.fill(); g.fillStyle = '#ffffff'; const long = K.big.length > 6; g.font = `700 ${long ? 58 : 84}px ui-monospace,Menlo,monospace`; g.textAlign = 'center'; g.fillText(long ? K.big : K.big.split('').join(' '), PW / 2, y + (long ? 82 : 92), PW - 70); g.textAlign = 'left'; y += 140; }
    if (K.keypad) {
      const n = K.keypad.len, kh = 62, top = foot - 4 * (kh + 9), bx = (PW - n * 74 + 12) / 2; let ky = Math.min(top - 78, Math.max(y + 18, top - 130));
      g.fillStyle = V.err ? '#ffb4a8' : '#8b96a5'; g.font = '21px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(V.err || K.keypad.label, PW / 2, ky); g.textAlign = 'left'; ky += 12;
      for (let i = 0; i < n; i++) { g.fillStyle = '#0c1117'; g.strokeStyle = i === V.typed.length ? '#66ABA4' : '#3a4552'; g.lineWidth = 3; g.beginPath(); g.roundRect(bx + i * 74, ky, 62, 58, 10); g.fill(); g.stroke(); if (V.typed[i]) { g.fillStyle = '#fff'; g.font = '700 38px ui-monospace,Menlo,monospace'; g.textAlign = 'center'; g.fillText(V.typed[i], bx + i * 74 + 31, ky + 43); g.textAlign = 'left'; } }
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].forEach((ch, i) => button(ch, 92 + (i % 3) * 156, top + Math.floor(i / 3) * (kh + 9), 144, kh, () => ui.key(ch === '⌫' ? 'back' : ch)));
    }
    if (K.choices) { const h = Math.min(66, Math.max(44, (foot - y - 14) / K.choices.length - 8)); for (const q of K.choices) { button(q.label, 24, y, PW - 48, h, q.off ? () => {} : act(q), q.on); if (q.off) { g.fillStyle = '#121820b0'; g.fillRect(22, y - 2, PW - 44, h + 4); } y += h + 8; } }
    if (K.list) for (const q of K.list) { if (y > foot - 40) break; g.fillStyle = q.tone === 'no' ? '#ff8a7c' : q.tone === 'ok' ? '#6fdc9a' : '#ffb020'; g.font = '600 24px system-ui,sans-serif'; g.fillText(q.mark, 28, y + 22); g.fillStyle = '#e8ecf1'; g.font = '600 21px system-ui,sans-serif'; y = wrap(q.head, 78, y + 20, PW - 104, 25, 4); g.fillStyle = '#9aa4b0'; g.font = '18px system-ui,sans-serif'; y = wrap(q.sub || '', 78, y - 3, PW - 104, 21, 2) + 6; }
    if (K.lines) {                                       // two columns if they don't fit in one
      const two = K.lines.length * 27 > foot - y - 10, per = two ? Math.ceil(K.lines.length / 2) : K.lines.length, lh = Math.min(27, (foot - y - 14) / per), cw = two ? (PW - 60) / 2 : PW - 48;
      K.lines.forEach((q, i) => { const x = 24 + Math.floor(i / per) * (cw + 12), ly = y + 22 + (i % per) * lh; g.font = `${two ? 17 : 20}px system-ui,sans-serif`; g.fillStyle = '#8b96a5'; g.fillText(q.a, x, ly); const w = Math.max(two ? 62 : 86, g.measureText(q.a).width + 12); g.fillStyle = '#e8ecf1'; g.fillText(q.b, x + w, ly, cw - w); });
    }
    if (K.note && !K.keypad && y < foot - 80) { g.fillStyle = '#8b96a5'; g.font = '18px system-ui,sans-serif'; wrap(K.note, 24, Math.max(y + 24, foot - 74), PW - 48, 22, 4); }
    if (K.buttons?.length) row(K.buttons.map(q => ({ ...q, fn: act(q) })), PH - 78);
  }
  function draw() {
    buttons = [];
    g.clearRect(0, 0, PW, PH);
    g.fillStyle = '#121820ee'; g.beginPath(); g.roundRect(0, 0, PW, PH, 26); g.fill();
    g.fillStyle = '#8b96a5'; g.font = '22px system-ui,sans-serif'; g.fillText(`ATU Server Rooms · ${isAR ? 'AR' : 'VR'}`, 24, 40);
    g.fillStyle = '#e8ecf1'; g.font = '600 26px system-ui,sans-serif'; wrap(room.name, 24, 74, PW - 48, 30, 1);
    let y = 112;
    const si = ctx.scen?.vrInfo?.(), run = si?.run, game = ctx.game?.(), GV = game?.ui.view();
    if (GV?.card) {
      drawCard(game.ui, GV);
    } else if (page === 'list') {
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
      if (GV?.bar) {
        g.fillStyle = '#0c1117'; g.beginPath(); g.roundRect(20, y - 14, PW - 40, 78, 14); g.fill(); g.strokeStyle = GV.bar.tone === 'warn' ? '#ff7a6b' : '#2E5E5B'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#ffb020'; g.font = '600 22px system-ui,sans-serif'; g.fillText(GV.bar.title, 34, y + 14); g.fillStyle = '#d7dde4'; g.font = '20px system-ui,sans-serif'; g.fillText(GV.bar.parts.filter(Boolean).join('  ·  '), 34, y + 46, PW - 68); y += 78;
        if (GV.bar.buttons?.length) { row(GV.bar.buttons, y, 56); y += 80; }
        for (const q of (GV.side || []).slice(0, d ? 2 : 6)) {
          g.fillStyle = q.tone === 'bad' ? '#3a1d1b' : '#141c24'; g.beginPath(); g.roundRect(24, y - 12, PW - 48, 54, 10); g.fill(); g.fillStyle = q.tone === 'bad' ? '#ff7a6b' : q.tone === 'warn' ? '#ffb020' : '#66ABA4'; g.fillRect(24, y - 6, 6, 42);
          g.fillStyle = '#e8ecf1'; g.font = '600 21px system-ui,sans-serif'; g.fillText(q.head, 42, y + 12, 290); g.fillStyle = '#b8c2cf'; g.font = '18px system-ui,sans-serif'; g.fillText(q.sub, 42, y + 34, PW - 100);
          buttons.push({ x: 24, y: y - 12, w: PW - 48, h: 54, fn: q.fn, label: q.head }); y += 60;
        }
        if (GV.side?.length) y += 6;
      }
      if (d) {
        g.fillStyle = '#8b96a5'; g.font = '22px system-ui,sans-serif'; g.fillText(`Rack ${d.rack} · U${d.u_bottom ?? '–'}${d.height_u > 1 ? '–' + d.u_top : ''}`, 24, y + 8);
        g.fillStyle = '#e8ecf1'; g.font = '600 30px system-ui,sans-serif'; const q = game?.secret ? game.describe(o) : null; y = wrap(q ? q.title : d.hostname || d.type, 24, y + 46, PW - 48, 34, 1);
        g.fillStyle = '#b8c2cf'; g.font = '24px system-ui,sans-serif'; y = wrap(q ? q.name : d.type, 24, y + 2, PW - 48, 28, 2);
        const reading = ctx.live?.()?.line(o); if (reading) { g.fillStyle = '#e8ecf1'; y = wrap(reading, 24, y + 4, PW - 48, 28, 1); }
        y += 10;
        if (o.userData.model) {
          const onBench = ctx.getBench() === o;
          button(onBench ? 'Return to rack' : 'Work on bench', 24, y, 290, 64, () => ctx.click('bBench'), onBench);
          if (onBench) button(o.userData.model.spinT ? 'Turn to front' : 'Turn around', 326, y, 290, 64, () => ctx.click('bTurn')); else button('Deselect', 326, y, 290, 64, () => ctx.select(null));
          y += 76;
        }
        if (ctx.egg?.isEgg(o)) { button(ctx.egg.label(), 24, y, 290, 64, () => { if (!ctx.egg.busy()) ctx.egg.toggle(); }); y += 76; }
        if (!o.userData.model || ctx.getBench() === o) { button('Deselect', 24, y, 290, 60, () => ctx.select(null)); y += 74; }
      } else {
        g.fillStyle = '#b8c2cf'; g.font = '24px system-ui,sans-serif';
        y = wrap(isAR ? 'Point and pull the trigger (or pinch) to select a device or operate a part. Walk around the room; use the buttons below to move it.'
          : 'Point and pull the trigger (or pinch) to select a device or operate a part. Point at the floor to teleport. Push the thumbstick left or right to turn.', 24, y + 10, PW - 48, 30) + 10;
      }
      const li = ctx.leads?.vrInfo();
      if (li && !(isAR && d)) {
        g.fillStyle = '#0c1117'; g.beginPath(); g.roundRect(20, y, PW - 40, 150, 14); g.fill(); g.fillStyle = '#a3e635'; g.font = '600 22px system-ui,sans-serif'; g.fillText(li.title, 34, y + 30);
        g.fillStyle = '#d7dde4'; g.font = '19px system-ui,sans-serif'; wrap(li.text, 34, y + 58, PW - 70, 23, 4); y += 160;
      }
      if (li) { button(li.held ? 'Put lead away' : 'Clear trace', 24, y, 290, 56, () => { if (li.held) ctx.leads.drop(); else ctx.leads.untrace(); }); if (!li.held) button(`Leads: ${ctx.leads.mode()}`, 326, y, 290, 56, () => ctx.click('bLeads')); y += 68; }
      if (!game) {
        if (run) button(`Scenario: ${run.title}`, 24, y, PW - 48, 64, () => { page = 'scenario'; }, run.status === 'active');
        else {
          const lv = ctx.live?.(); button('Scenarios', 24, y, lv ? 290 : PW - 48, 64, () => { page = 'list'; });
          if (lv) button('Live data', 326, y, 290, 64, () => lv.turn(!lv.on()), lv.on());
        }
        y += 78;
      }
      if (isAR) {
        g.fillStyle = '#8b96a5'; g.font = '20px system-ui,sans-serif';
        g.fillText(placing ? 'Placing: point and pull the trigger' : `Room: ${({ floor: 'full size', table: 'tabletop 1:' + TABLE_SCALE, aligned: 'lined up with the real racks' })[placedAs] || ''}`, 24, y + 4); y += 16;
        button('Full size', 24, y, 186, 56, () => startPlacing('floor'), placing === 'floor');
        button('Tabletop', 227, y, 186, 56, () => startPlacing('table'), placing === 'table');
        if (AR.alignA && AR.alignB) button('Align racks', 430, y, 186, 56, () => startPlacing('align1'), placing === 'align1' || placing === 'align2');
      } else {
        const spots = Object.keys(room.vrSpots || {});
        if (y + 56 < PH - 90) spots.forEach((k, i) => button(room.viewNames?.[k] || k, 24 + i * 152, y, 140, 56, () => goSpot(k)));          // left out when a game and a lead fill the panel
      }
      y += 70;
      button(isAR ? 'Exit AR' : 'Exit VR', 24, PH - 84, 180, 60, () => session?.end());
    }
    if (note && performance.now() - noteT < 5000 && !GV?.card?.keypad) {
      const c = !!GV?.card, x = c ? 24 : 220, w = PW - (c ? 48 : 240); g.font = '19px system-ui,sans-serif'; let n = 1, line = '';              // on a game card: above its buttons
      for (const wd of note.split(/\s+/)) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > w - 28 && line) { n++; line = wd; } else line = t; }
      const nh = Math.max(76, 24 + Math.min(n, 5) * 22), ny = PH - (c ? 96 : 16) - nh;
      g.fillStyle = '#101820'; g.strokeStyle = '#3d8bff'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, ny, w, nh, 12); g.fill(); g.stroke();
      g.fillStyle = '#e8ecf1'; wrap(note, x + 14, ny + 28, w - 28, 22, 5);
    }
    tex.needsUpdate = true;
  }

  // ---- controllers / hands
  const tmpM = new THREE.Matrix4(), ray = new THREE.Raycaster();
  ray.far = 12; ray.layers.enable(1);
  const ctrls = [0, 1].map(i => {
    const c = renderer.xr.getController(i), gr = renderer.xr.getControllerGrip(i);
    dolly.add(c); dolly.add(gr);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x7fb2ff, transparent: true, opacity: 0.8 }));
    c.add(line);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.11), new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6 }));
    body.position.z = 0.03; gr.add(body);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
    dot.renderOrder = 11; dot.visible = false; scene.add(dot);
    const C = { c, gr, line, dot, body, src: null, turnLatch: false };
    c.addEventListener('connected', e => { C.src = e.data; body.visible = !e.data.hand; requestHits(C); });
    c.addEventListener('disconnected', () => { C.src = null; C.hits?.cancel?.(); C.hits = null; });
    c.addEventListener('select', () => onSelect(C));
    return C;
  });
  // AR reticle and alignment markers live in real-world space (children of the dolly)
  const ringGeo = new THREE.RingGeometry(0.05, 0.065, 40).rotateX(-Math.PI / 2);
  const reticle = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x3d8bff, depthTest: false }));
  reticle.renderOrder = 12; reticle.visible = false; dolly.add(reticle);
  const markers = [0xffb020, 0x5fd38a].map(c => { const m = new THREE.Group();
    m.add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 8).translate(0, 0.15, 0), new THREE.MeshBasicMaterial({ color: c })));
    m.add(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: c, depthTest: false })));
    m.visible = false; dolly.add(m); return m; });
  function requestHits(C) {
    if (!isAR || !session || C.hits || !C.src || !session.requestHitTestSource) return;
    session.requestHitTestSource({ space: C.src.targetRaySpace }).then(h => { C.hits = h; }).catch(() => {});
  }
  // where a controller points in real space: the headset's hit test (tables, floor) or the floor plane
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
  function realPoint(C) {
    const frame = renderer.xr.getFrame?.(), ref = renderer.xr.getReferenceSpace?.();
    if (frame && ref && C.hits) {
      const r = frame.getHitTestResults(C.hits)[0]?.getPose(ref);
      if (r) return new THREE.Vector3(r.transform.position.x, r.transform.position.y, r.transform.position.z);
    }
    _o.copy(C.c.position); _q.copy(C.c.quaternion); _d.set(0, 0, -1).applyQuaternion(_q);
    if (_d.y > -0.05) return null;
    const t = -_o.y / _d.y; return t < 8 ? _o.clone().addScaledVector(_d, t) : null;
  }
  let lastC = null;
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
    if (isAR) return null;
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
    lastC = C;
    if (placing) {
      setRay(C); const ph = panelHit(); if (ph) { ph.b?.fn(); draw(); return; }
      const p = realPoint(C); if (p) onPlace(p); else notify('Point at the floor or a table (the trigger needs a surface).');
      return;
    }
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
    ray.far = 12 * dolly.scale.x;
    reticle.scale.setScalar(1 / dolly.scale.x); markers.forEach(m => m.scale.setScalar(1 / dolly.scale.x));
    if (placing) {
      const C = (lastC?.src ? lastC : null) || ctrls.find(c => c.src?.handedness === 'right') || ctrls.find(c => c.src);
      const p = C && realPoint(C);
      reticle.visible = !!p; if (p) reticle.position.copy(p);
    }
    const aimC = ctx.leads?.held() ? (lastC?.src ? lastC : ctrls.find(c => c.src?.handedness === 'right') || ctrls.find(c => c.src)) : null;
    for (const C of ctrls) {
      const t = C.src ? target(C) : null;
      // a lead in hand: its loose end follows the controller, and a free port shows the route it would take
      if (C === aimC) { const ph = t?.kind === 'part' ? ctx.portHit(t.p) : null; ctx.leads.aim(t && t.kind !== 'floor' ? t.point : ray.ray.at(0.35, new THREE.Vector3()), ph); }
      // controller visuals stay real size when the room is scaled (tabletop): undo the dolly scale
      const s = dolly.scale.x, len = t ? ray.ray.origin.distanceTo(t.point) : 3 * s;
      C.line.scale.set(1 / s, 1 / s, len / s); C.body.scale.setScalar(1 / s); C.dot.scale.setScalar(s); C.line.material.color.setHex(t?.kind === 'floor' ? 0x5fd38a : t?.kind === 'blocked' || !t ? 0x7fb2ff : 0xffb020);
      C.dot.visible = !!t; if (t) C.dot.position.copy(t.point);
      const gp = C.src?.gamepad;
      if (!isAR && gp && gp.axes.length >= 4 && C.src.handedness === 'right') {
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
      const want = new THREE.Vector3(-0.18, -0.12, -0.45).multiplyScalar(dolly.scale.x).applyQuaternion(tmpQ).add(tmpV);
      panel.position.lerp(want, Math.min(1, dt * 3)); panel.quaternion.slerp(tmpQ, Math.min(1, dt * 3)); panel.scale.setScalar(dolly.scale.x);
    }
    redraw += dt; if (redraw > 0.5) { redraw = 0; draw(); }
  }
  return { update, notify, presenting: () => renderer.xr.isPresenting, isAR: () => isAR, refresh: draw,
    // for testing outside a headset
    _test: { placing: () => placing, placedAs: () => placedAs, startPlacing, markers, reticle, target: (i) => { const t = target(ctrls[i]); if (!t) return { none: true, ray: [ray.ray.origin.toArray(), ray.ray.direction.toArray()] }; return { kind: t.kind, p: t.point.toArray().map(v => +v.toFixed(2)), o: t.o?.name, ray: [ray.ray.origin.toArray(), ray.ray.direction.toArray()], hits: ray.intersectObjects(ctx.floorTargets(), true).slice(0, 4).map(h => h.object.name + '@' + h.distance.toFixed(2)) }; }, canvas: cv, dolly, camera, scene, panel, page: () => page, labels: () => buttons.map(b => b.label), setPage: (p) => { page = p; draw(); }, leads: ctx.leads, press: (label) => { const b = buttons.find(x => x.label === label); b?.fn(); draw(); return !!b; } } };
}
