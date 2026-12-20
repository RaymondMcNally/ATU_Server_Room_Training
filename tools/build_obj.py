"""Build a textured, object-per-device OBJ of the server room pod from the splat measurements."""
import json
import numpy as np

U = 0.04445          # one rack unit (m)
Y0 = 0.0939          # bottom of U1 above floor (m)
PPM = 600            # texture pixels per metre
TEX_YMAX = 2.05
OX, OZ = -11.70, 1.70  # shift so the model sits near the origin

ROWS = {
    # x0/x1: row ends; face: +1 = fronts face +z, -1 = fronts face -z
    # dev_z: device front plane; rk: rack front/back extent in z; lp: texture mirrored
    'A': dict(x0=-11.593, x1=-7.587, face=+1, dev_z=5.38, rk=(4.25, 5.54), lp=False),
    'B': dict(x0=-11.464, x1=-7.467, face=-1, dev_z=1.96, rk=(1.84, 3.13), lp=True),
}
for r in ROWS.values():
    r['txmin'] = r['x0'] - 0.02
    r['txmax'] = r['x1'] + 0.02
    r['tw'] = int((r['txmax'] - r['txmin']) * PPM)
    r['th'] = int((TEX_YMAX - 0.0) * PPM)

DEPTH = {  # device body depth by type keyword (m)
    'server': 0.72, 'UPS': 0.62, 'battery': 0.62, 'enclosure': 0.80, 'chassis': 0.60,
    'switch': 0.30, 'Patch': 0.12, 'Shelf': 0.45, 'Lab': 0.45, 'device': 0.45,
}


def depth_for(t):
    for k, v in DEPTH.items():
        if k.lower() in t.lower():
            return v
    return 0.45


class Obj:
    def __init__(self):
        self.v, self.vt, self.lines = [], [], []

    def vert(self, x, y, z):
        self.v.append((x - OX, y, z - OZ))
        return len(self.v)

    def uv(self, u, v):
        self.vt.append((u, v))
        return len(self.vt)

    def group(self, name):
        self.lines.append(f'o {name}')

    def mtl(self, m):
        self.lines.append(f'usemtl {m}')

    def quad(self, idx, uvs=None):
        if uvs:
            self.lines.append('f ' + ' '.join(f'{a}/{b}' for a, b in zip(idx, uvs)))
        else:
            self.lines.append('f ' + ' '.join(str(a) for a in idx))


def tex_uv(row, x, y):
    r = ROWS[row]
    u = (r['txmax'] - x) if r['lp'] else (x - r['txmin'])
    return u * PPM / r['tw'], y / TEX_YMAX


def box(o, xa, xb, ya, yb, za, zb, body_mtl, front=None, front_mtl=None, back=None, back_mtl=None):
    """Axis box. front/back: 'zmax' or 'zmin' face that gets a texture (row id for UVs)."""
    P = {}
    for i, x in enumerate((xa, xb)):
        for j, y in enumerate((ya, yb)):
            for k, z in enumerate((za, zb)):
                P[i, j, k] = o.vert(x, y, z)
    faces = {  # CCW seen from outside
        'zmax': [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)],
        'zmin': [(1, 0, 0), (0, 0, 0), (0, 1, 0), (1, 1, 0)],
        'xmax': [(1, 0, 1), (1, 0, 0), (1, 1, 0), (1, 1, 1)],
        'xmin': [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)],
        'ymax': [(0, 1, 1), (1, 1, 1), (1, 1, 0), (0, 1, 0)],
        'ymin': [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)],
    }
    textured = {}
    if front:
        textured[front[0]] = (front[1], front_mtl)
    if back:
        textured[back[0]] = (back[1], back_mtl)
    o.mtl(body_mtl)
    for name, corners in faces.items():
        if name in textured:
            continue
        o.quad([P[c] for c in corners])
    for name, (row, m) in textured.items():
        o.mtl(m)
        corners = faces[name]
        uvs = []
        for c in corners:
            x = (xa, xb)[c[0]]
            y = (ya, yb)[c[1]]
            uvs.append(o.uv(*tex_uv(row, x, y)))
        o.quad([P[c] for c in corners], uvs)


def build():
    dev = json.load(open('devices.json'))
    o = Obj()
    manifest = {'units': 'metres', 'up': 'Y', 'origin_note': 'scan coords shifted by (+11.70, 0, -1.70)',
                'rack_unit_m': U, 'u1_bottom_m': Y0, 'racks': [], 'devices': []}

    # floor
    o.group('Floor')
    o.mtl('floor')
    a, b, c, d = (o.vert(-11.9, 0, 1.2), o.vert(-7.2, 0, 1.2), o.vert(-7.2, 0, 6.0), o.vert(-11.9, 0, 6.0))
    o.quad([a, d, c, b])

    for rid, r in ROWS.items():
        w = (r['x1'] - r['x0']) / 5
        fz = 'zmax' if r['face'] > 0 else 'zmin'
        bz = 'zmin' if r['face'] > 0 else 'zmax'
        zf = r['rk'][1] if r['face'] > 0 else r['rk'][0]   # rack front plane
        zb = r['rk'][0] if r['face'] > 0 else r['rk'][1]   # rack rear plane
        for i in range(5):
            rk = f'{rid}{i + 1}'
            xa, xb = r['x0'] + w * i, r['x0'] + w * (i + 1)
            cx = (xa + xb) / 2
            manifest['racks'].append({'id': rk, 'row': rid, 'center_x': round(cx - OX, 4),
                                      'width': round(w, 3), 'depth': round(abs(zf - zb), 3), 'height': 2.0,
                                      'units': 42, 'front_normal': [0, 0, r['face']]})
            # rack frame: posts, top, plinth (front faces textured from the scan)
            o.group(f'RACK_{rk}')
            pw = 0.07
            zlo, zhi = min(zf, zb), max(zf, zb)
            for px in (xa, xb - pw):
                for pz in (zlo, zhi - pw):
                    box(o, px, px + pw, 0.0, 2.0, pz, pz + pw, 'rack_frame',
                        front=(fz, rid) if (pz == zlo) == (r['face'] < 0) else None, front_mtl=f'front_{rid}')
            box(o, xa, xb, 1.96, 2.0, zlo, zhi, 'rack_frame', front=(fz, rid), front_mtl=f'front_{rid}')
            box(o, xa, xb, 0.0, 0.06, zlo, zhi, 'rack_frame', front=(fz, rid), front_mtl=f'front_{rid}')
            # 19-inch mounting rails (front + rear)
            o.group(f'RAILS_{rk}')
            for side in (-1, 1):
                rx = cx + side * 0.2413
                for rz in (r['dev_z'], r['dev_z'] - r['face'] * 0.74):
                    box(o, rx - 0.008 if side > 0 else rx - 0.010, rx + 0.010 if side > 0 else rx + 0.008,
                        Y0, Y0 + 42 * U, rz - 0.01, rz + 0.01, 'rail')
            # rear cabling backdrop (the scan's rear view of this rack)
            o.group(f'CABLING_{rk}')
            zc = zb + r['face'] * 0.03
            box(o, xa + 0.01, xb - 0.01, 0.06, 1.96, zc - 0.002, zc + 0.002, 'invisible',
                back=(bz, rid), back_mtl=f'rear_{rid}')
            # devices
            for dv in dev[rk]:
                ya = Y0 + (dv['u'] - 1) * U + 0.0007
                yb = Y0 + (dv['u'] - 1 + dv['h']) * U - 0.0007
                dpt = depth_for(dv['type'])
                zfront = r['dev_z']
                zback = zfront - r['face'] * dpt
                name = f"DEV_{rk}_U{dv['u']:02d}"
                o.group(name)
                box(o, cx - 0.2413, cx + 0.2413, ya, yb, min(zfront, zback), max(zfront, zback),
                    'device_body', front=(fz, rid), front_mtl=f'front_{rid}')
                manifest['devices'].append({
                    'id': name, 'rack': rk, 'u_bottom': dv['u'], 'u_top': dv['u'] + dv['h'] - 1,
                    'height_u': dv['h'], 'type': dv['type'],
                    'center': [round(cx - OX, 4), round((ya + yb) / 2, 4), round((zfront + zback) / 2 - OZ, 4)],
                    'size': [0.4826, round(yb - ya, 4), dpt], 'front_normal': [0, 0, r['face']]})
    # loose cardboard box seen on the floor in rack A5
    o.group('LOOSE_A5_Box')
    box(o, -8.138, -7.855, 0.06, 0.61, 5.0, 5.30, 'cardboard', front=('zmax', 'A'), front_mtl='front_A')
    manifest['devices'].append({'id': 'LOOSE_A5_Box', 'rack': 'A5', 'u_bottom': None, 'u_top': None,
                                'height_u': None, 'type': 'Loose box on rack floor',
                                'center': [round(-7.9965 - OX, 4), 0.335, round(5.15 - OZ, 4)],
                                'size': [0.283, 0.55, 0.3], 'front_normal': [0, 0, 1]})

    with open('model/server_room.obj', 'w') as f:
        f.write('# ATU server room pod - rack & device model built from the PortalCam 3DGS scan\n')
        f.write('# Units: metres, Y up. One object per rack, rail set, cabling backdrop and device.\n')
        f.write('mtllib server_room.mtl\n')
        for v in o.v:
            f.write(f'v {v[0]:.4f} {v[1]:.4f} {v[2]:.4f}\n')
        for t in o.vt:
            f.write(f'vt {t[0]:.5f} {t[1]:.5f}\n')
        f.write('\n'.join(o.lines) + '\n')
    with open('model/server_room.mtl', 'w') as f:
        f.write('''newmtl floor
Kd 0.42 0.42 0.44
newmtl rack_frame
Kd 0.10 0.10 0.11
newmtl rail
Kd 0.22 0.22 0.24
newmtl device_body
Kd 0.16 0.16 0.18
newmtl cardboard
Kd 0.55 0.42 0.28
newmtl invisible
Kd 0 0 0
d 0
newmtl front_A
Kd 1 1 1
map_Kd A_front.jpg
newmtl front_B
Kd 1 1 1
map_Kd B_front.jpg
newmtl rear_A
Kd 1 1 1
map_Kd A_rear.jpg
map_d A_rear_alpha.jpg
newmtl rear_B
Kd 1 1 1
map_Kd B_rear.jpg
map_d B_rear_alpha.jpg
''')
    json.dump(manifest, open('model/server_room_devices.json', 'w'), indent=1)
    print('verts', len(o.v), 'devices', len(manifest['devices']))


if __name__ == '__main__':
    build()
