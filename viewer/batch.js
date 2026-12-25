// Drawing the racks cheaply. Sixty servers share a handful of parts, so devices sitting in their racks are drawn
// together: one instanced mesh per distinct part, and one for every status light in the room. A device that is
// selected, slid out or on the bench is "live": it leaves the batch and draws its own meshes, so it can be worked on.
// The originals stay in the scene on layer 1 (not drawn, but still tappable: raycasters enable that layer).
import * as THREE from 'three';

export function createBatch({ scene, modelled }) {
  const root = new THREE.Group(); root.name = 'rack-batch'; scene.add(root);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), live = new Map();
  let entries = new Map(), lights = [], lightMesh = null, dirty = true, meshes = [];
  const box = new THREE.BoxGeometry(1, 1, 1), lightMat = new THREE.MeshBasicMaterial({ toneMapped: false }), col = new THREE.Color();

  function clear() {
    for (const list of entries.values()) for (const e of list) e.mesh.layers.set(0);
    for (const m of meshes) { root.remove(m); m.dispose(); }
    meshes = []; entries = new Map(); lights = []; lightMesh = null; live.clear();
  }
  function rebuild() {
    clear(); dirty = false;
    const groups = new Map(), T = new THREE.Matrix4();
    for (const o of modelled) {
      const g = o.userData.model.model.group, list = []; entries.set(o, list);
      o.updateWorldMatrix(true, true);
      // where it sits when it is home in the rack, even if it is slid out just now
      const back = o.userData.home.clone().sub(o.position); T.makeTranslation(back.x, back.y, back.z);
      const walk = (n) => {
        if (!n.visible && n !== g) return;
        if (n.isMesh && !n.isInstancedMesh && !Array.isArray(n.material) && n.material.visible) {
          const e = { mesh: n, m: new THREE.Matrix4().multiplyMatrices(T, n.matrixWorld), inst: null, i: 0, light: !!n.material.userData.led && n.geometry.type === 'BoxGeometry' };
          if (e.light) { const p = n.geometry.parameters; e.m.scale(new THREE.Vector3(p.width, p.height, p.depth)); lights.push(e); list.push(e); }
          else { const k = n.geometry.uuid + n.material.uuid; (groups.get(k) || groups.set(k, []).get(k)).push([e, list]); }
        }
        for (const c of n.children) walk(c);
      };
      walk(g);
    }
    for (const q of groups.values()) {
      if (q.length < 2) continue;                              // one of a kind: no gain in batching it
      const im = new THREE.InstancedMesh(q[0][0].mesh.geometry, q[0][0].mesh.material, q.length); im.frustumCulled = false; im.raycast = () => {};
      q.forEach(([e, list], i) => { e.inst = im; e.i = i; im.setMatrixAt(i, e.m); list.push(e); }); root.add(im); meshes.push(im);
    }
    if (lights.length) {
      lightMesh = new THREE.InstancedMesh(box, lightMat, lights.length); lightMesh.frustumCulled = false; lightMesh.raycast = () => {};
      lights.forEach((e, i) => { e.inst = lightMesh; e.i = i; e.seen = null; lightMesh.setMatrixAt(i, e.m); lightMesh.setColorAt(i, col.setHex(0)); }); root.add(lightMesh); meshes.push(lightMesh);
    }
    for (const list of entries.values()) for (const e of list) e.mesh.layers.set(1);
  }
  function setLive(o, on) {
    live.set(o, on);
    for (const e of entries.get(o) || []) { e.mesh.layers.set(on ? 0 : 1); e.inst.setMatrixAt(e.i, on ? ZERO : e.m); e.inst.instanceMatrix.needsUpdate = true; }
  }
  return {
    touch() { dirty = true; },
    // isLive(o): selected, moved or hidden
    update(isLive, visible) {
      root.visible = visible; if (!visible) return;
      if (dirty) rebuild();
      for (const o of modelled) { const on = !!isLive(o); if (on !== (live.get(o) || false)) setLive(o, on); }
      let ch = false;
      for (const e of lights) if (e.mesh.material !== e.seen) { e.seen = e.mesh.material; lightMesh.setColorAt(e.i, col.copy(e.seen.color)); ch = true; }
      if (ch) lightMesh.instanceColor.needsUpdate = true;
    },
    _test: { groups: () => meshes.length, lights: () => lights.length },
  };
}
