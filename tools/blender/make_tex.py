"""Textures for the 2U server, drawn from scratch (no photos): hex grilles, perforated vents, PCB, labels."""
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
print('textures written to', OUT)
