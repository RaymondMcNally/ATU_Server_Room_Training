"""Textures for the equipment models, drawn from scratch (no photos): hex grilles, perforated vents, PCB, labels."""
import math, sys
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1] if len(sys.argv) > 1 else 'tex'
def font(sz, bold=False):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()
def hexgrid(w, h, r, gap, fg, bg_alpha=0, base=(0, 0, 0, 0), margin=0):
    """RGBA image: solid `fg` everywhere except hexagonal holes (alpha = bg_alpha)."""
    im = Image.new('RGBA', (w, h), fg); d = ImageDraw.Draw(im)
    dx, dy = r * math.sqrt(3) + gap, (r * 1.5 + gap * 0.87)
    y, row = margin, 0
    while y < h - margin + r:
        x = margin + (dx / 2 if row % 2 else 0)
        while x < w - margin + r:
            pts = [(x + r * math.cos(math.pi / 3 * i + math.pi / 6), y + r * math.sin(math.pi / 3 * i + math.pi / 6)) for i in range(6)]
            d.polygon(pts, fill=base[:3] + (bg_alpha,))
            x += dx
        y += dy; row += 1
    return im
def holes(w, h, r, pitch, fg, stagger=True):
    im = Image.new('RGBA', (w, h), fg); d = ImageDraw.Draw(im)
    row = 0; y = pitch / 2
    while y < h:
        x = pitch / 2 + (pitch / 2 if stagger and row % 2 else 0)
        while x < w: d.ellipse([x - r, y - r, x + r, y + r], fill=(0, 0, 0, 0)); x += pitch
        y += pitch * 0.87; row += 1
    return im
# bezel: dark hex grille, see-through holes
hexgrid(1024, 256, 9, 3.2, (28, 30, 34, 255), bg_alpha=0).save(f'{OUT}/bezel_hex.png')
# drive carrier front: smaller hex, dark plastic
hexgrid(256, 96, 5, 2, (32, 34, 38, 255), bg_alpha=0).save(f'{OUT}/carrier_hex.png')
# PSU rear grille
hexgrid(256, 128, 5, 1.8, (150, 154, 160, 255), bg_alpha=0).save(f'{OUT}/psu_hex.png')
# perforated sheet metal (rear panel, riser covers, lid rear strip)
holes(512, 256, 3.2, 10, (168, 172, 178, 255)).save(f'{OUT}/perf.png')
# PCB: green board with traces and silkscreen boxes
pcb = Image.new('RGB', (1024, 1024), (24, 92, 58)); d = ImageDraw.Draw(pcb)
import random; random.seed(7)
for _ in range(900):
    x, y = random.randrange(1024), random.randrange(1024); L = random.randrange(20, 140)
    c = (40, 122, 78)
    if random.random() < .5: d.line([x, y, x + L, y], fill=c, width=2); d.line([x + L, y, x + L + 12, y + 12], fill=c, width=2)
    else: d.line([x, y, x, y + L], fill=c, width=2)
for _ in range(120):
    x, y = random.randrange(1000), random.randrange(1000); d.rectangle([x, y, x + random.randrange(10, 40), y + random.randrange(6, 24)], outline=(220, 226, 220), width=1)
for _ in range(400):
    x, y = random.randrange(1024), random.randrange(1024); d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(196, 170, 90))
pcb.save(f'{OUT}/pcb.png')
# drive label (top of HDD)
lab = Image.new('RGB', (512, 640), (210, 214, 219)); d = ImageDraw.Draw(lab)
d.rectangle([24, 30, 488, 420], fill=(246, 247, 248))
d.text((48, 52), '8TB', font=font(64, True), fill=(30, 33, 38)); d.text((48, 140), 'SAS 12Gb/s  7.2K RPM', font=font(30), fill=(30, 33, 38))
d.text((48, 186), '3.5" Enterprise HDD', font=font(30), fill=(30, 33, 38)); d.text((48, 240), 'P/N 0X1Y2Z   S/N ZA1B2C3D', font=font(24), fill=(60, 64, 70))
for i in range(60): d.rectangle([48 + i * 6.5, 300, 48 + i * 6.5 + (i * 7) % 3 + 1, 380], fill=(20, 20, 20))
d.ellipse([200, 470, 312, 582], outline=(150, 156, 164), width=6)
lab.save(f'{OUT}/hdd_label.png')
# blank badge plate for the bezel (brushed metal, no logo)
bp = Image.new('RGB', (256, 96), (150, 154, 160)); d = ImageDraw.Draw(bp)
for y in range(96): d.line([0, y, 256, y], fill=(140 + (y * 37) % 25, 144 + (y * 37) % 25, 150 + (y * 37) % 25))
d.rounded_rectangle([2, 2, 253, 93], 10, outline=(110, 114, 120), width=3)
bp.save(f'{OUT}/badge.png')
# shroud label
sl = Image.new('RGB', (256, 128), (236, 238, 240)); d = ImageDraw.Draw(sl)
d.rectangle([0, 0, 256, 26], fill=(11, 92, 173)); d.text((8, 4), 'AIR SHROUD', font=font(16, True), fill=(255, 255, 255))
d.text((8, 40), 'Remove before', font=font(16), fill=(40, 40, 40)); d.text((8, 62), 'servicing memory', font=font(16), fill=(40, 40, 40)); d.text((8, 84), 'and processors.', font=font(16), fill=(40, 40, 40))
sl.save(f'{OUT}/shroud_label.png')
# dark perforated metal (switch and appliance vents)
holes(512, 256, 3.4, 10, (38, 41, 46, 255)).save(f'{OUT}/perf_dark.png')
# battery cartridge label
bl = Image.new('RGB', (384, 192), (243, 244, 245)); d = ImageDraw.Draw(bl)
d.rectangle([0, 0, 384, 40], fill=(214, 160, 20)); d.text((12, 8), 'BATTERY CARTRIDGE', font=font(22, True), fill=(20, 20, 20))
d.text((12, 54), 'Sealed lead-acid  48 V  9 Ah', font=font(20), fill=(40, 40, 40)); d.text((12, 84), 'Hot-swappable. Use two hands.', font=font(17), fill=(40, 40, 40))
d.text((12, 112), 'Date fitted: ____ / ____', font=font(17), fill=(40, 40, 40))
for i in range(5):                                            # simple lead-acid recycle / no-bin squares
    d.rectangle([12 + i * 34, 146, 38 + i * 34, 178], outline=(60, 60, 60), width=2)
d.polygon([(340, 60), (372, 118), (308, 118)], outline=(20, 20, 20), fill=(250, 205, 40)); d.text((334, 74), '!', font=font(34, True), fill=(20, 20, 20))
bl.save(f'{OUT}/batt_label.png')
# general service label for the lids of appliances
ll = Image.new('RGB', (512, 320), (238, 240, 242)); d = ImageDraw.Draw(ll)
d.rectangle([0, 0, 512, 36], fill=(70, 78, 88)); d.text((12, 7), 'SERVICE INFORMATION', font=font(20, True), fill=(255, 255, 255))
d.rectangle([16, 52, 300, 300], outline=(58, 63, 71), width=2)
for r, t in [((28, 64, 288, 110), 'FRONT PANEL'), ((28, 122, 180, 220), 'CONTROLLER'), ((192, 122, 288, 288), 'POWER'), ((28, 232, 180, 288), 'REAR PORTS')]:
    d.rectangle(r, outline=(58, 63, 71), width=2); d.text((r[0] + 6, r[1] + 5), t, font=font(14), fill=(58, 63, 71))
for i, t in enumerate(['Disconnect the power', 'before removing', 'internal modules.', '', 'Wear an anti-static', 'wrist strap.']): d.text((318, 60 + i * 26), t, font=font(16), fill=(50, 54, 60))
ll.save(f'{OUT}/lid_label.png')
# blue lab panels: printed frames, legends and displays (positions shared with the 3D controls)
import lab_layout as LL
def panel(L, px, title, name, legends=True):
    w = px; h = round(px * L['size'][1] / L['size'][0]); im = Image.new('RGB', (w, h), (44, 72, 158)); d = ImageDraw.Draw(im)
    X = lambda u: u * w; Y = lambda v: (1 - v) * h; ln = (226, 233, 248)
    for f in L.get('frames', []): d.rounded_rectangle([X(f[0]), Y(f[3]), X(f[2]), Y(f[1])], 8, outline=ln, width=3)
    for i, f in enumerate(L['displays']):
        d.rectangle([X(f[0]), Y(f[3]), X(f[2]), Y(f[1])], fill=(10, 26, 18), outline=(150, 165, 200), width=3)
        fs = max(14, int((f[3] - f[1]) * h * 0.42)); d.text((X(f[0]) + 10, Y((f[1] + f[3]) / 2) - fs * 0.6), ['12.00 V', 'READY'][i % 2], font=font(fs, True), fill=(104, 245, 150))
    for i, (u, v) in enumerate(L['sockets']):
        r = 0.0075 / L['size'][0] * w; d.ellipse([X(u) - r, Y(v) - r, X(u) + r, Y(v) + r], outline=ln, width=2)
        if legends:
            t = f"{'IN' if i < len(L['sockets']) // 2 else 'OUT'} {i % (len(L['sockets']) // 2) + 1}"; fo = font(int(r * 0.95), True)
            d.rectangle([X(u) + r + 6, Y(v) - r * 0.75, X(u) + r + 16 + fo.getlength(t), Y(v) + r * 0.75], fill=(228, 234, 247))
            d.text((X(u) + r + 11, Y(v) - r * 0.6), t, font=fo, fill=(24, 38, 90))
    for u, v in L['knobs']:
        r = 0.0135 / L['size'][0] * w
        for k in range(11):
            a = math.radians(225 - k * 27); d.line([X(u) + r * math.cos(a), Y(v) - r * math.sin(a), X(u) + r * 1.25 * math.cos(a), Y(v) - r * 1.25 * math.sin(a)], fill=ln, width=2)
    for t in L.get('terminals', []): d.rectangle([X(t[0]), Y(t[3]), X(t[2]), Y(t[1])], fill=(236, 239, 246))
    if L.get('strip'):
        s = L['strip']; d.rectangle([X(s[0]), Y(s[3]), X(s[2]), Y(s[1])], fill=(244, 222, 40)); d.text((X(s[0]) + 8, Y(s[3]) + 4), 'CHECK CONNECTIONS BEFORE USE', font=font(int((s[3] - s[1]) * h * 0.5), True), fill=(30, 30, 30))
    d.text((X(0.10), Y(0.985)), title, font=font(max(12, int(h * 0.055)), True), fill=ln)
    im.save(f'{OUT}/{name}.png')
panel(LL.A, 1024, 'LAB TRAINER  A', 'lab_a'); panel(LL.B, 1024, 'LAB TRAINER  B', 'lab_b'); panel(LL.TOWER, 512, 'LAB MODULE', 'lab_tower', legends=False)
print('textures written to', OUT)
