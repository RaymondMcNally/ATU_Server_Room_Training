"""Shared modelling kit for the ATU Server Rooms equipment models (Blender's Python module, bpy).

Everything is authored in the viewer's device coordinates: metres, x across the rack, y up from the bottom of the
device, z = 0 at the front face and negative towards the rear. The glTF export maps that straight back.

Nodes carry glTF "extras" that tell viewer/equipment.js what they are:
  role=part    part=<name>            a part that moves. A name without its number ("Drive bay") serves every copy
  role=sub     key=handle|latch|rotor a piece of a part with its own pivot
  role=clip    idx=0|1                memory slot ejector clips
  role=static                         the fixed chassis          role=exterior   outer shell for servers in the racks
  inner=1                             only drawn when the device is on the bench (hidden inside otherwise)
  variant=<v>                         alternative geometry (bezel style, 24/48 ports, ...)
Plain colours are baked into vertex colours, so a whole chassis is two materials (metal, matte) plus its textures.
"""
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

W, EAR, U = 0.434, 0.2413, 0.04445
def dev_h(units): return units * U - 0.0014
def P(x, y, z): return Vector((x, -z, y))
def lin(h): return tuple(((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0))

# name: (sRGB colour, class) ; class metal | matte
COL = {
    'chassis': (0x7d838a, 'metal'), 'chassisDark': (0x33373d, 'metal'), 'chassisBlack': (0x1c1e21, 'matte'),
    'lid': (0x7f858c, 'metal'), 'lidDark': (0x3a3e45, 'metal'), 'ear': (0x202226, 'matte'), 'earLight': (0x9ba1a8, 'metal'),
    'plastic': (0x141518, 'matte'), 'plasticGrey': (0x3b3f45, 'matte'), 'plasticLight': (0xb9bec4, 'matte'),
    'blue': (0x1f6fd1, 'matte'), 'orange': (0xf07c1e, 'matte'), 'yellow': (0xe2c02a, 'matte'), 'red': (0xc22a22, 'matte'), 'green': (0x1f9d55, 'matte'),
    'silver': (0xc8cdd3, 'metal'), 'steel': (0xa9afb6, 'metal'), 'pcb': (0x1f5c3a, 'matte'), 'pcbBlue': (0x1d3f73, 'matte'), 'gold': (0xd4a640, 'metal'),
    'chip': (0x0e0f11, 'matte'), 'conn': (0x1d1f23, 'matte'), 'connWhite': (0xe8e8e4, 'matte'), 'copper': (0xc27a43, 'metal'), 'fin': (0xd2d6db, 'metal'),
    'socket': (0x2a2d33, 'metal'), 'cpu': (0xb9bec6, 'metal'), 'choke': (0x5b6068, 'metal'), 'cap': (0x1a1b1e, 'matte'), 'capTop': (0xc8ccd2, 'metal'),
    'cable': (0x15171a, 'matte'), 'cableRed': (0x8a1c1c, 'matte'), 'port': (0x2a2c30, 'matte'), 'portInside': (0x08080a, 'matte'),
    'vga': (0x1d4ea8, 'matte'), 'serial': (0x1f8a7a, 'matte'), 'shroud': (0x0f1012, 'matte'), 'battery': (0xc6cbd1, 'metal'),
    'fanHousing': (0x1a1b1e, 'matte'), 'blade': (0x26282c, 'matte'), 'hddBody': (0xaeb4bb, 'metal'), 'bezelEnd': (0x55595f, 'metal'),
    'bezelFrame': (0x1b1c1f, 'matte'), 'upsBlack': (0x17181b, 'matte'), 'upsSilver': (0xa4a9af, 'matte'), 'case': (0x24272c, 'matte'),
    'labBlue': (0x27418f, 'matte'), 'labDark': (0x17265a, 'matte'), 'glass': (0x07130c, 'matte'), 'transformer': (0x6b4a2a, 'matte'), 'white': (0xf0f1f2, 'matte'),
    'grey': (0x8a9097, 'matte'), 'lightGrey': (0xa7adb4, 'matte'),
}
# textured materials: name: (file, metallic, roughness). hex_* and perf_* are see-through (the viewer sets alphaTest)
TEX = {
    'pcbTex': ('pcb', 'pcb.png', 0.0, 0.6), 'hddLabel': ('hdd_label', 'hdd_label.png', 0.3, 0.5), 'badge': ('badge', 'badge.png', 0.8, 0.35),
    'shroudLabel': ('shroud_label', 'shroud_label.png', 0.0, 0.7),
    'bezelHex': ('hex_bezel', 'bezel_hex.png', 0.3, 0.55), 'carrierHex': ('hex_carrier', 'carrier_hex.png', 0.3, 0.55), 'psuHex': ('hex_psu', 'psu_hex.png', 0.8, 0.4),
    'perf': ('perf_metal', 'perf.png', 0.85, 0.4), 'perfDark': ('perf_dark', 'perf_dark.png', 0.4, 0.5),
    'labA': ('lab_a', 'lab_a.png', 0.0, 0.55), 'labB': ('lab_b', 'lab_b.png', 0.0, 0.55), 'labTower': ('lab_tower', 'lab_tower.png', 0.0, 0.55),
    'battLabel': ('batt_label', 'batt_label.png', 0.0, 0.7), 'lidLabel': ('lid_label', 'lid_label.png', 0.0, 0.7),
}

class Kit:
    def __init__(self, level, tex_dir):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.full, self.tex_dir, self.nodes, self.mats = level == 'full', tex_dir, [], {}
        self.level = level
    def node(self, name, origin=(0, 0, 0), parent=None, **extras):
        n = Node(self, name, origin, parent, extras); self.nodes.append(n); return n
    def material(self, key):
        """Blender material for a colour or texture key."""
        tex = TEX.get(key)
        name = tex[0] if tex else 'vc_' + COL[key][1]
        if name in self.mats: return self.mats[name]
        m = bpy.data.materials.new(name); m.use_nodes = True
        bs = m.node_tree.nodes.get('Principled BSDF')
        if tex:
            _, f, metal, rough = tex
            tn = m.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(os.path.join(self.tex_dir, f))
            m.node_tree.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
            if name.startswith(('hex_', 'perf_')): m.node_tree.links.new(tn.outputs['Alpha'], bs.inputs['Alpha'])
        else: metal, rough = (0.8, 0.4) if COL[key][1] == 'metal' else (0.05, 0.6)
        bs.inputs['Metallic'].default_value = metal; bs.inputs['Roughness'].default_value = rough
        self.mats[name] = m; return m
    def export(self, out):
        objs = {n: n.to_object() for n in self.nodes}
        for n, ob in objs.items():
            if n.parent: ob.parent = objs[n.parent]
        tris = {n.name: (sum(len(p.vertices) - 2 for p in ob.data.polygons) if ob.type == 'MESH' else 0) for n, ob in objs.items()}
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_extras=True, export_yup=True, export_apply=True,
                                  export_image_format='AUTO', export_materials='EXPORT', export_vertex_color='ACTIVE')
        return tris

class Node:
    """One glTF node. Geometry is added in absolute device coordinates and stored relative to `origin`."""
    def __init__(self, kit, name, origin, parent, extras):
        self.k, self.name, self.origin, self.parent, self.extras = kit, name, Vector(origin), parent, extras
        self.full = kit.full
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new('UVMap'); self.ci = self.bm.faces.layers.int.new('ci'); self.keys = []
        self.shift = Vector((0, 0, 0))            # added to every coordinate: lets one builder place copies
    def at(self, dx=0, dy=0, dz=0): self.shift = Vector((dx, dy, dz)); return self
    def _ki(self, key):
        if key not in self.keys: self.keys.append(key)
        return self.keys.index(key)
    def loc(self, p): return P(*(Vector(p) + self.shift)) - P(*self.origin)
    def _paint(self, faces, key):
        i = self._ki(key)
        for f in faces: f[self.ci] = i
    def _prim(self, verts, key, bevel):
        faces = {f for v in verts for f in v.link_faces}
        self._paint(faces, key)
        if bevel and self.full:
            r = bmesh.ops.bevel(self.bm, geom=list({e for f in faces for e in f.edges}), offset=bevel, segments=1 if bevel < 0.001 else 2, profile=0.5, affect='EDGES', clamp_overlap=True)
            self._paint(r.get('faces', []), key)
    def box(self, w, h, d, key, x, y, z, bevel=0, rot=None):
        R = Matrix.Rotation(rot[1], 4, rot[0]) if rot else Matrix.Identity(4)
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Translation(self.loc((x, y, z))) @ R @ Matrix.Diagonal((w, d, h, 1)), calc_uvs=True)
        self._prim(r['verts'], key, bevel)
    def cyl(self, r, length, key, x, y, z, axis='z', seg=None, r2=None):
        R = {'z': Matrix.Rotation(math.pi / 2, 4, 'X'), 'y': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y')}[axis]
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg or (16 if self.full else 8), radius1=r, radius2=r if r2 is None else r2,
                                    depth=length, matrix=Matrix.Translation(self.loc((x, y, z))) @ R, calc_uvs=True)
        self._prim(res['verts'], key, 0)
    def face(self, pts, key, uv=None):
        """Polygon from points listed anticlockwise as seen from its visible side."""
        f = self.bm.faces.new([self.bm.verts.new(self.loc(p)) for p in pts]); f[self.ci] = self._ki(key)
        if uv:
            for l, t in zip(f.loops, uv): l[self.uv].uv = t
        return f
    def plate(self, w, h, key, x, y, z, facing='front', rep=(1, 1)):
        """Rectangle centred at (x, y, z) facing front (+z), rear (-z), up, left (-x) or right (+x)."""
        if key in ('perf', 'perfDark'): rep = (w / 0.22, h / 0.112)      # punched holes at a real 4.3 mm pitch, whatever the panel size
        if key in ('perf', 'perfDark'):                                     # with black behind the holes
            k = {'front': (0, 0, 1), 'rear': (0, 0, -1), 'up': (0, 1, 0), 'right': (1, 0, 0), 'left': (-1, 0, 0)}[facing]
            self.plate(w, h, 'plastic', x, y, z, facing); x, y, z = x + k[0] * 0.00015, y + k[1] * 0.00015, z + k[2] * 0.00015
        a, b, (u, v) = w / 2, h / 2, rep
        c = {'front': [(x - a, y - b, z), (x + a, y - b, z), (x + a, y + b, z), (x - a, y + b, z)],
             'rear': [(x + a, y - b, z), (x - a, y - b, z), (x - a, y + b, z), (x + a, y + b, z)],
             'up': [(x - a, y, z + b), (x + a, y, z + b), (x + a, y, z - b), (x - a, y, z - b)],
             'right': [(x, y - b, z + a), (x, y - b, z - a), (x, y + b, z - a), (x, y + b, z + a)],
             'left': [(x, y - b, z - a), (x, y - b, z + a), (x, y + b, z + a), (x, y + b, z - a)]}[facing]
        return self.face(c, key, ((0, 0), (u, 0), (u, v), (0, v)))
    def _smooth_path(self, pts, sub):
        V = [Vector(p) for p in pts]
        if len(V) < 3: return V
        out = []
        for i in range(len(V) - 1):
            a, b, c, d = V[max(i - 1, 0)], V[i], V[i + 1], V[min(i + 2, len(V) - 1)]
            for k in range(sub):
                t = k / sub
                out.append(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
        return out + [V[-1]]
    def tube(self, pts, r, key, seg=None, sub=None):
        """Round cable or pipe through the points."""
        seg = seg or (8 if self.full else 5); V = self._smooth_path(pts, sub or (6 if self.full else 3)); rings = []
        for i, p in enumerate(V):
            t = (V[min(i + 1, len(V) - 1)] - V[max(i - 1, 0)]).normalized()
            up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
            n1 = t.cross(up).normalized(); n2 = t.cross(n1).normalized()
            rings.append([self.bm.verts.new(self.loc(p + (n1 * math.cos(q) + n2 * math.sin(q)) * r)) for q in [2 * math.pi * k / seg for k in range(seg)]])
        fs = [self.bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k])) for a, b in zip(rings, rings[1:]) for k in range(seg)]
        self._paint(fs, key); bmesh.ops.recalc_face_normals(self.bm, faces=fs)
    def ring(self, ro, ri, depth, key, x, y, z, seg=None):
        seg = seg or (24 if self.full else 12); V = []
        for zz in (z + depth / 2, z - depth / 2):
            V.append([[self.bm.verts.new(self.loc((x + rr * math.cos(2 * math.pi * k / seg), y + rr * math.sin(2 * math.pi * k / seg), zz))) for k in range(seg)] for rr in (ro, ri)])
        (fo, fi), (bo, bi) = V; fs = []
        for k in range(seg):
            n = (k + 1) % seg
            fs += [self.bm.faces.new(q) for q in ((fo[k], fo[n], fi[n], fi[k]), (bo[n], bo[k], bi[k], bi[n]), (fo[n], fo[k], bo[k], bo[n]), (fi[k], fi[n], bi[n], bi[k]))]
        self._paint(fs, key); bmesh.ops.recalc_face_normals(self.bm, faces=fs)
    # ---- compound shapes
    def cup(self, pts, x, y, z, depth, key, s=1, back=None):
        """Recess behind an opening. pts: opening outline (u, v), anticlockwise from outside; s = +1 front, -1 rear."""
        w = lambda u, v, d: (x + s * u, y + v, z + s * d)
        n = len(pts)
        for i in range(n):
            (u0, v0), (u1, v1) = pts[i], pts[(i + 1) % n]
            self.face([w(u0, v0, 0), w(u1, v1, 0), w(u1, v1, -depth), w(u0, v0, -depth)], key)
        self.face([w(u, v, -depth) for u, v in pts], back or key)
    def jack(self, x, y, z, cw, ch, s=1, tab=-1, frame='port', depth=0.011, scale=1.0):
        """RJ45 socket in a cw x ch cell, with a real recess, latch notch (tab = -1 bottom, +1 top) and contacts."""
        a, b, na, nb = 0.0058 * scale, 0.0041 * scale, 0.003 * scale, 0.0019 * scale
        w = lambda u, v, d=0: (x + s * u, y + v, z + s * d)
        q = lambda u0, v0, u1, v1: self.face([w(u0, v0), w(u1, v0), w(u1, v1), w(u0, v1)], frame)
        A, B = cw / 2, ch / 2
        if not self.full:
            q(-A, -B, -a, B); q(a, -B, A, B); q(-a, -B, a, -b); q(-a, b, a, B)
            self.cup([(-a, -b), (a, -b), (a, b), (-a, b)], x, y, z, depth, 'portInside', s); return
        q(-A, -B, -a, B); q(a, -B, A, B)
        if tab < 0:
            q(-a, b, a, B); q(-a, -B, -na, -b); q(na, -B, a, -b); q(-na, -B, na, -b - nb)
            o = [(-a, -b), (-na, -b), (-na, -b - nb), (na, -b - nb), (na, -b), (a, -b), (a, b), (-a, b)]
        else:
            q(-a, -B, a, -b); q(-a, b, -na, B); q(na, b, a, B); q(-na, b + nb, na, B)
            o = [(-a, -b), (a, -b), (a, b), (na, b), (na, b + nb), (-na, b + nb), (-na, b), (-a, b)]
        self.cup(o, x, y, z, depth, 'portInside', s)
        v0, v1 = ((b - 0.0024, b - 0.0004) if tab < 0 else (-b + 0.0004, -b + 0.0024))
        for i in range(8):
            u = (-0.0036 + i * 0.00103) * scale
            self.face([w(u - 0.0003, v0, -0.003), w(u + 0.0003, v0, -0.003), w(u + 0.0003, v1, -0.0075), w(u - 0.0003, v1, -0.0075)], 'gold')
    def rj45(self, x, y, z, s=-1): self.jack(x, y, z, 0.0155, 0.0135, s)
    def slot(self, w, h, x, y, z, s=1, key='port', inner='portInside', depth=0.008, lip=0.0012):
        """Rectangular socket (USB, SFP, C13 ...) with a rim standing just proud of the panel."""
        a, b = w / 2, h / 2; A, B = a + lip, b + lip; e = z + s * 0.0006
        f = lambda u, v, zz: (x + s * u, y + v, zz)
        for p, q in (((-A, -B), (A, -b)), ((-A, b), (A, B)), ((-A, -b), (-a, b)), ((a, -b), (A, b))):
            self.face([f(p[0], p[1], e), f(q[0], p[1], e), f(q[0], q[1], e), f(p[0], q[1], e)], key)
        self.cup([(-a, -b), (a, -b), (a, b), (-a, b)], x, y, e, depth, inner, s)
    def screw(self, x, y, z, r=0.0033, key='silver', s=1):
        self.cyl(r, 0.0018, key, x, y, z + s * 0.0009, seg=12 if self.full else 6)
        if self.full:
            self.box(r * 1.3, r * 0.28, 0.0002, 'portInside', x, y, z + s * 0.0019); self.box(r * 0.28, r * 1.3, 0.0002, 'portInside', x, y, z + s * 0.0019)
    def ears(self, H, key='ear', screws='both', z=0.002):
        for s in (-1, 1):
            self.box(0.024, H, 0.004, key, s * (EAR - 0.012), H / 2, z, bevel=0.0006)
            self.box(0.0045, H - 0.004, 0.012, 'chassisDark', s * (EAR - 0.0255), H / 2, -0.004)
            if screws == 'both' or s > 0:
                for y in ([H / 2] if H < 0.05 else [0.0125, H - 0.0125] if H < 0.2 else [0.0125, H / 2, H - 0.0125]): self.screw(s * (EAR - 0.007), y, z + 0.002)
    def fan_grille(self, r, x, y, z, s=-1):
        self.plate(r * 2.1, r * 2.1, 'chassisBlack', x, y, z + s * 0.0002, 'front' if s > 0 else 'rear')
        for k in ((1.0, 0.78, 0.56, 0.34) if self.full else (1.0, 0.5)): self.ring(r * k, r * k - 0.0011, 0.0012, 'steel', x, y, z + s * 0.0014)
        self.cyl(r * 0.24, 0.0014, 'plasticGrey', x, y, z + s * 0.0014)
        for a in (0.785, -0.785): self.box(r * 1.9, 0.0011, 0.0011, 'steel', x, y, z + s * 0.0014, rot=('Y', a))
    def psu_face(self, x, y, z, h, w=0.086):
        """Rear of a hot-swap power supply: grille, inlet, handle, orange release (faces the rear)."""
        self.box(w, h, 0.002, 'chassisDark', x, y, z)
        self.plate(w * 0.58, h - 0.006, 'psuHex', x - w * 0.14, y, z - 0.0012, 'rear')
        for hx in (0.19, 0.42): self.box(0.005, h * 0.8, 0.02, 'chassisDark', x + hx * w, y, z - 0.0095, bevel=0.0008)
        self.box(0.025, 0.006, 0.006, 'chassisDark', x + 0.3 * w, y + h * 0.4, z - 0.0195, bevel=0.001)
        self.box(0.008, 0.012, 0.01, 'orange', x + 0.3 * w, y - h * 0.25, z - 0.0055, bevel=0.0008)
        self.slot(0.015, 0.0095, x - 0.33 * w, y + h * 0.15, z - 0.001, -1, 'port', depth=0.0009)
        for k in (-1, 0, 1): self.box(0.0012, 0.004, 0.002, 'silver', x - 0.33 * w + k * 0.004, y + h * 0.15 + (0.0015 if k == 0 else 0), z - 0.0015)
    def to_object(self):
        me = bpy.data.meshes.new(self.name); names = []
        cl = self.bm.loops.layers.float_color.new('Color')
        for f in self.bm.faces:
            key = self.keys[f[self.ci]]; m = self.k.material(key)
            if m.name not in names: names.append(m.name)
            f.material_index = names.index(m.name)
            c = (*lin(COL[key][0]), 1) if key in COL else (1, 1, 1, 1)
            for l in f.loops: l[cl] = c
        self.bm.to_mesh(me); self.bm.free()
        for n in names: me.materials.append(bpy.data.materials[n])
        if len(me.color_attributes): me.color_attributes.active_color_index = 0; me.color_attributes.render_color_index = 0
        ob = bpy.data.objects.new(self.name, me if len(me.polygons) else None)
        if not len(me.polygons): bpy.data.meshes.remove(me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = P(*self.origin) - (P(*self.parent.origin) if self.parent else Vector())
        for k, v in self.extras.items(): ob[k] = v
        return ob
