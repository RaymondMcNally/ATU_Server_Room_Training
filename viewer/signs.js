// A name plate on every rack, front and back, so people can say where they are ("rack B4") in the room, in the hot
// aisle and in the headset. The plates are children of the room model, named SIGN_<rack>, so "Isolate rack" follows them.
import * as THREE from 'three';

export function createSigns(root, racks) {
  for (const r of racks) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
    g.fillStyle = '#e9ecea'; g.fillRect(0, 0, 256, 96); g.fillStyle = r.row === 'A' ? '#1f6b64' : '#8a4b12'; g.fillRect(0, 0, 14, 96); g.fillRect(242, 0, 14, 96);
    g.fillStyle = '#14181a'; g.font = '700 74px "Space Grotesk","Inter",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(r.id, 128, 53);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.06), new THREE.MeshBasicMaterial({ map: t })); m.name = 'SIGN_' + r.id;
    const frame = root.getObjectByName('RACK_' + r.id); if (!frame) continue;
    const q = new THREE.Box3().setFromObject(frame), n = r.front_normal[2] < 0 ? -1 : 1;
    m.position.set((q.min.x + q.max.x) / 2, q.max.y - 0.045, n > 0 ? q.max.z + 0.004 : q.min.z - 0.004); if (n < 0) m.rotation.y = Math.PI;
    const back = new THREE.Mesh(m.geometry, m.material); back.position.z = -(q.max.z - q.min.z + 0.008); back.rotation.y = Math.PI; m.add(back);
    root.add(m);
  }
}
