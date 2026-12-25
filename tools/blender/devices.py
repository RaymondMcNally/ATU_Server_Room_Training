"""Every equipment model in the ATU Server Rooms viewer, built in Blender.

    python3 devices.py <device|all> <full|light> <out_dir> <tex_dir>

Shapes follow what the scan shows of the real racks and the usual layout of each kind of equipment. They are generic:
no logos, and nothing copied from a manufacturer. Positions match viewer/equipment.js, whose parts, lights, labels and
faults sit on top of these models. See kit.py for how nodes are tagged.
"""
import math, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, W, EAR, U, dev_h
import lab_layout as LL

# ------------------------------------------------------------------------------------------------ shared pieces
def lid(k, H, D, label='lidLabel', color='lid', vent=True):
    """Top cover with a front lip, side flanges, stiffening ribs, rear vents and a blue latch."""
    n = k.node('Top cover', (0, H - 0.00075, -D / 2), role='part', part='Top cover')
    n.box(W + 0.002, 0.0015, D, color, 0, H - 0.00075, -D / 2, bevel=0.0004)
    n.box(W + 0.002, 0.009 if H < 0.05 else 0.012, 0.0015, color, 0, H - (0.0053 if H < 0.05 else 0.0068), -0.001)
    for s in (-1, 1): n.box(0.002, 0.012, D, color, s * (W / 2 + 0.002), H - 0.006, -D / 2)
    if vent: n.plate(0.3, 0.1, 'perf', 0, H + 0.0002, -D + 0.07, 'up', (6, 2))
    if k.full:
        for i in range(3): n.box(W - 0.04, 0.0006, 0.004, 'steel', 0, H + 0.0001, -0.42 * D - i * 0.12 * D)
    if label: n.plate(0.12, 0.075, label, 0.1, H + 0.0004, -0.2 * D - 0.03, 'up')
    t = k.node('Top cover latch', (-0.11, H + 0.00025, -0.09), parent=n, role='sub', key='latch')
    t.box(0.07, 0.004, 0.026, 'blue', -0.11, H + 0.00225, -0.103, bevel=0.0012)
    t.box(0.05, 0.0012, 0.006, 'plasticGrey', -0.11, H + 0.00445, -0.112)
    return n

def body(o, H, D, top=False, color='chassis', rear=True):
    """Folded sheet-metal chassis: floor, sides, optional closed top and rear wall."""
    o.box(W, 0.0015, D, color, 0, 0.00075, -D / 2)
    for s in (-1, 1):
        o.box(0.0015, H - 0.002, D, color, s * W / 2, H / 2, -D / 2, bevel=0.0004)
        for zz in (-0.06, -D + 0.08): o.cyl(0.003, 0.003, 'steel', s * (W / 2 + 0.0015), H * 0.5, zz, axis='x', seg=8)
    if top: o.box(W + 0.001, 0.0015, D, color, 0, H - 0.00075, -D / 2, bevel=0.0004)
    if rear: o.box(W, H - 0.002, 0.0015, color, 0, H / 2, -D)

def front_plate(o, H, color, z=0.0, h=None, w=W - 0.002, y=None, t=0.004):
    o.box(w, h or H - 0.002, t, color, 0, y or H / 2, z - t / 2, bevel=0.0005)

def board(o, w, d, x, y, z, rep=(1, 1), chips=8, seed=3, blue=False):
    """Circuit board with a sprinkling of components. Removable modules are blue so they stand out from the main board."""
    o.box(w, 0.0016, d, 'pcbBlue' if blue else 'pcb', x, y, z)
    if blue:
        for s in (-1, 1): o.box(0.004, 0.003, d, 'steel', x + s * (w / 2 - 0.002), y + 0.001, z); o.box(w * 0.7, 0.0008, 0.003, 'gold', x, y + 0.0004, z - s * d * 0.46)
    else: o.plate(w - 0.002, d - 0.002, 'pcbTex', x, y + 0.0009, z, 'up', rep)
    r = seed * 7919
    for i in range(chips if o.full else chips // 3):
        r = (r * 1103515245 + 12345) & 0x7fffffff
        cx, cz = x + ((r % 1000) / 1000 - 0.5) * (w - 0.03), z + ((r // 1000 % 1000) / 1000 - 0.5) * (d - 0.03); t = r // 7 % 4
        if t == 0: o.box(0.012, 0.002, 0.012, 'chip', cx, y + 0.0018, cz)
        elif t == 1: o.cyl(0.0032, 0.009, 'cap', cx, y + 0.0053, cz, axis='y', seg=10 if o.full else 6); o.cyl(0.0032, 0.0005, 'capTop', cx, y + 0.0101, cz, axis='y', seg=10 if o.full else 6)
        elif t == 2: o.box(0.007, 0.006, 0.007, 'choke', cx, y + 0.0038, cz, bevel=0.0006)
        else: o.box(0.018, 0.005, 0.005, 'connWhite', cx, y + 0.0033, cz)

def finned(o, w, h, d, x, y, z, n, key='fin'):
    """Heatsink: base plate and fins (a solid block in the light version)."""
    if not o.full: o.box(w, h, d, key, x, y + h / 2, z); return
    o.box(w, h * 0.18, d, key, x, y + h * 0.09, z)
    for i in range(n): o.box(w / n * 0.35, h * 0.85, d, key, x - w / 2 + w * (i + 0.5) / n, y + h * 0.575, z)

def fan(k, name, x, y, z, fw, fh, blades=7):
    """Hot-swap fan module with a spinning rotor."""
    n = k.node(name, (x, y, z), role='part', part=name); r = min(fw, fh) * 0.46
    for s in (-1, 1):
        n.box(fw, 0.003, 0.04, 'fanHousing', x, y + s * (fh / 2 - 0.0015), z); n.box(0.003, fh, 0.04, 'fanHousing', x + s * (fw / 2 - 0.0015), y, z)
        if fw > fh * 1.25: n.box((fw - fh) / 2, fh, 0.034, 'fanHousing', x + s * (fw / 2 - (fw - fh) / 4), y, z)
    for zz in (0.018, -0.018): n.ring(min(fw, fh) * 0.5 * (1.3 if fw < fh * 1.25 else 1.02), r, 0.004, 'fanHousing', x, y, z + zz)
    n.ring(r * 0.98, r * 0.92, 0.0012, 'silver', x, y, z + 0.0205); n.ring(r * 0.55, r * 0.5, 0.0012, 'silver', x, y, z + 0.0205)
    for a in (0, math.pi / 2): n.box(r * 1.8, 0.0012, 0.0012, 'silver', x, y, z + 0.0205, rot=('Y', a))
    n.cyl(r * 0.32, 0.026, 'fanHousing', x, y, z - 0.004)
    n.box(0.018, 0.005, 0.012, 'orange', x, y + fh / 2 + 0.0025, z, bevel=0.001); n.box(0.014, 0.004, 0.006, 'conn', x, y - fh / 2 + 0.002, z - 0.022)
    t = k.node(name + ' rotor', (x, y, z + 0.016), parent=n, role='sub', key='rotor')
    t.cyl(r * 0.3, 0.008, 'blade', x, y, z + 0.013)
    from mathutils import Matrix
    import bmesh
    for i in range(blades if k.full else 5):
        a = 2 * math.pi * i / (blades if k.full else 5); L = r * 0.6; q = r * 0.3 + L / 2
        M = Matrix.Translation(t.loc((x + math.cos(a) * q, y + math.sin(a) * q, z + 0.013))) @ Matrix.Rotation(-a, 4, 'Y') @ Matrix.Rotation(0.55, 4, 'X') @ Matrix.Diagonal((L, 0.0016, 0.011, 1))
        t._prim(bmesh.ops.create_cube(t.bm, size=1, matrix=M)['verts'], 'blade', 0)
    return n

# ------------------------------------------------------------------------------------------------ rack servers (1U, 2U)
def server(k, units):
    H, D, two = dev_h(units), 0.72, units == 2; PH = 0.04 if two else 0.036
    CW, ROWS = 0.1016, 3 if two else 1; RH = (H - 0.008) / ROWS; CZ, CPUX = -0.36, (-0.1, 0.1)
    NF, FW, FH, FZ = (6, 0.066, 0.066, -0.212) if two else (8, 0.048, H - 0.012, -0.212)
    st, ex = k.node('Static', role='static', units=units), k.node('Exterior', role='exterior'); both = (st, ex)
    ex.box(W, 0.0015, D, 'chassis', 0, 0.00075, -D / 2); ex.box(W + 0.002, 0.0015, D, 'lid', 0, H - 0.00075, -D / 2); ex.plate(0.3, 0.38, 'perf', 0, H + 0.0002, -0.5, 'up', (6, 7))
    st.box(W, 0.0015, D, 'chassis', 0, 0.00075, -D / 2)
    lx, rx = -EAR + 0.012, EAR - 0.012; rz = -D - 0.0008
    for o in both:
        for s in (-1, 1): o.box(0.0015, H - 0.002, D, 'chassis', s * W / 2, H / 2, -D / 2, bevel=0.0004)
        for y in (0.0018, H - 0.0018): o.box(0.4064, 0.003, 0.012, 'chassisDark', 0, y, -0.004)
        o.ears(H, screws=None)
        for i in range(4): o.box(0.0065, 0.0048, 0.001, 'plasticGrey', lx, H - 0.01 - i * 0.0065, 0.0045)
        o.cyl(0.0045, 0.002, 'plasticGrey', lx, 0.012, 0.0045); o.box(0.018, 0.008, 0.001, 'plasticGrey', lx, 0.009, 0.0045)
        o.cyl(0.0068, 0.0015, 'plasticGrey', rx, H - 0.012, 0.0043)
        o.slot(0.012, 0.0045, rx, H * 0.45, 0.004); o.slot(0.007, 0.0028, rx, 0.03 if two else 0.008, 0.004)
        if two: o.box(0.017, 0.009, 0.004, 'vga', rx, 0.016, 0.004, bevel=0.0008)
        # rear panel: iDRAC, USB, VGA, serial, ID button, four network ports, vents
        o.box(0.25, PH + 0.004, 0.0015, 'chassis', 0, (PH + 0.004) / 2, -D)
        o.box(W, H - PH - 0.004, 0.0015, 'chassis', 0, PH + 0.004 + (H - PH - 0.004) / 2, -D)
        if two: o.plate(0.25, H - PH - 0.008, 'perf', 0, PH + 0.006 + (H - PH - 0.008) / 2, -D - 0.0009, 'rear', (5, 1))
        o.rj45(0.075, 0.016, rz - 0.002); o.box(0.0155, 0.0135, 0.002, 'port', 0.075, 0.016, rz - 0.0008)
        for i in range(2): o.slot(0.011, 0.0042, 0.098, 0.012 + i * 0.009, rz, -1)
        for y, c in ((0.034 if two else 0.0275, 'vga'), (0.016, 'serial')):
            o.box(0.031, 0.0095, 0.005, c, -0.088, y, rz - 0.0022, bevel=0.001)
            if k.full:
                for q in range(5): o.cyl(0.0006, 0.001, 'portInside', -0.096 + q * 0.004, y + 0.001, rz - 0.0051, seg=6)
        o.cyl(0.0055, 0.003, 'plasticGrey', 0.116, 0.036 if two else 0.03, rz)
        for i in range(4): o.rj45(-0.054 + i * 0.017, 0.018, rz - 0.002); o.box(0.0155, 0.0135, 0.002, 'port', -0.054 + i * 0.017, 0.018, rz - 0.0008)
    for s in (-1, 1): st.box(0.002, 0.012, 0.05, 'blue', s * (W / 2 + 0.001), H * 0.5, -0.3, bevel=0.0008)
    # backplane, drive cage, system board
    st.box(W - 0.006, H - 0.006, 0.003, 'pcb', 0, H / 2, -0.158)
    for r in range(ROWS):
        for c in range(4): st.box(0.03, 0.006, 0.004, 'conn', -2 * CW + CW * (c + 0.5) + 0.02, 0.004 + RH * (r + 0.5) - 0.004, -0.155)
    for x in (-0.08, 0.08, 0.16): st.box(0.028, 0.011, 0.012, 'connWhite', x, 0.02, -0.166)
    for c in range(5): st.box(0.0016, H - 0.008, 0.155, 'steel', -2 * CW + CW * c, H / 2, -0.08)
    zc = -0.17 - (D - 0.18) / 2
    st.box(W - 0.008, 0.0016, D - 0.18, 'pcb', 0, 0.0025, zc); st.plate(W - 0.01, D - 0.19, 'pcbTex', 0, 0.00335, zc, 'up', (1, 1.4))
    for s in (-1, 1): st.tube([(s * 0.08, 0.02, -0.172), (s * 0.19, 0.01, -0.2), (s * 0.205, 0.007, -0.32), (s * 0.2, 0.007, -0.47), (s * 0.04, 0.03, -0.53)], 0.0028, 'cable')
    st.tube([(0.16, 0.02, -0.172), (0.21, 0.012, -0.22), (0.212, 0.012, -0.45), (0.12, 0.012, -0.5)], 0.0035, 'cable')
    if k.full: st.tube([(0.165, 0.022, -0.172), (0.215, 0.015, -0.22), (0.216, 0.015, -0.45), (0.125, 0.015, -0.5)], 0.0018, 'cableRed')
    for cx in CPUX:
        for i in range(8): st.box(0.008, 0.008, 0.008, 'choke', cx - 0.035 + i * 0.01, 0.0075, CZ - 0.07, bevel=0.0006)
        for i in range(10):
            st.cyl(0.0032, 0.009, 'cap', cx - 0.04 + i * 0.009, 0.008, CZ - 0.085, axis='y', seg=10 if k.full else 6)
            st.cyl(0.0032, 0.0006, 'capTop', cx - 0.04 + i * 0.009, 0.0127, CZ - 0.085, axis='y', seg=10 if k.full else 6)
        st.box(0.092, 0.003, 0.1, 'socket', cx, 0.0045, CZ, bevel=0.0006); st.box(0.0765, 0.004, 0.056, 'cpu', cx, 0.008, CZ, bevel=0.0008)
        for sx in (-1, 1): st.box(0.004, 0.004, 0.1, 'steel', cx + sx * 0.048, 0.0065, CZ)
        for side in (-1, 1):
            for i in range(6): st.box(0.0036, 0.006, 0.138, 'conn', cx + side * (0.056 + i * 0.0085), 0.0063, CZ)
    finned(st, 0.035, 0.012, 0.035, -0.02, 0.0033, -0.48, 9)
    st.cyl(0.0102, 0.0032, 'battery', 0.07, 0.005, -0.48, axis='y', seg=24 if k.full else 12)
    for i in range(3): st.box(0.0025, 0.005, 0.005, 'conn', 0.1 + i * 0.004, 0.006, -0.47)
    if two:
        for s in (-1, 1):
            for q in range(2): st.box(0.0075, 0.011, 0.09, 'conn', s * (0.168 + (q - 0.5) * 0.03), 0.009, -0.56)
    st.box(0.1, 0.0016, 0.07, 'pcb', 0, 0.026 if two else 0.02, -0.56)                 # RAID controller
    finned(st, 0.035, 0.012, 0.035, -0.02, 0.027 if two else 0.021, -0.555, 8)
    st.box(0.03, 0.01, 0.02, 'battery', 0.03, 0.032 if two else 0.026, -0.56, bevel=0.001)
    for s in (-1, 1): st.box(0.02, 0.006, 0.01, 'connWhite', s * 0.04, 0.03 if two else 0.024, -0.53)
    st.box(0.11, 0.0016, 0.08, 'pcb', -0.01, 0.0095, -D + 0.05)
    for q in range(5): st.box(0.008, 0.002, 0.008, 'chip', -0.04 + q * 0.02, 0.0113, -D + 0.07)
    # fan cage
    fx = lambda i: -((NF - 1) * (FW + 0.004)) / 2 + i * (FW + 0.004)
    st.box(W - 0.006, 0.003, 0.046, 'chassis', 0, 0.004 + FH + 0.002, FZ, bevel=0.0005)
    for s in (-1, 1): st.box(0.012, 0.004, 0.02, 'blue', s * 0.2, 0.006 + FH + 0.0015, FZ, bevel=0.001)
    for i in range(NF + 1): st.box(0.002, FH, 0.044, 'plasticGrey', fx(0) - (FW + 0.004) / 2 + i * (FW + 0.004), 0.004 + FH / 2, FZ)
    # ---- moving parts
    pw = k.node('Power button', (rx, H - 0.012, 0.005), role='part', part='Power button')
    pw.cyl(0.0055, 0.004, 'plastic', rx, H - 0.012, 0.005)
    tx = -0.1942; tg = k.node('Information tag', (tx, 0.0022, -0.04), role='part', part='Information tag')
    tg.box(0.024, 0.0012, 0.08, 'connWhite', tx, 0.0022, -0.04, bevel=0.0003); tg.box(0.024, 0.004, 0.002, 'blue', tx, 0.0037, 0, bevel=0.0006)
    def carrier_front(o, x, y):
        o.box(CW - 0.003, RH - 0.002, 0.003, 'plastic', x, y, -0.0015, bevel=0.0005); o.plate(CW - 0.03, RH - 0.006, 'carrierHex', x - 0.008, y + 0.001, 0.0002)
        o.box(0.012, max(0.005, RH * 0.3), 0.004, 'orange', x + CW / 2 - 0.013, y - RH * 0.22, 0.003, bevel=0.0008)
    def handle(o, x, y):
        hx, hy, L, th = x - CW / 2 + 0.006, y - RH * 0.22, CW - 0.034, max(0.006, RH * 0.3)
        o.box(L, th, 0.005, 'plastic', hx + L / 2 + 0.002, hy, 0.004, bevel=0.0012)
        if k.full:
            for q in range(6): o.box(0.0012, th * 0.7, 0.0012, 'plasticGrey', hx + 0.012 + q * 0.006, hy, 0.0068)
    x0, y0 = -2 * CW + CW / 2, 0.004 + RH / 2
    d = k.node('Drive bay', (x0, y0, 0), role='part', part='Drive bay'); carrier_front(d, x0, y0)
    dh = min(0.0254, RH - 0.005)
    for s in (-1, 1): d.box(0.003, min(RH - 0.006, 0.026), 0.148, 'steel', x0 + s * (CW / 2 - 0.004), y0, -0.077)
    d.box(0.0915, dh, 0.146, 'hddBody', x0, y0, -0.078, bevel=0.0006); d.plate(0.07, 0.12, 'hddLabel', x0, y0 + dh / 2 + 0.0002, -0.08, 'up')
    d.box(0.03, 0.006, 0.004, 'conn', x0 + 0.02, y0 - 0.004, -0.153)
    hd = k.node('Drive bay handle', (x0 - CW / 2 + 0.006, y0 - RH * 0.22, 0.003), parent=d, role='sub', key='handle'); handle(hd, x0, y0)
    for r in range(ROWS):
        for c in range(4): x, y = -2 * CW + CW * (c + 0.5), 0.004 + RH * (r + 0.5); carrier_front(ex, x, y); handle(ex, x, y)
    hs, cx, sh = k.node('CPU heatsink', (CPUX[0], 0.0105, CZ), role='part', part='CPU heatsink'), CPUX[0], max(0.018, H - 0.024)
    hs.box(0.08, 0.004, 0.09, 'copper', cx, 0.0125, CZ, bevel=0.0006)
    if k.full:
        for f in range(26): hs.box(0.0006, sh, 0.088, 'fin', cx - 0.039 + f * 0.0031, 0.0145 + sh / 2, CZ)
        for q in range(3):
            z = CZ - 0.025 + q * 0.025; hs.tube([(cx - 0.041, 0.017, z), (cx - 0.045, 0.0145 + sh * 0.4, z), (cx - 0.041, 0.0145 + sh - 0.006, z), (cx + 0.041, 0.0145 + sh - 0.006, z)], 0.0028, 'copper')
    else: hs.box(0.08, sh, 0.088, 'fin', cx, 0.0145 + sh / 2, CZ); hs.plate(0.078, sh - 0.002, 'perf', cx, 0.0145 + sh / 2, CZ + 0.0442, rep=(8, 2))
    for sx in (-1, 1):
        for sz in (-1, 1):
            hs.cyl(0.0035, sh + 0.004, 'silver', cx + sx * 0.036, 0.0145 + (sh + 0.004) / 2, CZ + sz * 0.041, axis='y', seg=10 if k.full else 6)
            hs.cyl(0.0045, 0.002, 'blue', cx + sx * 0.036, 0.0145 + sh + 0.005, CZ + sz * 0.041, axis='y', seg=10 if k.full else 6)
    dH, x = min(0.031, H - 0.014), CPUX[0] - 0.056
    dm = k.node('DIMM', (x, 0.0075, CZ), role='part', part='DIMM'); dm.box(0.0012, dH, 0.1335, 'pcb', x, 0.0075 + dH / 2, CZ); dm.box(0.0014, 0.003, 0.128, 'gold', x, 0.009, CZ)
    for s in (-1, 1):
        if k.full:
            for q in range(9): dm.box(0.001, dH * 0.33, 0.011, 'chip', x + s * 0.0011, 0.0075 + dH * 0.55, CZ - 0.058 + q * 0.0145)
        else: dm.box(0.0008, dH * 0.33, 0.128, 'chip', x + s * 0.0011, 0.0075 + dH * 0.55, CZ)
    for i, ez in enumerate((-1, 1)):
        c = k.node(f'DIMM clip {i}', (0, 0, 0), role='clip', idx=i); c.box(0.0036, 0.01, 0.004, 'connWhite', 0, 0.005, 0, bevel=0.0005)
    fan(k, 'Fan', fx(0), 0.004 + FH / 2, FZ, FW, FH)
    sH, sZ = H - 0.004, 0.22; a = k.node('Air shroud', (0, 0.002, CZ), role='part', part='Air shroud')
    a.box(0.428, 0.002, sZ, 'shroud', 0, 0.001 + sH, CZ, bevel=0.0006)
    for x in (-0.213, 0, 0.213): a.box(0.002, sH - 0.004, sZ, 'shroud', x, 0.002 + (sH - 0.004) / 2, CZ)
    a.box(0.428, 0.002, 0.04, 'shroud', 0, sH - 0.01, CZ + sZ / 2 + 0.016, rot=('X', 0.45)); a.plate(0.07, 0.035, 'shroudLabel', 0.1, 0.0023 + sH, CZ + 0.02, 'up')
    for s in (-1, 1): a.box(0.02, 0.002, 0.012, 'blue', s * 0.18, 0.003 + sH, CZ - sZ / 2 + 0.01, bevel=0.0006)
    if k.full:
        for q in range(5): a.box(0.42, 0.0008, 0.003, 'plasticGrey', 0, 0.0024 + sH, CZ - 0.08 + q * 0.035)
    if two:
        rh = H - PH - 0.012
        for i, x in enumerate((-0.168, 0.168)):
            y, z = PH + 0.006, -D + 0.12; r = k.node(f'Riser {i + 1}', (x, y, z), role='part', part=f'Riser {i + 1}')
            r.box(0.088, 0.0015, 0.22, 'chassis', x, y, z); r.box(0.0015, rh, 0.22, 'chassis', x + (0.043 if i else -0.043), y + rh / 2, z)
            board(r, 0.07, 0.17, x, y + rh * 0.45, z + 0.01, (0.3, 0.7), 6, 5 + i); finned(r, 0.03, 0.009, 0.03, x + 0.005, y + rh * 0.45 + 0.001, z + 0.03, 8)
            r.box(0.018, 0.004, 0.02, 'blue', x, y + rh + 0.002, z + 0.08, bevel=0.001)
            for o in (r, ex):
                o.box(0.08, rh - 0.004, 0.0015, 'steel', x, y + rh / 2, z - 0.111); o.plate(0.028, rh - 0.01, 'perf', x + 0.022, y + rh / 2, z - 0.1122, 'rear', (1, 1))
                for q in range(2): o.box(0.0155, 0.0135, 0.002, 'port', x - 0.026 + q * 0.018, y + rh * 0.5, z - 0.1125); o.rj45(x - 0.026 + q * 0.018, y + rh * 0.5, z - 0.1137)
    px, py, pz = -0.168, PH / 2 + 0.003, -D + 0.12; p = k.node('PSU', (px, py, pz), role='part', part='PSU')
    p.box(0.086, PH, 0.25, 'chassis', px, py, pz, bevel=0.0006); p.psu_face(px, py, pz - 0.1255, PH)
    for x in (-0.168, 0.168): ex.psu_face(x, py, pz - 0.1255, PH)
    # ---- front bezels: curved hex grille (dell), flat slats (hpe), open frame that shows the drives (generic)
    BW, BH, y = 0.41, H - 0.006, H / 2
    b = k.node('Front bezel dell', (0, y, 0.014), role='part', part='Front bezel', variant='dell', bow=0.004)
    n = 24 if k.full else 8; xs = [-0.17 + 0.34 * i / n for i in range(n + 1)]; zs = [0.02 + 0.004 * math.sin(math.pi * i / n) for i in range(n + 1)]; tv = 1 if two else 0.45
    for i in range(n):
        lo, hi, u0, u1 = y - BH / 2 + 0.003, y + BH / 2 - 0.003, i / n, (i + 1) / n
        b.face([(xs[i], lo, zs[i]), (xs[i + 1], lo, zs[i + 1]), (xs[i + 1], hi, zs[i + 1]), (xs[i], hi, zs[i])], 'bezelHex', ((u0, 0), (u1, 0), (u1, tv), (u0, tv)))
        for yy in (y - BH / 2 + 0.0015, y + BH / 2 - 0.0015): b.box(0.34 / n + 0.0002, 0.003, 0.012, 'bezelFrame', (xs[i] + xs[i + 1]) / 2, yy, (zs[i] + zs[i + 1]) / 2 - 0.006)
    b.plate(0.06, 0.018 if two else 0.014, 'badge', 0, y + (0.012 if two else 0.004), 0.0243)
    q = k.node('Front bezel hpe', (0, y, 0.014), role='part', part='Front bezel', variant='hpe', bow=0)
    q.box(0.345, 0.003, 0.012, 'bezelFrame', 0, y - BH / 2 + 0.0015, 0.014); q.box(0.345, 0.003, 0.012, 'bezelFrame', 0, y + BH / 2 - 0.0015, 0.014); q.box(0.345, BH - 0.004, 0.003, 'bezelFrame', 0, y, 0.0125)
    m = 9 if two else 4
    for i in range(m): q.box(0.34, (BH - 0.008) / m * 0.5, 0.004, 'plasticGrey', 0, y - BH / 2 + 0.004 + (BH - 0.008) * (i + 0.5) / m, 0.016, bevel=0.0008)
    q.box(0.066, min(0.02, BH - 0.01), 0.0065, 'bezelFrame', 0.03, y, 0.0165, bevel=0.0012); q.plate(0.056, min(0.014, BH - 0.014), 'badge', 0.03, y, 0.0199)
    q.box(0.09, 0.02, 0.0055, 'bezelFrame', -0.15, y, 0.0168)                          # flat seat for the hostname label
    g = k.node('Front bezel generic', (0, y, 0.014), role='part', part='Front bezel', variant='generic', bow=0)
    for yy in (y - BH / 2 + 0.002, y + BH / 2 - 0.002): g.box(0.345, 0.004, 0.012, 'bezelFrame', 0, yy, 0.014, bevel=0.0008)
    for x in (-0.05, 0.05) if two else (0.0,): g.box(0.006, BH, 0.008, 'bezelFrame', x, y, 0.014, bevel=0.0008)
    if two: g.box(0.345, 0.004, 0.008, 'bezelFrame', 0, y, 0.014, bevel=0.0008)
    g.box(0.09, 0.02, 0.006, 'bezelFrame', -0.15, y, 0.0168); g.plate(0.05, 0.012, 'badge', 0.13, y, 0.0205); g.box(0.054, 0.015, 0.006, 'bezelFrame', 0.13, y, 0.0172)
    for o in (b, q, g):
        for s in (-1, 1): o.box(0.035, BH, 0.012, 'bezelEnd', s * (BW / 2 - 0.0175), y, 0.014, bevel=0.002)
        o.cyl(0.005, 0.008, 'silver', 0.19, y, 0.019); o.box(0.0012, 0.005, 0.001, 'portInside', 0.19, y, 0.0232)
    lid(k, H, D, None)

# ------------------------------------------------------------------------------------------------ network switches (24, 48 ports)
def switch(k):
    H, D = dev_h(1), 0.3
    for ports in (24, 48):
        o = k.node(f'Static {ports}', role='static', variant=str(ports), units=1); body(o, H, D, top=True, rear=False, color='chassisDark'); o.ears(H, 'earLight')
        cols, z = ports // 2, 0.003; x = lambda c: -0.205 + c * 0.0134 + (c // 6) * 0.006 + 0.0067
        x1 = x(cols - 1) + 0.0067; hp = 0.0144
        # front plate in pieces round the port blocks, then the sockets themselves
        o.box(W - 0.002, H / 2 - hp - 0.001, 0.003, 'case', 0, (H / 2 - hp + 0.001) / 2, 0.0015); o.box(W - 0.002, H / 2 - hp - 0.001, 0.003, 'case', 0, H - (H / 2 - hp + 0.001) / 2, 0.0015)
        o.box(W / 2 - 0.001 + x1, 0.002, 0.001, 'case', (-W / 2 + 0.001 + x1) / 2, H / 2, -0.012)
        o.box(W / 2 - 0.001 - 0.205, 2 * hp, 0.003, 'case', -(W / 2 - 0.001 + 0.205) / 2, H / 2, 0.0015); o.box(W / 2 - 0.001 - x1, 2 * hp, 0.003, 'case', (W / 2 - 0.001 + x1) / 2, H / 2, 0.0015)
        for c in range(cols):
            for r in (0, 1): o.jack(x(c), H / 2 + (0.0072 if r == 0 else -0.0072), z, 0.0134, hp, 1, 1 if r == 0 else -1)
            if c % 6 == 5 and c < cols - 1: o.box(0.006, 2 * hp, 0.003, 'case', x(c) + 0.0097, H / 2, 0.0015)
        for i in range(4): o.slot(0.0118, 0.0092, 0.1475 + i * 0.0142, H / 2 - 0.0055, z, 1, 'silver', depth=0.03)    # SFP uplinks
        o.box(0.056, 0.0012, 0.0004, 'lightGrey', 0.169, H / 2 + 0.003, z + 0.0002)
        o.box(0.014, 0.026, 0.0008, 'bezelFrame', 0.2, H / 2, z + 0.0004); o.cyl(0.0028, 0.002, 'plasticLight', 0.2, H / 2 - 0.007, z + 0.001)
        if ports == 24: o.plate(0.13, 0.024, 'perfDark', 0.045, H / 2, z + 0.0002, rep=(4, 0.8)); o.plate(0.05, 0.012, 'badge', 0.045, H / 2, z + 0.0006)
        for s in (-1, 1): o.plate(0.14, H * 0.5, 'perfDark', s * (W / 2 + 0.0011), H / 2, -0.15, 'right' if s > 0 else 'left', (4, 0.6))
        o.plate(0.26, 0.06, 'perfDark', -0.04, H + 0.0002, -D + 0.05, 'up', (6, 1.4))
        # rear: supply bay, two fans, console, USB, stacking ports
        hb, px, r = H - 0.008, 0.16, -D; pw = 0.088
        o.box(W / 2 + px - pw / 2, H - 0.002, 0.0015, 'chassisDark', (px - pw / 2 - W / 2) / 2, H / 2, r); o.box(W / 2 - px - pw / 2, H - 0.002, 0.0015, 'chassisDark', (px + pw / 2 + W / 2) / 2, H / 2, r)
        o.box(pw, H - hb - 0.004, 0.0015, 'chassisDark', px, H - (H - hb - 0.004) / 2 - 0.001, r)
        o.cup([(-pw / 2, -hb / 2), (pw / 2, -hb / 2), (pw / 2, hb / 2), (-pw / 2, hb / 2)], px, hb / 2 + 0.003, r, 0.252, 'chassisBlack', -1)
        for i in range(2): o.fan_grille(0.0165, 0.075 - i * 0.042, H / 2, r - 0.0008)
        o.box(0.0155, 0.0135, 0.002, 'plasticLight', -0.18, H / 2, r - 0.0012); o.rj45(-0.18, H / 2, r - 0.0024); o.slot(0.011, 0.0045, -0.155, H / 2, r - 0.0008, -1)
        for i in range(2): o.slot(0.022, 0.008, -0.115 + i * 0.03, H / 2, r - 0.0008, -1, 'silver', depth=0.02)
    hb = H - 0.008; p = k.node('PSU', (0.16, hb / 2 + 0.003, -D + 0.12), role='part', part='PSU')
    p.box(0.086, hb, 0.25, 'chassis', 0.16, hb / 2 + 0.003, -D + 0.12, bevel=0.0006); p.psu_face(0.16, hb / 2 + 0.003, -D - 0.0055, hb)

# ------------------------------------------------------------------------------------------------ patch panel (24 ports)
def patch(k):
    H = dev_h(1); o = k.node('Static', role='static', units=1); o.ears(H, 'ear'); y, ch, z = H * 0.42, 0.0165, 0.003
    x = lambda i: -0.2 + i * 0.0148 + (i // 6) * 0.006 + 0.0074
    o.box(W - 0.002, y - ch / 2 - 0.001, 0.003, 'chassisBlack', 0, (y - ch / 2 + 0.001) / 2, 0.0015); top = H - 0.001 - (y + ch / 2)
    o.box(W - 0.002, top, 0.003, 'chassisBlack', 0, y + ch / 2 + top / 2, 0.0015)
    x1 = x(23) + 0.0074
    o.box(W / 2 - 0.201, ch, 0.003, 'chassisBlack', -(W / 2 - 0.001 + 0.2) / 2, y, 0.0015); o.box(W / 2 - 0.001 - x1, ch, 0.003, 'chassisBlack', (W / 2 - 0.001 + x1) / 2, y, 0.0015)
    for i in range(24):
        o.jack(x(i), y, z, 0.0148, ch, 1, -1, 'plasticGrey', depth=0.012)
        if i % 6 == 5 and i < 23: o.box(0.006, ch, 0.003, 'chassisBlack', x(i) + 0.0104, y, 0.0015)
        # punch-down blocks behind each socket, with a pair of cables tied to the support bar
        o.box(0.0135, 0.021, 0.022, 'plasticGrey', x(i), H / 2, -0.022); o.box(0.011, 0.006, 0.01, 'connWhite', x(i), H / 2 + 0.012, -0.03)
        if k.full: o.tube([(x(i), H / 2 + 0.008, -0.034), (x(i), H / 2 + 0.004, -0.06), (x(i) * 0.98, 0.016, -0.09), (x(i) * 0.96, 0.012, -0.115)], 0.0025, 'blue' if i % 6 else 'grey', seg=6, sub=3)
    if not k.full: o.box(0.38, 0.006, 0.07, 'blue', 0, 0.014, -0.075)
    for s in (-1, 1): o.box(0.002, H * 0.6, 0.1, 'chassisBlack', s * (W / 2 - 0.004), H / 2, -0.05)
    o.box(W - 0.01, 0.0035, 0.012, 'chassisBlack', 0, 0.0085, -0.1)
    for i in range(4): o.box(0.003, 0.011, 0.014, 'connWhite', -0.15 + i * 0.1, 0.012, -0.1)
    o.box(0.03, 0.004, 0.0004, 'lightGrey', 0.198, H - 0.006, 0.0032)

# ------------------------------------------------------------------------------------------------ UPS and battery pack
def ups_common(k, units, pack):
    H, D = dev_h(units), 0.62; o = k.node('Static', role='static', units=units)
    body(o, H, D, top=True, color='chassisBlack', rear=False); o.ears(H, 'ear', screws='right')
    o.box(W - 0.004, H - 0.004, 0.0015, 'chassisDark', 0, H / 2, -0.385); o.box(0.003, H - 0.006, 0.38, 'chassisDark', 0, H / 2, -0.195)
    for s in (-1, 1): o.box(0.03, 0.02, 0.01, 'yellow', s * 0.1, H * 0.35, -0.379, bevel=0.001)            # battery connectors at the back of each bay
    o.box(0.0135, 0.0095, 0.002, 'plasticGrey', EAR - 0.012, H - 0.012, 0.0042)
    r = -D; o.box(W, H - 0.002, 0.0015, 'chassisBlack', 0, H / 2, r)
    if pack:
        o.box(0.05, 0.03, 0.02, 'grey', -0.13, 0.04, r - 0.008, bevel=0.002)
        for s in (-1, 1): o.slot(0.016, 0.016, -0.13 + s * 0.012, 0.04, r - 0.018, -1, 'red' if s > 0 else 'plastic', depth=0.008)
        o.box(0.03, 0.014, 0.004, 'plasticGrey', 0.0, 0.035, r - 0.002); o.box(0.012, 0.008, 0.004, 'plastic', 0.0, 0.035, r - 0.005)
        for i in range(2): o.plate(0.12, 0.05, 'perfDark', -0.09 + i * 0.18, H - 0.05, r - 0.001, 'rear', (2, 1.5))
    else:
        for i in range(8):                                                                               # C13 outlets, C19, inlet, network card, fan
            o.slot(0.02, 0.013, -0.185 + (i % 4) * 0.028, 0.02 + (i // 4) * 0.021, r - 0.0008, -1, 'plasticGrey', depth=0.012)
            if k.full:
                for q in (-1, 0, 1): o.box(0.0012, 0.0045, 0.008, 'portInside', -0.185 + (i % 4) * 0.028 + q * 0.0055, 0.02 + (i // 4) * 0.021 + (0.002 if q == 0 else -0.001), r - 0.0015)
        o.slot(0.026, 0.018, -0.06, 0.03, r - 0.0008, -1, 'plasticGrey', depth=0.012); o.box(0.034, 0.026, 0.003, 'plasticGrey', -0.018, 0.026, r - 0.0015); o.slot(0.024, 0.016, -0.018, 0.026, r - 0.003, -1, 'plastic', depth=0.01)
        o.box(0.07, 0.032, 0.002, 'chassisDark', 0.06, 0.022, r - 0.001); o.box(0.0155, 0.0135, 0.002, 'port', 0.045, 0.022, r - 0.0025); o.rj45(0.045, 0.022, r - 0.0037)
        for q in (0.03, 0.09): o.screw(q, 0.022, r - 0.002, 0.003, 's' if False else 'silver', -1)
        o.fan_grille(0.032, 0.16, H / 2, r - 0.0008); o.plate(0.2, 0.024, 'perfDark', -0.04, H - 0.017, r - 0.001, 'rear', (5, 0.8))
        o.cyl(0.004, 0.006, 'red', 0.106, 0.018, r - 0.003); o.slot(0.011, 0.0045, 0.075, 0.022, r - 0.002, -1)
    bh, x = H - 0.014, -0.1; b = k.node('Battery', (x, H / 2, -0.004), role='part', part='Battery')
    b.box(0.19, bh, 0.36, 'case', x, H / 2, -0.184, bevel=0.0015); b.box(0.182, bh - 0.008, 0.002, 'plasticGrey', x, H / 2, -0.0035, bevel=0.0006)
    hy = H - 0.018 if not pack else H * 0.68                                                              # pull handle: a real loop
    for s in (-1, 1): b.box(0.006, 0.01, 0.014, 'steel', x + s * 0.034, hy, 0.003, bevel=0.0008)
    b.box(0.074, 0.007, 0.006, 'steel', x, hy, 0.012, bevel=0.0015)
    b.plate(0.09, 0.045 if not pack else 0.06, 'battLabel', x - 0.02, H / 2 - (0.012 if not pack else 0.025), -0.0022)
    b.box(0.028, 0.018, 0.012, 'yellow', x + 0.066, H * 0.35, 0.002, bevel=0.0015); b.tube([(x + 0.066, H * 0.35, 0.006), (x + 0.082, H * 0.35 + 0.012, 0.009), (x + 0.086, H * 0.35 + 0.03, 0.0)], 0.0022, 'red', seg=6)
    for s in (-1, 1): b.screw(x + s * 0.086, H - 0.013, -0.0025, 0.0028)
    return H, o

def bezel_block(k, name, H, color, **ex):
    n = k.node(name, (0, H / 2, 0.016), role='part', part='Front bezel', **ex); n.box(0.41, H - 0.004, 0.012, color, 0, H / 2, 0.015, bevel=0.0025)
    for s in (-1, 1): n.box(0.012, H * 0.35, 0.01, 'plasticGrey', s * 0.2, H / 2, 0.017, bevel=0.002)
    return n

def ups(k):
    H, _ = ups_common(k, 2, False); y = H / 2; f = 0.0212
    b = bezel_block(k, 'Front bezel apc', H, 'upsBlack', variant='apc')                                  # flat dark front, vents, display on the right
    b.box(0.19, H - 0.018, 0.0015, 'plastic', -0.03 + 0.005, y, f); n = 9 if k.full else 5
    for i in range(n): b.box(0.18, 0.0032, 0.003, 'plasticGrey', -0.025, y - (H - 0.03) / 2 + (H - 0.03) * i / (n - 1), f + 0.0012, bevel=0.0006)
    b.plate(0.05, 0.014, 'badge', -0.155, y + 0.018, f + 0.0002); b.box(0.092, 0.05, 0.002, 'plastic', 0.137, y + 0.0015, f + 0.0004, bevel=0.0006)
    c = bezel_block(k, 'Front bezel generic', H, 'upsBlack', variant='generic')                          # curved louvres across the left and middle, as in the scan
    c.box(0.265, H - 0.02, 0.002, 'upsSilver', -0.058, y, f + 0.0004, bevel=0.0008); m = 20 if k.full else 9
    for i in range(m):
        x = -0.115 + 0.18 * i / (m - 1); h = H - 0.026; pts = [(x + 0.012 * (1 - (2 * t - 1) ** 2), y - h / 2 + h * t) for t in ([0, 0.2, 0.4, 0.6, 0.8, 1] if k.full else [0, 0.5, 1])]
        for (a0, v0), (a1, v1) in zip(pts, pts[1:]): L = math.hypot(a1 - a0, v1 - v0); c.box(0.0042, L + 0.0008, 0.0045, 'upsSilver', (a0 + a1) / 2, (v0 + v1) / 2, f + 0.003, rot=('Y', math.atan2(a1 - a0, v1 - v0)))
    c.box(0.07, 0.05, 0.004, 'upsSilver', -0.155, y, f + 0.002, bevel=0.0012); c.box(0.092, 0.05, 0.002, 'plastic', 0.137, y + 0.0015, f + 0.0004, bevel=0.0006)

def upspack(k):
    H, _ = ups_common(k, 4, True); y = H / 2; f = 0.0212; b = bezel_block(k, 'Front bezel', H, 'upsBlack')
    for s in (-1, 1):
        b.box(0.17, H - 0.04, 0.0015, 'plastic', s * 0.09, y, f); n = 16 if k.full else 8
        for i in range(n): b.box(0.16, 0.0036, 0.003, 'plasticGrey', s * 0.09, y - (H - 0.055) / 2 + (H - 0.055) * i / (n - 1), f + 0.0012, bevel=0.0006)
    b.plate(0.05, 0.014, 'badge', -0.155, H - 0.013, f + 0.0002)

# ------------------------------------------------------------------------------------------------ 10U blade / storage enclosure
def enclosure(k):
    H, D = dev_h(10), 0.8; o = k.node('Static', role='static', units=10); o.ears(H, 'earLight'); SW, SH = 0.0485, (H - 0.03) / 2
    for s in (-1, 1): o.box(0.003, H, D, 'chassis', s * W / 2, H / 2, -D / 2, bevel=0.0006)
    for yy in (0.002, H - 0.002): o.box(W, 0.004, D, 'chassis', 0, yy, -D / 2)
    o.box(W - 0.006, 0.0065, 0.5, 'chassisDark', 0, 0.012 + SH + 0.003, -0.252); o.box(W - 0.006, H - 0.008, 0.004, 'pcb', 0, H / 2, -0.512)       # shelf and midplane
    for r in range(2):
        y = 0.012 + SH * (r + 0.5) + (0.006 if r else 0)
        for c in range(9): o.box(0.0016, SH - 0.002, 0.5, 'steel', -0.194 + SW * c, y, -0.252)
        for c in range(8): o.box(0.02, 0.05, 0.006, 'conn', -0.194 + SW * (c + 0.5), y, -0.508)
    for s in (-1, 1): o.box(0.02, H - 0.01, 0.004, 'chassisDark', s * 0.2065, H / 2, -0.002)
    o.box(0.09, 0.016, 0.004, 'bezelFrame', 0, H - 0.012, 0.003, bevel=0.0008); o.plate(0.04, 0.009, 'badge', -0.015, H - 0.012, 0.0052); o.cyl(0.0035, 0.002, 'green', 0.03, H - 0.012, 0.005)
    # rear: supplies, four I/O modules, six fans
    r = -D; o.box(W - 0.004, H - 0.008, 0.002, 'chassisDark', 0, H / 2, r + 0.004)
    for i in range(6): o.fan_grille(0.028, -0.16 + i * 0.064, H - 0.07, r)
    for i in range(4):
        y = 0.115 + i * 0.054; x = 0; o.box(0.39, 0.047, 0.01, 'chassis', x, y, r - 0.003, bevel=0.0008); o.box(0.012, 0.03, 0.012, 'blue', 0.186, y, r - 0.01, bevel=0.001)
        for q in range(8 if i % 2 else 4):
            px = 0.14 - q * 0.0185
            if i % 2: o.jack(px, y, r - 0.0085, 0.0155, 0.0145, -1); 
            else: o.slot(0.0135, 0.0095, px, y, r - 0.0082, -1, 'silver', depth=0.02)
        o.plate(0.12, 0.03, 'perf', -0.1, y, r - 0.0082, 'rear', (3, 1))
    for i in range(4): o.box(0.09, 0.074, 0.001, 'chassisBlack', -0.15 + i * 0.1, 0.038, r + 0.0015)
    p = k.node('PSU', (-0.15, 0.038, -D + 0.12), role='part', part='PSU'); p.box(0.086, 0.07, 0.25, 'chassis', -0.15, 0.038, -D + 0.12, bevel=0.0006); p.psu_face(-0.15, 0.038, -D - 0.0055, 0.07)
    # ---- half-height server blade: perforated front, latch lever, two small drives; board and heatsinks inside
    x, y = -0.194 + SW / 2, 0.012 + SH / 2; w, h = SW - 0.002, SH - 0.004
    b = k.node('Blade', (x, y, 0), role='part', part='Blade'); b.box(w, h, 0.004, 'chassisDark', x, y, -0.002, bevel=0.0008); b.plate(w - 0.008, h * 0.36, 'perf', x, y + h * 0.21, 0.0002, rep=(0.8, 1.3))
    for q in range(2):
        yy = y - h * 0.1 - q * 0.032; b.box(w - 0.008, 0.028, 0.003, 'plastic', x, yy, 0.0012, bevel=0.0006); b.box(w - 0.016, 0.006, 0.003, 'plasticGrey', x - 0.002, yy - 0.006, 0.0032, bevel=0.0008); b.box(0.005, 0.005, 0.003, 'orange', x + w / 2 - 0.0085, yy + 0.006, 0.003)
    b.box(0.007, h * 0.42, 0.007, 'silver', x - w / 2 + 0.0055, y + h * 0.2, 0.006, bevel=0.0014); b.box(0.009, 0.016, 0.01, 'blue', x - w / 2 + 0.0055, y - h * 0.02, 0.006, bevel=0.001)
    b.slot(0.0045, 0.011, x + 0.004, y - h * 0.41, 0.0, 1); b.box(0.022, 0.009, 0.0006, 'connWhite', x, y + h * 0.455, 0.0004)
    def innards(n, storage=False):
        n.plate(0.45, h - 0.01, 'pcbTex', x - w / 2 + 0.0022, y, -0.265, 'left', (1.6, 0.8)); n.box(0.0015, 0.02, 0.496, 'chassis', x - w / 2 + 0.001, y + h / 2 - 0.011, -0.252); n.box(0.0015, 0.02, 0.496, 'chassis', x - w / 2 + 0.001, y - h / 2 + 0.011, -0.252)
        for s in (-1, 1): n.box(w - 0.004, 0.0015, 0.496, 'chassis', x, y + s * (h / 2 - 0.001), -0.252)
        n.box(0.0016, h - 0.008, 0.45, 'pcb', x - w / 2 + 0.0032, y, -0.265); n.box(0.018, 0.05, 0.012, 'conn', x, y, -0.495)
        if storage:
            for q in range(5): n.box(0.026, h - 0.02, 0.07, 'hddBody', x + 0.004, y, -0.05 - q * 0.082, bevel=0.0008)
            return
        for q in range(2):
            z = -0.17 - q * 0.15
            if k.full:
                for f in range(14): n.box(0.026, 0.0008, 0.075, 'fin', x + 0.004, y - 0.035 + f * 0.0054, z)
            else: n.box(0.026, 0.072, 0.075, 'fin', x + 0.004, y, z)
            n.box(0.006, 0.08, 0.08, 'copper', x - 0.012, y, z)
            for s in (-1, 1):
                for i in range(4): n.box(0.026, 0.0012, 0.13, 'pcb', x + 0.002, y + s * (0.056 + i * 0.0085), z)
        n.box(0.004, 0.07, 0.07, 'pcbBlue', x + 0.004, y, -0.42); n.box(0.01, 0.03, 0.03, 'fin', x + 0.01, y, -0.42)
    i1 = k.node('Blade inside', (x, y, 0), parent=b, role='sub', key='inside', inner=1); innards(i1)
    # storage blade: a column of upright drive caddies
    s2 = k.node('Storage blade', (x, y, 0), role='part', part='Blade', variant='storage'); s2.box(w, h, 0.004, 'chassisDark', x, y, -0.002, bevel=0.0008)
    for q in range(2):
        xx = x - w * 0.23 + q * w * 0.46; s2.box(w * 0.43, h - 0.012, 0.004, 'plasticLight', xx, y, 0.0015, bevel=0.0008); s2.box(w * 0.18, h * 0.62, 0.004, 'bezelEnd', xx, y + 0.01, 0.0045, bevel=0.0012); s2.box(0.008, 0.01, 0.003, 'orange', xx, y - h * 0.41, 0.0045, bevel=0.0006)
    i2 = k.node('Storage blade inside', (x, y, 0), parent=s2, role='sub', key='inside', inner=1); innards(i2, True)
    e = k.node('Blank', (x, y, 0), role='blank'); e.box(w, h, 0.003, 'chassisBlack', x, y, -0.0015, bevel=0.0006); e.plate(w - 0.012, h - 0.03, 'perfDark', x, y, 0.0002, rep=(0.8, 3)); e.box(0.012, 0.004, 0.004, 'plasticGrey', x, y + h * 0.46, 0.0012)

# ------------------------------------------------------------------------------------------------ appliances, lab equipment, chassis
def psu_open(o, x, y, z, w, h, d):
    """Internal open-frame power supply (transformer, capacitors, heatsink) in a vented cage."""
    o.box(w, 0.0015, d, 'chassis', x, y + 0.0008, z); o.box(0.0015, h, d, 'chassis', x - w / 2, y + h / 2, z); o.box(0.0015, h, d, 'chassis', x + w / 2, y + h / 2, z)
    o.box(w * 0.32, h * 0.7, w * 0.34, 'transformer', x - w * 0.12, y + h * 0.36, z + d * 0.05, bevel=0.0015); o.box(w * 0.36, h * 0.3, w * 0.26, 'yellow', x - w * 0.12, y + h * 0.36, z + d * 0.05)
    for i in range(3): o.cyl(min(0.009, h * 0.3), h * 0.75, 'cap', x + w * 0.28, y + h * 0.4, z + d * 0.28 - i * 0.022, axis='y', seg=14 if o.full else 8)
    finned(o, w * 0.3, h * 0.75, d * 0.3, x + w * 0.22, y + 0.002, z - d * 0.28, 7)

def appliance(k, units):
    H, D = dev_h(units), 0.45; o = k.node('Static', role='static', units=units); body(o, H, D, rear=True); o.ears(H, 'earLight' if units == 1 else 'ear'); y = H / 2
    if units == 1:                                                              # light-grey network appliance: vents and label on the left, ports on the right
        front_plate(o, H, 'lightGrey'); o.plate(0.12, 0.024, 'perfDark', -0.13, y, 0.0002, rep=(3, 0.8)); o.plate(0.045, 0.012, 'badge', -0.035, y, 0.0003)
        o.box(0.052, 0.016, 0.001, 'bezelFrame', 0.092, y, 0.0004)
        for i in range(4): o.box(0.0165, 0.0145, 0.002, 'port', 0.135 + i * 0.0165, y - 0.004, 0.0008); o.jack(0.135 + i * 0.0165, y - 0.004, 0.002, 0.0155, 0.0135, 1); o.box(0.008, 0.0026, 0.0004, 'grey', 0.135 + i * 0.0165, y + 0.0065, 0.0003)
        for i in range(2): o.slot(0.011, 0.0045, 0.03, y - 0.006 + i * 0.012, 0.0, 1)
        o.box(0.0155, 0.0135, 0.002, 'blue', 0.052, y, 0.0008); o.jack(0.052, y, 0.002, 0.0145, 0.0125, 1, frame='blue')
    else:                                                                       # dark 2U appliance: two drive doors, display, vents
        front_plate(o, H, 'case')
        for s in (-1, 1):
            for q in range(2): o.box(0.09, 0.034, 0.003, 'plastic', -0.155 + (s + 1) * 0.0475, y - 0.019 + q * 0.038, 0.0012, bevel=0.0008); o.box(0.05, 0.006, 0.004, 'plasticGrey', -0.155 + (s + 1) * 0.0475, y - 0.026 + q * 0.038, 0.0036, bevel=0.0012); o.box(0.006, 0.006, 0.003, 'orange', -0.155 + (s + 1) * 0.0475 + 0.036, y - 0.012 + q * 0.038, 0.003)
        o.box(0.14, 0.022, 0.0012, 'bezelFrame', 0.12, y, 0.0004); o.plate(0.13, 0.02, 'perfDark', 0.12, y + 0.026, 0.0002, rep=(3.4, 0.6)); o.plate(0.05, 0.012, 'badge', 0.165, y, 0.0012)
        for i in range(2): o.slot(0.011, 0.0045, 0.07 + i * 0.018, y - 0.026, 0.0, 1)
        o.cyl(0.005, 0.003, 'silver', 0.19, y - 0.026, 0.001)
    rear_ports(o, H, D)
    i = k.node('Inside', role='static', inner=1); board(i, W - 0.012, D - 0.1, 0, 0.003, -D / 2, (1, 0.9), 26, 11)
    ph = min(0.06, H - 0.012); psu_open(i, 0.14, 0.004, -D + 0.11, 0.12, ph, 0.18); i.tube([(0.08, 0.012, -D + 0.18), (0.02, 0.014, -D + 0.23), (-0.02, 0.012, -D / 2 + 0.07)], 0.003, 'cable')
    m = k.node('Controller board', (-0.05, 0.004, -D / 2), role='part', part='Controller board'); board(m, 0.2, 0.16, -0.05, 0.0125, -D / 2, (0.6, 0.5), 16, 5, blue=True)
    finned(m, 0.05, min(0.024, H - 0.021), 0.05, -0.02, 0.0135, -D / 2, 10); m.box(0.05, 0.018, 0.0016, 'pcb', -0.105, 0.023, -D / 2 + 0.03); m.box(0.05, 0.018, 0.0016, 'pcb', -0.105, 0.023, -D / 2 + 0.018)
    for s in (-1, 1): m.box(0.012, 0.004, 0.012, 'orange', -0.05 + s * 0.092, 0.0165, -D / 2 + 0.072, bevel=0.0008)
    lid(k, H, D, color='lid' if units == 1 else 'lidDark')

def rear_ports(o, H, D, fans=1):
    r = -D - 0.0008; y = min(H / 2, 0.022)
    o.slot(0.024, 0.0165, 0.17, y, r, -1, 'plastic', depth=0.01); o.box(0.013, 0.018, 0.004, 'plastic', 0.142, y, r - 0.001); o.box(0.008, 0.012, 0.004, 'red', 0.142, y, r - 0.003, bevel=0.001)
    for i in range(3): o.box(0.0165, 0.0145, 0.002, 'port', -0.1 + i * 0.02, y - 0.004, r - 0.0006); o.rj45(-0.1 + i * 0.02, y - 0.004, r - 0.0018)
    o.box(0.031, 0.0095, 0.004, 'serial', -0.15, y - 0.004, r - 0.0016, bevel=0.001)
    for i in range(fans): o.fan_grille(min(0.018, H / 2 - 0.004) if H < 0.1 else 0.036, 0.04 + i * 0.084, H / 2, r)

def lab3u(k):
    H, D = dev_h(3), 0.45
    for v, L, tex in (('A', LL.A, 'labA'), ('B', LL.B, 'labB')):
        o = k.node('Static ' + v, role='static', variant=v, units=3); body(o, H, D, color='chassisDark'); o.ears(H, 'labBlue')
        pw, ph = L['size']; X = lambda u: -pw / 2 + u * pw; Y = lambda q: H / 2 - ph / 2 + q * ph
        o.box(pw, ph, 0.004, 'labBlue', 0, H / 2, -0.0022); o.plate(pw, ph, tex, 0, H / 2, 0.0)
        controls(o, L, X, Y)
        if v == 'A':
            for i in range(5): o.box(0.03, 0.0022, 0.0004, 'labDark', X(0.94), Y(0.3 + i * 0.1), 0.0003)
        for s in (-1, 1): o.box(0.006, 0.07, 0.006, 'silver', s * 0.2085, H / 2, 0.026, bevel=0.0015); o.box(0.006, 0.006, 0.026, 'silver', s * 0.2085, H / 2 + 0.032, 0.013); o.box(0.006, 0.006, 0.026, 'silver', s * 0.2085, H / 2 - 0.032, 0.013)
        rear_ports(o, H, D)
    i = k.node('Inside', role='static', inner=1); board(i, W - 0.012, D - 0.1, 0, 0.003, -D / 2, (1, 0.9), 22, 21); psu_open(i, 0.14, 0.004, -D + 0.11, 0.12, 0.06, 0.18)
    for q in range(4): i.tube([(-0.12 + q * 0.03, 0.06, -0.012), (-0.12 + q * 0.03, 0.05, -0.06), (-0.1 + q * 0.02, 0.012, -0.12)], 0.0016, ['red', 'cable', 'yellow', 'blue'][q], seg=6)
    m = k.node('Trainer module', (-0.05, 0.004, -D / 2), role='part', part='Trainer module'); trainer(m, -0.05, -D / 2, 0.028)
    lid(k, H, D, color='lidDark')

def controls(o, L, X, Y, z=0.0):
    for u, v in L['sockets']:
        o.cyl(0.0062, 0.005, 'plastic', X(u), Y(v), z + 0.0025); o.cyl(0.0024, 0.0004, 'gold', X(u), Y(v), z + 0.0052, seg=8)
    for u, v in L['knobs']:
        o.cyl(0.0098, 0.004, 'plastic', X(u), Y(v), z + 0.002); o.cyl(0.0078, 0.012, 'plasticLight', X(u), Y(v), z + 0.0095, r2=0.0068); o.box(0.0012, 0.007, 0.0008, 'plastic', X(u), Y(v) + 0.0035, z + 0.0157)
    for u, v in L.get('switches', []):
        o.cyl(0.0042, 0.002, 'silver', X(u), Y(v), z + 0.001); o.cyl(0.0016, 0.012, 'silver', X(u), Y(v) + 0.002, z + 0.007, seg=8)
    for u, v, c in L.get('buttons', []): o.cyl(0.0105, 0.004, 'silver', X(u), Y(v), z + 0.002); o.cyl(0.0085, 0.006, c, X(u), Y(v), z + 0.006)
    for f in L['displays']:
        w, h = X(f[2]) - X(f[0]), Y(f[3]) - Y(f[1]); cx, cy = (X(f[0]) + X(f[2])) / 2, (Y(f[1]) + Y(f[3])) / 2
        for s in (-1, 1): o.box(w + 0.006, 0.003, 0.004, 'plastic', cx, cy + s * (h / 2 + 0.0015), z + 0.002); o.box(0.003, h, 0.004, 'plastic', cx + s * (w / 2 + 0.0015), cy, z + 0.002)
    for t in L.get('terminals', []):
        w, h = X(t[2]) - X(t[0]), Y(t[3]) - Y(t[1]); cx, cy = (X(t[0]) + X(t[2])) / 2, (Y(t[1]) + Y(t[3])) / 2
        o.box(w, h * 0.8, 0.012, 'white', cx, cy, z + 0.006, bevel=0.001)
        for i in range(4): o.cyl(0.0026, 0.0008, 'steel', cx - w * 0.36 + i * w * 0.24, cy + h * 0.14, z + 0.0124, seg=8); o.box(0.005, 0.0045, 0.0008, 'portInside', cx - w * 0.36 + i * w * 0.24, cy - h * 0.18, z + 0.0121)

def trainer(m, x, z, h):
    board(m, 0.2, 0.16, x, 0.0145, z, (0.6, 0.5), 16, 31, blue=True); finned(m, 0.05, h * 0.8, 0.045, x + 0.04, 0.0155, z - 0.03, 9)
    for i in range(3): m.box(0.022, 0.016, 0.018, 'blue', x - 0.07 + i * 0.026, 0.0235, z + 0.045, bevel=0.001)          # relays
    for s in (-1, 1): m.box(0.012, 0.004, 0.012, 'orange', x + s * 0.092, 0.0175, z + 0.072, bevel=0.0008)

def lab5u(k):
    """The narrow blue module that stands in the middle of an open 5U bay."""
    H, D = dev_h(5), 0.6; o = k.node('Static', role='static', units=5); body(o, H, D, color='chassisDark', rear=True); o.ears(H, 'earLight')
    o.box(W - 0.002, 0.012, 0.004, 'labBlue', 0, 0.007, -0.002, bevel=0.0006); o.box(W - 0.002, 0.008, 0.004, 'chassisDark', 0, H - 0.005, -0.002)
    for s in (-1, 1): o.box(0.004, 0.02, 0.4, 'steel', s * 0.09, 0.012, -0.24)
    rear_ports(o, H, D, 2); i = k.node('Inside', role='static', inner=1); psu_open(i, 0.14, 0.004, -D + 0.11, 0.12, 0.06, 0.18)
    m = k.node('Trainer module', (-0.05, 0.004, -D / 2), role='part', part='Trainer module'); w, h = LL.TOWER['size']; y0 = 0.0085; L = LL.TOWER
    m.box(w, h, 0.36, 'labBlue', 0, y0 + h / 2, -0.196, bevel=0.002); m.plate(w - 0.004, h - 0.004, 'labTower', 0, y0 + h / 2, -0.0156)
    controls(m, L, lambda u: -w / 2 + u * w, lambda v: y0 + v * h, -0.0156)
    m.box(0.022, h - 0.02, 0.02, 'grey', w / 2 + 0.012, y0 + h / 2, -0.03, bevel=0.0015)
    for s in (-1, 1): m.plate(0.2, 0.1, 'perfDark', s * (w / 2 + 0.0004), y0 + h / 2, -0.24, 'right' if s > 0 else 'left', (5, 3))
    m.box(0.09, 0.006, 0.014, 'steel', 0, y0 + h + 0.0005, -0.15, bevel=0.0015)
    lid(k, H, D, color='lidDark')

def chassis5u(k):
    """Modular network chassis: a 48-port card on top, blank and service modules below, handles at the sides."""
    H, D = dev_h(5), 0.6; o = k.node('Static', role='static', units=5); body(o, H, D, color='chassis'); o.ears(H, 'earLight')
    o.box(W - 0.002, H - 0.002, 0.002, 'chassisDark', 0, H / 2, -0.012); fw = W - 0.034; cards = [(0.004, 0.044), (0.050, 0.044), (0.096, 0.044), (0.142, 0.036), (0.180, 0.036)]
    for s in (-1, 1): o.box(0.015, H - 0.002, 0.012, 'lightGrey', s * (W / 2 - 0.0085), H / 2, -0.006, bevel=0.0008)
    for i, (y0, h) in enumerate(cards):
        y = y0 + h / 2; front_plate(o, H, 'lightGrey' if i in (1, 3, 4) else 'grey', 0.0, h=h, w=fw, y=y, t=0.01)
        for s in (-1, 1): o.box(0.012, 0.008, 0.012, 'plastic', s * (fw / 2 - 0.009), y, 0.005, bevel=0.0012); o.screw(s * (fw / 2 - 0.021), y, 0.0, 0.003)
        o.box(0.03, 0.004, 0.0006, 'bezelFrame', -fw / 2 + 0.045, y + h / 2 - 0.006, 0.0002)
    for c in range(24):                                                       # port card
        for r in (0, 1): x, y = -0.163 + c * 0.0134 + (c // 6) * 0.004, 0.198 + (0.0066 if r == 0 else -0.0066); o.box(0.0134, 0.0132, 0.0016, 'port', x, y, 0.0006); o.jack(x, y, 0.0015, 0.0132, 0.0130, 1, 1 if r == 0 else -1, scale=0.95)
    o.plate(0.16, 0.024, 'perfDark', -0.08, 0.16, 0.0002, rep=(5, 1))                   # vented card with the display above it (the viewer draws the display)
    for i in range(6): o.slot(0.0135, 0.0095, -0.12 + i * 0.022, 0.118, 0.0, 1, 'silver', depth=0.02)
    for i in range(2): o.box(0.0165, 0.0145, 0.002, 'port', 0.07 + i * 0.02, 0.118, 0.0008); o.jack(0.07 + i * 0.02, 0.118, 0.002, 0.0155, 0.0135, 1)
    o.plate(0.3, 0.024, 'perfDark', 0, 0.072, 0.0002, rep=(8, 1))
    for s in (-1, 1): o.box(0.13, 0.03, 0.002, 'chassisDark', s * 0.085, 0.026, 0.0008, bevel=0.0006); o.box(0.05, 0.008, 0.01, 'steel', s * 0.085, 0.02, 0.006, bevel=0.002); o.box(0.01, 0.008, 0.004, 'orange', s * 0.085 + 0.045, 0.034, 0.002)
    for s in (-1, 1): o.box(0.008, 0.08, 0.008, 'silver', s * 0.2085, H / 2, 0.034, bevel=0.002); o.box(0.008, 0.008, 0.034, 'silver', s * 0.2085, H / 2 + 0.036, 0.017); o.box(0.008, 0.008, 0.034, 'silver', s * 0.2085, H / 2 - 0.036, 0.017)
    rear_ports(o, H, D, 2)
    i = k.node('Inside', role='static', inner=1); board(i, W - 0.012, D - 0.1, 0, 0.003, -D / 2, (1, 1.2), 24, 41); psu_open(i, 0.14, 0.004, -D + 0.11, 0.12, 0.06, 0.18)
    for q in range(4): i.box(W - 0.02, 0.0016, 0.3, 'pcb', 0, 0.05 + q * 0.042, -0.165); i.box(0.06, 0.004, 0.06, 'fin', -0.1 + q * 0.06, 0.053 + q * 0.042, -0.16)
    m = k.node('Controller board', (-0.05, 0.004, -D / 2), role='part', part='Controller board'); board(m, 0.2, 0.16, -0.05, 0.03, -D / 2 - 0.105, (0.6, 0.5), 16, 5, blue=True); finned(m, 0.06, 0.03, 0.06, -0.02, 0.031, -D / 2 - 0.105, 11)
    for s in (-1, 1): m.box(0.012, 0.004, 0.012, 'orange', -0.05 + s * 0.092, 0.034, -D / 2 - 0.033, bevel=0.0008); m.cyl(0.003, 0.026, 'steel', -0.05 + s * 0.092, 0.016, -D / 2 - 0.17, axis='y')
    lid(k, H, D)

# ------------------------------------------------------------------------------------------------ shelf with small devices
def shelf(k):
    H, D = dev_h(2), 0.45; o = k.node('Static', role='static', units=2); o.ears(H, 'ear')
    o.box(W, 0.002, D, 'chassisBlack', 0, 0.001, -D / 2); o.plate(W - 0.05, D - 0.05, 'perfDark', 0, 0.0022, -D / 2, 'up', (9, 9)); o.box(W, 0.012, 0.002, 'chassisBlack', 0, 0.006, 0)
    for s in (-1, 1): o.box(0.002, 0.04, D * 0.55, 'chassisBlack', s * W / 2, 0.02, -D * 0.275); o.box(0.002, 0.012, D, 'chassisBlack', s * W / 2, 0.006, -D / 2)
    h, d, w = 0.035, 0.14, 0.12; fz = -0.09 + d / 2
    for i, nm in enumerate(('Router', 'Firewall', '8-port switch')):
        x = -0.14 + i * 0.14; n = k.node(nm, (x, 0.003, -0.09), role='part', part=nm); n.box(w, h - 0.003, d, ['case', 'chassisDark', 'plasticGrey'][i], x, 0.003 + (h + 0.003) / 2, -0.09, bevel=0.003)
        for sx in (-1, 1):
            for sz in (-1, 1): n.cyl(0.006, 0.003, 'plastic', x + sx * 0.045, 0.0045, -0.09 + sz * 0.055, axis='y', seg=10)
        ports = 8 if i == 2 else 4; pc = 0.0125; px0 = x - w / 2 + 0.012; bx = px0 + (ports - 1) * pc / 2
        n.box(ports * pc + 0.004, 0.0165, 0.0025, 'yellow' if i < 2 else 'port', bx, 0.003 + h * 0.4, fz + 0.0006, bevel=0.0006)          # yellow port blocks, as in the scan
        for q in range(ports): n.jack(px0 + q * pc, 0.003 + h * 0.4, fz + 0.002, pc - 0.0004, 0.0125, 1, -1, 'yellow' if i < 2 else 'port', scale=0.86)
        if i < 2: n.box(0.0135, 0.012, 0.0025, 'blue', x + 0.025, 0.003 + h * 0.4, fz + 0.0006); n.jack(x + 0.025, 0.003 + h * 0.4, fz + 0.002, 0.0125, 0.0115, 1, -1, 'blue', scale=0.86); n.slot(0.011, 0.0042, x + 0.043, 0.003 + h * 0.4, fz, 1)
        n.plate(0.04, 0.007, 'badge', x - 0.03, 0.003 + h * 0.84, fz + 0.0002); n.plate(w * 0.7, d * 0.55, 'perfDark', x, 0.0062 + h - 0.001, -0.1, 'up', (2.4, 2.2))
        r = -0.09 - d / 2; n.cyl(0.004, 0.004, 'plastic', x + 0.04, 0.003 + h * 0.45, r - 0.001); n.cyl(0.0022, 0.0045, 'portInside', x + 0.04, 0.003 + h * 0.45, r - 0.0012)
        if i == 0:
            for s in (-1, 1): n.cyl(0.0035, 0.012, 'plastic', x + s * 0.045, 0.028, r - 0.005); n.cyl(0.003, 0.045, 'plastic', x + s * 0.045, 0.05, r - 0.0095, axis='y', seg=10)      # aerials
    o.box(0.09, 0.028, 0.05, 'plastic', 0.0, 0.017, -0.3, bevel=0.003); o.tube([(0.04, 0.012, -0.28), (0.08, 0.006, -0.24), (0.1, 0.008, -0.2), (0.04, 0.015, -0.17)], 0.0018, 'cable', seg=6)     # power brick

DEVICES = {'server1u': lambda k: server(k, 1), 'server2u': lambda k: server(k, 2), 'switch': switch, 'patch': patch, 'ups': ups, 'upspack': upspack, 'enclosure': enclosure,
           'app1u': lambda k: appliance(k, 1), 'app2u': lambda k: appliance(k, 2), 'lab3u': lab3u, 'lab5u': lab5u, 'chassis5u': chassis5u, 'shelf': shelf}

if __name__ == '__main__':
    which, level, out, tex = sys.argv[1:5]
    for name in (DEVICES if which == 'all' else which.split(',')):
        k = Kit(level, os.path.abspath(tex)); DEVICES[name](k); t = k.export(os.path.join(out, f'{name}_{level}.glb'))
        print(f'MODEL {name} {level}: {sum(t.values())} triangles, {len(t)} nodes', flush=True)
