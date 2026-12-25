#!/usr/bin/env python3
"""Stamp the pages with a version, so browsers never mix a new page with old cached scripts, styles or models.
Run after changing anything in viewer/, games/ or models/assets/, before committing:  python3 tools/stamp.py

Pages that load scripts from viewer/ carry an import map (marked "versions written by tools/stamp.py"); this rewrites
every map, the BUILD line of the viewer, and the ?v= on the shared style sheet."""
import hashlib, os, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
js = sorted((root / 'viewer').glob('*.js')) + sorted((root / 'games').glob('*.js'))
h = hashlib.sha256()
for p in js + sorted((root / 'games').glob('*.css')) + sorted((root / 'models/assets').glob('*.glb')): h.update(p.name.encode()); h.update(p.read_bytes())
v = h.hexdigest()[:10]

def rel(p, page):
    r = os.path.relpath(p, page.parent).replace(os.sep, '/'); return r if r.startswith('.') else './' + r

done = []
for page in sorted(root.glob('*.html')) + sorted(root.glob('*/*.html')):
    s = old = page.read_text()
    def fill(m):
        keep = [l for l in re.findall(r'"([^"]+)":"([^"]+)"', m.group(1)) if '?v=' not in l[1] and not l[0].endswith('.js')]
        return '<script type="importmap">\n{"imports":{' + ',\n '.join(f'"{a}":"{b}"' for a, b in keep + [(rel(p, page), f'{rel(p, page)}?v={v}') for p in js]) + '}}\n</script>'
    s, n = re.subn(r'<script type="importmap">\s*\{"imports":\{(.*?)\}\}\s*</script>', fill, s, count=1, flags=re.S)
    if not n: continue
    s = re.sub(r"window\.BUILD='[^']*'", f"window.BUILD='{v}'", s, count=1)
    s = re.sub(r'((?:\.\./)?(?:games/)?games\.css)(\?v=\w+)?"', rf'\1?v={v}"', s)
    if s != old: page.write_text(s)
    done.append(str(page.relative_to(root)))
assert 'viewer/index.html' in done and f"window.BUILD='{v}'" in (root / 'viewer/index.html').read_text(), 'import map or BUILD line not found in viewer/index.html'
print('stamped', v, 'in', ', '.join(done))
