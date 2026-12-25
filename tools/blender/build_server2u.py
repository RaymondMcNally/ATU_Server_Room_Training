"""Generic Dell EMC-style 2U rack server for ATU Server Rooms, built in Blender (bpy).

    python3 build_server2u.py full|light out.glb tex_dir

Built in the viewer's device coordinates (metres; x across, y up, z = 0 at the front face, -0.72 at the rear),
matching viewer/equipment.js serverDetailed() so its parts, LEDs, faults and scenarios keep working.
Every moving part is its own node; its glTF extras say what it is:
  role=part  part=<exact part name>      e.g. "Drive bay 4", "PSU 1", "Front bezel"
  role=sub   part=<part> key=handle|latch|rotor   (pivot = node origin)
  role=clip  part=<DIMM name> idx=0|1             (memory slot ejector clips, pivot = node origin)
  role=static                                     (chassis, board, components that never move)
  role=exterior                                   (outer shell only, for servers sitting in the racks)
Not a copy of any manufacturer's product: proportions follow a typical 2U, 12-bay server; no logos.
"""
import bpy, bmesh, math, sys, os
from mathutils import Matrix, Vector

LEVEL, OUT, TEX = sys.argv[1], sys.argv[2], sys.argv[3]
FULL = LEVEL == 'full'
SEG = 16 if FULL else 8           # cylinder segments
BEV = FULL                          # bevel small edges

# ---- the viewer's dimensions (viewer/equipment.js) -------------------------------------------------
W, EAR, U = 0.434, 0.2413, 0.04445
H = 2 * U - 0.0014                  # 0.0875
D = 0.72
PSUH = 0.04
CW, ROWS = 0.1016, 3
RH = (H - 0.008) / ROWS
CZ, CPUX = -0.36, (-0.1, 0.1)
NF, FW, FH, FZ = 6, 0.066, min(0.066, H - 0.012), -0.212

def P(x, y, z): return Vector((x, -z, y))      # viewer (three.js, y up) -> Blender (z up); the glTF export maps it back

# ---- materials -----------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}
def mat(name, color=(0.5, 0.5, 0.5), metal=0.0, rough=0.5, tex=None, alpha=False, uvrep=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1); bs.inputs['Metallic'].default_value = metal; bs.inputs['Roughness'].default_value = rough
    if tex:
        img = bpy.data.images.load(os.path.join(TEX, tex))
        tn = m.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = img
        m.node_tree.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
        if alpha: m.node_tree.links.new(tn.outputs['Alpha'], bs.inputs['Alpha'])
    MATS[name] = m; return m
def srgb(h): return tuple(((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0))
M = {
    'chassis': mat('chassis', srgb(0x8f959c), 0.85, 0.42),
    'chassisDark': mat('chassis_dark', srgb(0x2b2e33), 0.6, 0.5),
    'lid': mat('lid', srgb(0x9aa0a7), 0.85, 0.38),
    'ear': mat('ear', srgb(0x1d1f23), 0.4, 0.5),
    'plastic': mat('plastic', srgb(0x141518), 0.0, 0.8),
    'plasticGrey': mat('plastic_grey', srgb(0x3b3f45), 0.1, 0.6),
    'blue': mat('touch_blue', srgb(0x1f6fd1), 0.0, 0.45),
    'orange': mat('touch_orange', srgb(0xf07c1e), 0.0, 0.45),
    'silver': mat('silver', srgb(0xc8cdd3), 0.9, 0.3),
    'steel': mat('steel', srgb(0xa9afb6), 0.9, 0.35),
    'pcb': mat('pcb', srgb(0x1f5c3a), 0.0, 0.6, tex='pcb.png'),
    'pcbPlain': mat('pcb_plain', srgb(0x1f5c3a), 0.0, 0.65),
    'gold': mat('gold', srgb(0xd4a640), 1.0, 0.3),
    'chip': mat('chip', srgb(0x0e0f11), 0.1, 0.5),
    'conn': mat('connector', srgb(0x1d1f23), 0.0, 0.6),
    'connWhite': mat('connector_white', srgb(0xe8e8e4), 0.0, 0.55),
    'copper': mat('copper', srgb(0xc27a43), 1.0, 0.3),
    'fin': mat('fin', srgb(0xd2d6db), 0.85, 0.32),
    'socket': mat('socket', srgb(0x2a2d33), 0.5, 0.5),
    'cpu': mat('cpu_lid', srgb(0xb9bec6), 0.8, 0.35),
    'choke': mat('choke', srgb(0x5b6068), 0.6, 0.4),
    'cap': mat('capacitor', srgb(0x1a1b1e), 0.4, 0.4),
    'capTop': mat('capacitor_top', srgb(0xc8ccd2), 0.9, 0.3),
    'cable': mat('cable', srgb(0x15171a), 0.0, 0.7),
    'cableRed': mat('cable_red', srgb(0x8a1c1c), 0.0, 0.6),
    'port': mat('port', srgb(0x2a2c30), 0.3, 0.6),
    'portInside': mat('port_inside', srgb(0x0a0a0b), 0.0, 0.9),
    'vga': mat('vga_blue', srgb(0x1d4ea8), 0.0, 0.5),
    'serial': mat('serial_teal', srgb(0x1f8a7a), 0.0, 0.5),
    'shroud': mat('shroud', srgb(0x0f1012), 0.0, 0.9),
    'battery': mat('battery', srgb(0xc6cbd1), 0.9, 0.25),
    'fanHousing': mat('fan_housing', srgb(0x1a1b1e), 0.0, 0.75),
    'blade': mat('fan_blade', srgb(0x26282c), 0.0, 0.6),
    'hddBody': mat('hdd_body', srgb(0xaeb4bb), 0.8, 0.35),
    'hddLabel': mat('hdd_label', srgb(0xffffff), 0.3, 0.5, tex='hdd_label.png'),
    'badge': mat('badge', srgb(0xffffff), 0.8, 0.35, tex='badge.png'),
    'shroudLabel': mat('shroud_label', srgb(0xffffff), 0.0, 0.7, tex='shroud_label.png'),
    # see-through textures: the viewer sets alphaTest on materials named hex_* / perf_*
    'bezelHex': mat('hex_bezel', srgb(0xffffff), 0.3, 0.55, tex='bezel_hex.png', alpha=True),
    'carrierHex': mat('hex_carrier', srgb(0xffffff), 0.3, 0.55, tex='carrier_hex.png', alpha=True),
    'psuHex': mat('hex_psu', srgb(0xffffff), 0.8, 0.4, tex='psu_hex.png', alpha=True),
    'perf': mat('perf_metal', srgb(0xffffff), 0.85, 0.4, tex='perf.png', alpha=True),
    'bezelEnd': mat('bezel_end', srgb(0x55595f), 0.7, 0.4),
    'bezelFrame': mat('bezel_frame', srgb(0x1b1c1f), 0.2, 0.55),
}

# ---- geometry builders: one bmesh per node ----------------------------------------------------------
class Node:
    """A glTF node: geometry is added in absolute viewer coordinates and stored relative to `origin`."""
    ALL = []
    def __init__(self, name, origin=(0, 0, 0), parent=None, **extras):
        self.name, self.origin, self.parent, self.extras = name, Vector(origin), parent, extras
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new('UVMap'); self.mats = []
        Node.ALL.append(self)
    def mi(self, m):
        if m not in self.mats: self.mats.append(m)
        return self.mats.index(m)
    def to_local(self, p): return P(*p) - P(*self.origin)
    def _finish(self, geom, m, bevel=0):
        faces = [g for g in geom if isinstance(g, bmesh.types.BMFace)]
        for f in faces: f.material_index = self.mi(m)
        if bevel and BEV:
            edges = list({e for f in faces for e in f.edges})
            r = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
            for f in r.get('faces', []): f.material_index = self.mi(m)
        return faces
    def box(self, w, h, d, m, x, y, z, bevel=0, rot=None):
        """Box of size (w across, h up, d deep) centred at viewer (x, y, z)."""
        c = self.to_local((x, y, z))
        S = Matrix.Diagonal((w, d, h, 1))
        R = Matrix.Rotation(rot[1], 4, rot[0]) if rot else Matrix.Identity(4)
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Translation(c) @ R @ S, calc_uvs=True)
        return self._finish({f for v in r['verts'] for f in v.link_faces}, m, bevel)
    def cyl(self, r, length, m, x, y, z, axis='z', seg=None, r2=None, cap=True):
        """Cylinder along a viewer axis ('x', 'y' or 'z'), centred at (x, y, z)."""
        c = self.to_local((x, y, z))
        R = {'z': Matrix.Rotation(math.pi / 2, 4, 'X'), 'y': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y')}[axis]
        res = bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=False, segments=seg or SEG, radius1=r, radius2=r2 if r2 is not None else r, depth=length, matrix=Matrix.Translation(c) @ R, calc_uvs=True)
        return self._finish({f for v in res['verts'] for f in v.link_faces}, m)
    def quad(self, corners, m, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
        vs = [self.bm.verts.new(self.to_local(p)) for p in corners]
        f = self.bm.faces.new(vs); f.material_index = self.mi(m)
        for l, t in zip(f.loops, uv): l[self.uv].uv = t
        return f
    def plate(self, w, h, m, x, y, z, facing='front', rep=(1, 1)):
        """Textured rectangle (w x h) centred at (x, y, z), facing +z (front), -z (rear) or +y (up)."""
        a, b = w / 2, h / 2; u, v = rep
        if facing == 'front': cs = [(x - a, y - b, z), (x + a, y - b, z), (x + a, y + b, z), (x - a, y + b, z)]
        elif facing == 'rear': cs = [(x + a, y - b, z), (x - a, y - b, z), (x - a, y + b, z), (x + a, y + b, z)]
        else: cs = [(x - a, y, z + b), (x + a, y, z + b), (x + a, y, z - b), (x - a, y, z - b)]   # up: h is depth
        return self.quad(cs, m, ((0, 0), (u, 0), (u, v), (0, v)))
    def tube(self, pts, r, m, seg=None):
        """Swept circular tube through viewer points (cables, heat pipes)."""
        seg = seg or (8 if FULL else 5)
        P3 = [Vector(p) for p in pts]
        # smooth the polyline (Catmull-Rom) for cables
        if len(P3) > 2:
            sm = []
            for i in range(len(P3) - 1):
                p0, p1, p2, p3 = P3[max(i - 1, 0)], P3[i], P3[i + 1], P3[min(i + 2, len(P3) - 1)]
                for t in [k / 6 for k in range(6)]:
                    t2, t3 = t * t, t * t * t
                    sm.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
            sm.append(P3[-1]); P3 = sm
        rings = []
        for i, p in enumerate(P3):
            tng = (P3[min(i + 1, len(P3) - 1)] - P3[max(i - 1, 0)]).normalized()
            up = Vector((0, 1, 0)) if abs(tng.y) < 0.9 else Vector((1, 0, 0))
            n1 = tng.cross(up).normalized(); n2 = tng.cross(n1).normalized()
            rings.append([self.bm.verts.new(self.to_local(tuple(p + (n1 * math.cos(a) + n2 * math.sin(a)) * r))) for a in [2 * math.pi * k / seg for k in range(seg)]])
        mi = self.mi(m)
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                f = self.bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k])); f.material_index = mi
    def ring(self, r_out, r_in, depth, m, x, y, z, seg=None):
        """Flat annulus with depth, facing +z (fan openings, guards)."""
        seg = seg or (24 if FULL else 12); mi = self.mi(m); V = []
        for zz in (z + depth / 2, z - depth / 2):
            V.append([[self.bm.verts.new(self.to_local((x + rr * math.cos(2 * math.pi * k / seg), y + rr * math.sin(2 * math.pi * k / seg), zz))) for k in range(seg)] for rr in (r_out, r_in)])
        (fo, fi), (bo, bi) = V
        for k in range(seg):
            n = (k + 1) % seg
            for q in [(fo[k], fo[n], fi[n], fi[k]), (bo[n], bo[k], bi[k], bi[n]), (fo[n], fo[k], bo[k], bo[n]), (fi[k], fi[n], bi[n], bi[k])]:
                self.bm.faces.new(q).material_index = mi
    def to_object(self):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me); self.bm.free()
        for m in self.mats: me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me if len(me.polygons) else None)
        if not len(me.polygons): bpy.data.meshes.remove(me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = P(*self.origin) - (P(*self.parent.origin) if self.parent else Vector())
        for k, v in self.extras.items(): ob[k] = v
        self.obj = ob; return ob

# ---- the server -------------------------------------------------------------------------------------
static = Node('Static', role='static')
ext = Node('Exterior', role='exterior')
def both(fn, *a, **k):                  # outer surfaces go in the static model and the rack (exterior) model
    getattr(static, fn)(*a, **k); getattr(ext, fn)(*a, **k)

# chassis: floor, sides with blue touch points, front frame around the drive cage
static.box(W, 0.0015, D, M['chassis'], 0, 0.00075, -D / 2)
for s in (-1, 1):
    both('box', 0.0015, H - 0.002, D, M['chassis'], s * W / 2, H / 2, -D / 2, bevel=0.0004)
    static.box(0.002, 0.012, 0.05, M['blue'], s * (W / 2 + 0.001), H * 0.5, -0.3, bevel=0.0008)
    for zz in (-0.08, -0.62):                       # rail mounting studs
        static.cyl(0.003, 0.004, M['steel'], s * (W / 2 + 0.002), H * 0.5, zz, axis='x')
ext.box(W, 0.0015, D, M['chassis'], 0, 0.00075, -D / 2)
ext.box(W + 0.002, 0.0015, D, M['lid'], 0, H - 0.00075, -D / 2)        # the rack copy's closed lid
ext.plate(0.3, 0.38, M['perf'], 0, H + 0.0002, -0.5, facing='up', rep=(6, 7))
both('box', 0.4064, 0.003, 0.012, M['chassisDark'], 0, 0.0018, -0.004)     # frame below and above the drive cage
both('box', 0.4064, 0.003, 0.012, M['chassisDark'], 0, H - 0.0018, -0.004)
# front ears with control panels
for s in (-1, 1):
    x = s * (EAR - 0.012)
    both('box', 0.024, H, 0.004, M['ear'], x, H / 2, 0.002, bevel=0.0006)
    both('box', 0.0045, H - 0.004, 0.012, M['chassisDark'], s * (EAR - 0.0255), H / 2, -0.004)  # ear return to the chassis
lx, rx = -EAR + 0.012, EAR - 0.012
for i in range(4):                                     # status icon windows (the viewer lights them)
    both('box', 0.0065, 0.0048, 0.001, M['plasticGrey'], lx, H - 0.01 - i * 0.0065, 0.0045)
both('cyl', 0.0045, 0.002, M['plasticGrey'], lx, 0.012, 0.0045, axis='z')   # system ID button bezel
both('box', 0.018, 0.008, 0.001, M['plasticGrey'], lx, 0.009, 0.0045)
both('cyl', 0.0068, 0.0015, M['plasticGrey'], rx, H - 0.012, 0.0043, axis='z')  # power button surround
both('box', 0.015, 0.0075, 0.004, M['port'], rx, H * 0.45, 0.004)           # front USB
both('box', 0.012, 0.0045, 0.002, M['portInside'], rx, H * 0.45, 0.0055)
both('box', 0.017, 0.009, 0.004, M['vga'], rx, 0.016, 0.004, bevel=0.0008)  # front VGA
both('box', 0.009, 0.0045, 0.004, M['port'], rx, 0.03, 0.004)              # iDRAC direct USB
both('box', 0.007, 0.0028, 0.002, M['portInside'], rx, 0.03, 0.0055)

# rear wall: perforated panel above the PSUs and risers, solid centre panel with rear I/O
static.box(W, H - PSUH - 0.004, 0.0015, M['chassis'], 0, PSUH + 0.004 + (H - PSUH - 0.004) / 2, -D)
static.box(0.25, PSUH + 0.004, 0.0015, M['chassis'], 0, (PSUH + 0.004) / 2, -D)
for o in (static, ext):
    o.plate(0.25, H - PSUH - 0.008, M['perf'], 0, PSUH + 0.006 + (H - PSUH - 0.008) / 2, -D - 0.0009, facing='rear', rep=(5, 1))
ext.box(W, H - PSUH - 0.004, 0.0015, M['chassisDark'], 0, PSUH + 0.004 + (H - PSUH - 0.004) / 2, -D + 0.002)
ext.box(0.25, PSUH + 0.004, 0.0015, M['chassis'], 0, (PSUH + 0.004) / 2, -D)
rz = -D - 0.002
def rj45(o, x, y, z):
    o.box(0.0145, 0.012, 0.008, M['port'], x, y, z)
    o.box(0.011, 0.0085, 0.002, M['portInside'], x, y + 0.0005, z - 0.0035)
    o.box(0.004, 0.002, 0.002, M['portInside'], x, y - 0.005, z - 0.0035)
for o in (static, ext):
    rj45(o, 0.075, 0.016, rz)                                        # iDRAC port
    for i in range(2): o.box(0.013, 0.006, 0.006, M['port'], 0.098, 0.012 + i * 0.009, rz); o.box(0.011, 0.0035, 0.002, M['portInside'], 0.098, 0.012 + i * 0.009, rz - 0.003)
    o.box(0.031, 0.0095, 0.006, M['vga'], -0.088, 0.034, rz, bevel=0.001)
    o.box(0.029, 0.0095, 0.006, M['serial'], -0.088, 0.016, rz, bevel=0.001)
    for xx, yy in ((-0.088, 0.034), (-0.088, 0.016)):
        for k in range(5 if FULL else 0): o.cyl(0.0006, 0.002, M['portInside'], xx - 0.008 + k * 0.004, yy + 0.001, rz - 0.003, axis='z', seg=6)
    o.cyl(0.0055, 0.003, M['plasticGrey'], 0.116, 0.036, rz + 0.001, axis='z')   # rear ID button bezel
    for i in range(4): rj45(o, -0.054 + i * 0.017, 0.012 + 0.006, rz)          # network daughter card ports

# drive backplane with connectors
static.box(W - 0.006, H - 0.006, 0.003, M['pcbPlain'], 0, H / 2, -0.158)
for r in range(ROWS):
    for c in range(4):
        static.box(0.03, 0.006, 0.004, M['conn'], -2 * CW + CW * (c + 0.5) + 0.02, 0.004 + RH * (r + 0.5) - 0.004, -0.155)
for s in (-1, 1): static.box(0.03, 0.01, 0.012, M['connWhite'], s * 0.08, 0.02, -0.166)
static.box(0.025, 0.012, 0.012, M['connWhite'], 0.16, 0.02, -0.166)
# drive cage rails between columns
for c in range(5): static.box(0.0016, H - 0.008, 0.155, M['steel'], -2 * CW + CW * c, H / 2, -0.08)

# system board with components
static.box(W - 0.008, 0.0016, D - 0.18, M['pcbPlain'], 0, 0.0025, -0.17 - (D - 0.18) / 2)
static.plate(W - 0.01, D - 0.19, M['pcb'], 0, 0.00335, -0.17 - (D - 0.18) / 2, facing='up', rep=(1, 1.4))
for s in (-1, 1):                                       # SAS cables backplane -> RAID controller
    static.tube([(s * 0.08, 0.02, -0.172), (s * 0.19, 0.01, -0.2), (s * 0.205, 0.007, -0.32), (s * 0.2, 0.007, -0.47), (s * 0.04, 0.03, -0.53)], 0.0028, M['cable'])
static.tube([(0.16, 0.02, -0.172), (0.21, 0.012, -0.22), (0.212, 0.012, -0.45), (0.12, 0.012, -0.5)], 0.0035, M['cable'])
if FULL: static.tube([(0.165, 0.022, -0.172), (0.215, 0.015, -0.22), (0.216, 0.015, -0.45), (0.125, 0.015, -0.5)], 0.0018, M['cableRed'])
for cx in CPUX:
    for i in range(8): static.box(0.008, 0.008, 0.008, M['choke'], cx - 0.035 + i * 0.01, 0.0075, CZ - 0.07, bevel=0.0006)
    for i in range(10):
        static.cyl(0.0032, 0.009, M['cap'], cx - 0.04 + i * 0.009, 0.008, CZ - 0.085, axis='y', seg=10 if FULL else 6)
        static.cyl(0.0032, 0.0006, M['capTop'], cx - 0.04 + i * 0.009, 0.0127, CZ - 0.085, axis='y', seg=10 if FULL else 6)
    static.box(0.092, 0.003, 0.1, M['socket'], cx, 0.0045, CZ, bevel=0.0006)          # socket frame
    for sx in (-1, 1):
        static.box(0.004, 0.004, 0.1, M['steel'], cx + sx * 0.048, 0.0065, CZ)       # socket load-plate rails
    static.box(0.0765, 0.004, 0.056, M['cpu'], cx, 0.008, CZ, bevel=0.0008)
    # memory slots with the viewer's x positions; ejector clips are separate (they open)
    for side in (-1, 1):
        for i in range(6):
            x = cx + side * (0.056 + i * 0.0085)
            static.box(0.0036, 0.006, 0.138, M['conn'], x, 0.0063, CZ)
            name = f"DIMM {'B' if cx > 0 else 'A'}{i + 1 if side < 0 else i + 7}"
            for k, ez in enumerate((-1, 1)):
                c = Node(f'{name} clip {k}', (x, 0.006, CZ + ez * 0.069), role='clip', part=name, idx=k)
                c.box(0.0036, 0.01, 0.004, M['connWhite'], x, 0.011, CZ + ez * 0.069, bevel=0.0005)
# chipset heatsink, CMOS battery, jumpers, PCIe slots, M.2
static.box(0.035, 0.002, 0.035, M['fin'], -0.02, 0.0043, -0.48)
for f in range(9 if FULL else 3): static.box(0.0008, 0.009, 0.035, M['fin'], -0.016 + f * 0.004 * (1 if FULL else 3), 0.0098, -0.48)
static.cyl(0.0102, 0.0032, M['battery'], 0.07, 0.005, -0.48, axis='y', seg=24 if FULL else 12)
for i in range(3): static.box(0.0025, 0.005, 0.005, M['conn'], 0.1 + i * 0.004, 0.006, -0.47)
for s in (-1, 1):
    for k in range(2): static.box(0.0075, 0.011, 0.09, M['conn'], s * (0.168 + (k - 0.5) * 0.03), 0.009, -0.56)
static.box(0.03, 0.002, 0.08, M['pcbPlain'], -0.14, 0.006, -0.47)
# RAID controller (with heatsink and capacitor pack) and network daughter card
static.box(0.1, 0.0016, 0.07, M['pcbPlain'], 0, 0.026, -0.56)
static.box(0.035, 0.009, 0.035, M['fin'], -0.02, 0.0315, -0.555, bevel=0.0005)
if FULL:
    for f in range(8): static.box(0.0008, 0.006, 0.035, M['fin'], -0.034 + f * 0.004, 0.039, -0.555)
static.box(0.03, 0.01, 0.02, M['battery'], 0.03, 0.032, -0.56, bevel=0.001)
for s in (-1, 1):
    static.box(0.02, 0.006, 0.01, M['connWhite'], s * 0.04, 0.03, -0.53)
    for zz in (-1, 1): static.cyl(0.002, 0.024, M['steel'], s * 0.045, 0.014, -0.56 + zz * 0.03, axis='y')
static.box(0.11, 0.0016, 0.08, M['pcbPlain'], -0.01, 0.012, -D + 0.05)
for k in range(5): static.box(0.008, 0.002, 0.008, M['chip'], -0.04 + k * 0.02, 0.0138, -D + 0.07)

# fan cage
static.box(W - 0.006, 0.003, 0.046, M['chassis'], 0, 0.004 + FH + 0.002, FZ, bevel=0.0005)
for s in (-1, 1): static.box(0.012, 0.004, 0.02, M['blue'], s * 0.2, 0.006 + FH + 0.002, FZ, bevel=0.001)
for i in range(NF + 1):
    static.box(0.002, FH, 0.044, M['plasticGrey'], -((NF - 1) * (FW + 0.004)) / 2 - (FW + 0.004) / 2 + i * (FW + 0.004), 0.004 + FH / 2, FZ)

# ---- moving parts ---------------------------------------------------------------------------------
# power button
pw = Node('Power button', (rx, H - 0.012, 0.005), role='part', part='Power button')
pw.cyl(0.0055, 0.004, M['plastic'], rx, H - 0.012, 0.005, axis='z')
pw.cyl(0.0028, 0.0045, M['plasticGrey'], rx, H - 0.012, 0.0052, axis='z')
# pull-out information tag
tx = -0.2062 + 0.012
tag = Node('Information tag', (tx, 0.0022, -0.04), role='part', part='Information tag')
tag.box(0.024, 0.0012, 0.08, M['connWhite'], tx, 0.0022, -0.04, bevel=0.0003)
tag.box(0.024, 0.004, 0.002, M['blue'], tx, 0.0037, 0.0, bevel=0.0006)

# hot-swap drives: carrier, hinged handle, release button, sled rails, 3.5" drive
for r in range(ROWS):
    for c in range(4):
        bay = r * 4 + c
        x0, y0 = -2 * CW + CW * (c + 0.5), 0.004 + RH * (r + 0.5)
        d = Node(f'Drive bay {bay}', (x0, y0, 0), role='part', part=f'Drive bay {bay}')
        d.box(CW - 0.003, RH - 0.002, 0.003, M['plastic'], x0, y0, -0.0015, bevel=0.0005)        # carrier face
        d.plate(CW - 0.03, RH - 0.006, M['carrierHex'], x0 - 0.008, y0 + 0.001, 0.0002)          # vent grille
        d.box(0.012, max(0.005, RH * 0.3), 0.004, M['orange'], x0 + CW / 2 - 0.013, y0 - RH * 0.22, 0.003, bevel=0.0008)  # release button
        for s in (-1, 1): d.box(0.003, RH - 0.006, 0.148, M['steel'], x0 + s * (CW / 2 - 0.004), y0, -0.077)
        if FULL:
            for s in (-1, 1):
                for zz in (-0.04, -0.11): d.cyl(0.0016, 0.001, M['silver'], x0 + s * (CW / 2 - 0.0025), y0, zz, axis='x', seg=8)
        dh = min(0.0254, RH - 0.005)
        d.box(0.0915, dh, 0.146, M['hddBody'], x0, y0, -0.078, bevel=0.0006)
        d.plate(0.07, 0.12, M['hddLabel'], x0, y0 + dh / 2 + 0.0002, -0.08, facing='up')
        d.box(0.03, 0.006, 0.004, M['conn'], x0 + 0.02, y0 - 0.004, -0.153)
        for k in range(2): d.box(0.0045, 0.0045, 0.001, M['plasticGrey'], x0 + CW / 2 - 0.006 - k * 0.0045, y0 + RH / 2 - 0.004, 0.0002)   # LED windows
        hx, hy = x0 - CW / 2 + 0.006, y0 - RH * 0.22
        hd = Node(f'Drive bay {bay} handle', (hx, hy, 0.003), parent=d, role='sub', part=f'Drive bay {bay}', key='handle')
        L, th = CW - 0.034, max(0.006, RH * 0.3)
        hd.box(L, th, 0.005, M['plastic'], hx + L / 2 + 0.002, hy, 0.004, bevel=0.0012)
        if FULL:
            for k in range(6): hd.box(0.0012, th * 0.7, 0.0012, M['plasticGrey'], hx + 0.012 + k * 0.006, hy, 0.0068)
        hd.cyl(0.0016, th + 0.002, M['steel'], hx, hy, 0.003, axis='y', seg=8)
        # rack copies show the drive fronts behind the see-through bezel
        if FULL:
            ext.box(CW - 0.003, RH - 0.002, 0.003, M['plastic'], x0, y0, -0.0015)
            ext.plate(CW - 0.03, RH - 0.006, M['carrierHex'], x0 - 0.008, y0 + 0.001, 0.0002)
            ext.box(L, th, 0.005, M['plastic'], hx + L / 2 + 0.002, hy, 0.004)
            ext.box(0.012, th, 0.004, M['orange'], x0 + CW / 2 - 0.013, hy, 0.003)
if not FULL: ext.box(0.4064, H - 0.008, 0.003, M['plastic'], 0, H / 2, -0.0015)

# CPU heatsinks: copper base, fins, heat pipes, captive screws with blue heads
hsH = max(0.018, H - 0.024)
for ci, cx in enumerate(CPUX):
    hs = Node(f'CPU {ci + 1} heatsink', (cx, 0.0105, CZ), role='part', part=f'CPU {ci + 1} heatsink')
    hs.box(0.08, 0.004, 0.09, M['copper'], cx, 0.0125, CZ, bevel=0.0006)
    if FULL:
        for f in range(26): hs.box(0.0006, hsH, 0.088, M['fin'], cx - 0.039 + f * 0.0031, 0.0145 + hsH / 2, CZ)
        for pp in range(3):
            z = CZ - 0.025 + pp * 0.025
            hs.tube([(cx - 0.041, 0.017, z), (cx - 0.045, 0.03, z), (cx - 0.041, 0.0145 + hsH - 0.006, z), (cx + 0.041, 0.0145 + hsH - 0.006, z)], 0.0028, M['copper'])
    else:
        hs.box(0.08, hsH, 0.088, M['fin'], cx, 0.0145 + hsH / 2, CZ)
        hs.plate(0.078, hsH - 0.004, M['perf'], cx, 0.0145 + hsH / 2, CZ + 0.0442, rep=(8, 2))
    for sx in (-1, 1):
        for sz in (-1, 1):
            hs.cyl(0.0035, hsH + 0.006, M['silver'], cx + sx * 0.036, 0.0145 + (hsH + 0.006) / 2, CZ + sz * 0.041, axis='y', seg=10 if FULL else 6)
            hs.cyl(0.0045, 0.002, M['blue'], cx + sx * 0.036, 0.0145 + hsH + 0.007, CZ + sz * 0.041, axis='y', seg=10 if FULL else 6)

# memory modules: PCB, gold edge, chips on both sides
dH = min(0.031, H - 0.014)
for ci, cx in enumerate(CPUX):
    for side in (-1, 1):
        for i in range(6):
            x = cx + side * (0.056 + i * 0.0085)
            name = f"DIMM {'B' if ci else 'A'}{i + 1 if side < 0 else i + 7}"
            dm = Node(name, (x, 0.0075, CZ), role='part', part=name)
            dm.box(0.0012, dH, 0.1335, M['pcbPlain'], x, 0.0075 + dH / 2, CZ)
            dm.box(0.0014, 0.003, 0.128, M['gold'], x, 0.009, CZ)
            if FULL:
                for sd in (-1, 1):
                    for k in range(9): dm.box(0.001, min(0.01, dH * 0.4), 0.011, M['chip'], x + sd * 0.0011, 0.0075 + dH * 0.55, CZ - 0.058 + k * 0.0145)
            else:
                for sd in (-1, 1): dm.box(0.0008, min(0.01, dH * 0.4), 0.128, M['chip'], x + sd * 0.0011, 0.0075 + dH * 0.55, CZ)

# hot-swap fans: housing with round opening, guard, rotor (spins), orange pull tab, connector
for i in range(NF):
    fx = -((NF - 1) * (FW + 0.004)) / 2 + i * (FW + 0.004); fy = 0.004 + FH / 2
    fn = Node(f'Fan {i + 1}', (fx, fy, FZ), role='part', part=f'Fan {i + 1}')
    R0 = min(FW, FH) * 0.46
    for s in (-1, 1):
        fn.box(FW, 0.004, 0.04, M['fanHousing'], fx, fy + s * (FH / 2 - 0.002), FZ, bevel=0.0006)
        fn.box(0.004, FH, 0.04, M['fanHousing'], fx + s * (FW / 2 - 0.002), fy, FZ, bevel=0.0006)
    for zz in (0.018, -0.018): fn.ring(math.hypot(FW, FH) / 2 * 0.98, R0, 0.004, M['fanHousing'], fx, fy, FZ + zz)
    fn.ring(R0 * 0.98, R0 * 0.9, 0.0012, M['silver'], fx, fy, FZ + 0.0205)
    fn.ring(R0 * 0.55, R0 * 0.5, 0.0012, M['silver'], fx, fy, FZ + 0.0205)
    for a in (0, math.pi / 2): fn.box(R0 * 1.8, 0.0012, 0.0012, M['silver'], fx, fy, FZ + 0.0205, rot=('Y', a))
    fn.cyl(R0 * 0.32, 0.03, M['fanHousing'], fx, fy, FZ - 0.004, axis='z')          # motor hub / struts
    fn.box(0.018, 0.005, 0.012, M['orange'], fx, fy + FH / 2 + 0.0025, FZ, bevel=0.001)
    fn.box(0.014, 0.004, 0.006, M['conn'], fx, fy - FH / 2 + 0.002, FZ - 0.022)
    rt = Node(f'Fan {i + 1} rotor', (fx, fy, FZ + 0.016), parent=fn, role='sub', part=f'Fan {i + 1}', key='rotor')
    rt.cyl(R0 * 0.3, 0.012, M['blade'], fx, fy, FZ + 0.012, axis='z')
    nb = 7 if FULL else 5
    for k in range(nb):
        a = 2 * math.pi * k / nb
        L = R0 * 0.62
        bx, by = fx + math.cos(a) * (R0 * 0.3 + L / 2), fy + math.sin(a) * (R0 * 0.3 + L / 2)
        # a twisted blade: a thin box rotated about the radius, then about the fan axis
        c = rt.to_local((bx, by, FZ + 0.013))
        Rm = Matrix.Rotation(-a, 4, 'Y') @ Matrix.Rotation(0.55, 4, 'X')
        res = bmesh.ops.create_cube(rt.bm, size=1, matrix=Matrix.Translation(c) @ Rm @ Matrix.Diagonal((L, 0.0016, 0.012, 1)))
        rt._finish({f for v in res['verts'] for f in v.link_faces}, M['blade'])

# air shroud over CPUs and memory
shH, shZ = H - 0.004, 0.22
sh = Node('Air shroud', (0, 0.002, CZ), role='part', part='Air shroud')
sh.box(0.428, 0.002, shZ, M['shroud'], 0, 0.002 + shH - 0.001, CZ, bevel=0.0006)
for s in (-1, 1): sh.box(0.002, shH - 0.004, shZ, M['shroud'], s * 0.213, 0.002 + (shH - 0.004) / 2, CZ)
sh.box(0.002, shH - 0.004, shZ, M['shroud'], 0, 0.002 + (shH - 0.004) / 2, CZ)
sh.box(0.428, 0.002, 0.04, M['shroud'], 0, 0.002 + shH - 0.012, CZ + shZ / 2 + 0.016, rot=('X', 0.45))
sh.plate(0.07, 0.035, M['shroudLabel'], 0.1, 0.002 + shH + 0.0003, CZ + 0.02, facing='up')
for s in (-1, 1): sh.box(0.02, 0.004, 0.012, M['blue'], s * 0.18, 0.002 + shH + 0.002, CZ - shZ / 2 + 0.01, bevel=0.001)
if FULL:
    for k in range(5): sh.box(0.42, 0.0012, 0.003, M['plasticGrey'], 0, 0.002 + shH + 0.0006, CZ - 0.08 + k * 0.035)   # moulded ribs

# PCIe risers with a card each (above the PSUs)
rh2 = H - PSUH - 0.012
for i, rxp in enumerate((-0.168, 0.168)):
    ry, rzc = PSUH + 0.006, -D + 0.12
    rs = Node(f'Riser {i + 1}', (rxp, ry, rzc), role='part', part=f'Riser {i + 1}')
    rs.box(0.088, 0.0015, 0.22, M['chassis'], rxp, ry, rzc)
    rs.box(0.0015, rh2, 0.22, M['chassis'], rxp + (0.043 if i else -0.043), ry + rh2 / 2, rzc)
    rs.box(0.07, 0.0016, 0.17, M['pcbPlain'], rxp, ry + rh2 * 0.55, rzc + 0.01)
    rs.box(0.03, 0.007, 0.03, M['fin'], rxp + 0.005, ry + rh2 * 0.55 + 0.0045, rzc + 0.03, bevel=0.0005)
    for k in range(3): rs.box(0.012, 0.0015, 0.012, M['chip'], rxp - 0.025, ry + rh2 * 0.55 + 0.0015, rzc - 0.03 + k * 0.025)
    rs.box(0.08, rh2 - 0.004, 0.0015, M['steel'], rxp, ry + rh2 / 2, rzc - 0.111)
    rs.plate(0.07, rh2 - 0.01, M['perf'], rxp, ry + rh2 / 2, rzc - 0.1122, facing='rear', rep=(2, 1))
    for k in range(2): rj45(rs, rxp - 0.02 + k * 0.02, ry + rh2 * 0.55, rzc - 0.116)
    rs.box(0.018, 0.004, 0.02, M['blue'], rxp, ry + rh2 + 0.002, rzc + 0.08, bevel=0.001)
    ext.box(0.08, rh2 - 0.004, 0.0015, M['steel'], rxp, ry + rh2 / 2, rzc - 0.111)      # slot cover seen from the hot aisle
    ext.plate(0.07, rh2 - 0.01, M['perf'], rxp, ry + rh2 / 2, rzc - 0.1122, facing='rear', rep=(2, 1))
    for k in range(2): rj45(ext, rxp - 0.02 + k * 0.02, ry + rh2 * 0.55, rzc - 0.116)

# hot-swap power supplies: body, hex grille, handle loop, orange release, C13 inlet (rear face at z = -D - 0.0055)
def psu_face(o, px, py):
    zr = -D + 0.12 - 0.1255
    o.box(0.086, PSUH, 0.002, M['chassisDark'], px, py, zr)
    o.plate(0.05, PSUH - 0.006, M['psuHex'], px - 0.012, py, zr - 0.0012, facing='rear')
    for hx2 in (0.016, 0.036): o.box(0.005, PSUH * 0.8, 0.02, M['chassisDark'], px + hx2, py, zr - 0.0095, bevel=0.0008)
    o.box(0.025, 0.006, 0.006, M['chassisDark'], px + 0.026, py + PSUH * 0.4, zr - 0.0195, bevel=0.001)
    o.box(0.008, 0.012, 0.01, M['orange'], px + 0.026, py - PSUH * 0.25, zr - 0.0055, bevel=0.0008)
    o.box(0.019, 0.013, 0.006, M['port'], px - 0.028, py + PSUH * 0.15, zr - 0.0025, bevel=0.0006)       # C13/C14 inlet
    o.box(0.015, 0.009, 0.002, M['portInside'], px - 0.028, py + PSUH * 0.15, zr - 0.005)
    for k in (-1, 0, 1): o.box(0.0012, 0.004, 0.002, M['silver'], px - 0.028 + k * 0.004, py + PSUH * 0.15 + (0.0015 if k == 0 else 0), zr - 0.0055)
for i, px in enumerate((-0.168, 0.168)):
    py, pz = PSUH / 2 + 0.003, -D + 0.12
    ps = Node(f'PSU {i + 1}', (px, py, pz), role='part', part=f'PSU {i + 1}')
    ps.box(0.086, PSUH, 0.25, M['chassis'], px, py, pz, bevel=0.0006)
    psu_face(ps, px, py); psu_face(ext, px, py)

# front bezel: curved hex grille between grey end caps, blank badge plate, lock
bz = Node('Front bezel', (0, H / 2, 0.014), role='part', part='Front bezel')
BW, BH = 0.41, H - 0.006
if FULL:
    n = 24; bow = 0.004
    zs = [0.014 + bow * math.sin(math.pi * k / n) for k in range(n + 1)]
    xs = [-0.17 + 0.34 * k / n for k in range(n + 1)]
    for k in range(n):                       # curved grille in strips, each with its slice of the texture
        u0, u1 = k / n, (k + 1) / n
        bz.quad([(xs[k], H / 2 - BH / 2 + 0.003, zs[k] + 0.006), (xs[k + 1], H / 2 - BH / 2 + 0.003, zs[k + 1] + 0.006),
                 (xs[k + 1], H / 2 + BH / 2 - 0.003, zs[k + 1] + 0.006), (xs[k], H / 2 + BH / 2 - 0.003, zs[k] + 0.006)], M['bezelHex'], ((u0, 0), (u1, 0), (u1, 1), (u0, 1)))
        bz.quad([(xs[k], H / 2 - BH / 2 + 0.003, zs[k] + 0.0058), (xs[k], H / 2 + BH / 2 - 0.003, zs[k] + 0.0058),
                 (xs[k + 1], H / 2 + BH / 2 - 0.003, zs[k + 1] + 0.0058), (xs[k + 1], H / 2 - BH / 2 + 0.003, zs[k + 1] + 0.0058)], M['bezelHex'], ((u0, 0), (u0, 1), (u1, 1), (u1, 0)))
        for yy in (H / 2 - BH / 2 + 0.0015, H / 2 + BH / 2 - 0.0015):       # top and bottom frame
            bz.box(0.34 / n + 0.0002, 0.003, 0.012, M['bezelFrame'], (xs[k] + xs[k + 1]) / 2, yy, (zs[k] + zs[k + 1]) / 2)
else:
    bz.box(0.34, BH, 0.004, M['bezelFrame'], 0, H / 2, 0.012)
    bz.plate(0.34, BH - 0.006, M['bezelHex'], 0, H / 2, 0.0142)
for s in (-1, 1):                            # end caps
    bz.box(0.035, BH, 0.012, M['bezelEnd'], s * (BW / 2 - 0.0175), H / 2, 0.014, bevel=0.002)
bz.plate(0.06, 0.018, M['badge'], 0.0, H / 2 + 0.012, 0.02 + (0.004 if FULL else 0) + 0.0003)   # blank badge plate
bz.cyl(0.005, 0.008, M['silver'], 0.19, H / 2, 0.019, axis='z')                                  # lock
bz.box(0.0012, 0.005, 0.001, M['portInside'], 0.19, H / 2, 0.0232)
bz.box(0.004, BH * 0.7, 0.004, M['plastic'], -BW / 2 + 0.002, H / 2, 0.008)                      # hinge tab

# top cover: plate with front lip, rear perforated strip, blue latch (opens)
lid = Node('Top cover', (0, H - 0.00075, -D / 2), role='part', part='Top cover')
lid.box(W + 0.002, 0.0015, D, M['lid'], 0, H - 0.00075, -D / 2, bevel=0.0004)
lid.box(W + 0.002, 0.012, 0.0015, M['lid'], 0, H - 0.0068, -0.001)
for s in (-1, 1): lid.box(0.002, 0.012, D, M['lid'], s * (W / 2 + 0.002), H - 0.006, -D / 2)
lid.plate(0.3, 0.12, M['perf'], 0, H + 0.0002, -D + 0.08, facing='up', rep=(6, 2))
if FULL:
    for k in range(3): lid.box(W - 0.04, 0.0006, 0.004, M['steel'], 0, H + 0.0001, -0.25 - k * 0.1)   # stiffening ribs
# latch pivot: the viewer puts it at (-0.11, 0.001, D/2 - 0.09) inside the cover, i.e. 0.09 m back from the front
lt = Node('Top cover latch', (-0.11, H - 0.00075 + 0.001, -0.09), parent=lid, role='sub', part='Top cover', key='latch')
lt.box(0.07, 0.004, 0.026, M['blue'], -0.11, H - 0.00075 + 0.003, -0.09 - 0.013, bevel=0.0012)
lt.box(0.05, 0.0012, 0.006, M['plasticGrey'], -0.11, H - 0.00075 + 0.0052, -0.09 - 0.022)

# ---- objects, hierarchy, export ---------------------------------------------------------------------
objs = {n: n.to_object() for n in Node.ALL}
for n, ob in objs.items():
    if n.parent: ob.parent = objs[n.parent]
tris = 0
for ob in objs.values():
    if ob.type == 'MESH': tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
print(f'{LEVEL}: {len(objs)} nodes, {tris} triangles')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_yup=True, export_apply=True,
                          export_image_format='AUTO', export_materials='EXPORT')
print('wrote', OUT)
