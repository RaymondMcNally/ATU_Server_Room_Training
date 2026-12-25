#!/usr/bin/env python3
"""Stamp the viewer with a version, so browsers never mix a new page with old cached scripts or models.
Run after changing anything in viewer/ or models/assets/, before committing:  python3 tools/stamp.py"""
import hashlib, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
page = root / 'viewer/index.html'
js = sorted(p for p in (root / 'viewer').glob('*.js'))
h = hashlib.sha256()
for p in js + sorted((root / 'models/assets').glob('*.glb')): h.update(p.name.encode()); h.update(p.read_bytes())
v = h.hexdigest()[:10]
s = page.read_text()
lines = ''.join(f',\n "./{p.name}":"./{p.name}?v={v}"' for p in js)
s, n = re.subn(r'("playcanvas":"[^"]+")(,\n "\./[\w-]+\.js":"[^"]+")*\}\}', lambda m: m.group(1) + lines + '}}', s, count=1)
s, k = re.subn(r"window\.BUILD='[^']*'", f"window.BUILD='{v}'", s, count=1)
assert n == 1 and k == 1, 'import map or BUILD line not found in viewer/index.html'
page.write_text(s); print('viewer stamped', v)
