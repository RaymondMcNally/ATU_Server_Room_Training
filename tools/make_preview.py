"""Make the small preview scan (preview.sog) of a room for the home page's live panel and intro.

    python3 tools/make_preview.py scene.ply models/<campus>/<room> [count]

Crops the scan to the room (model bounds from server_room_devices.json, plus 1.2 m), takes off the ceiling,
decimates to about 260,000 splats and writes preview.sog with splat-transform (current version, SOG v3;
the home page reads v2 and v3). Without a usable GPU: SPLAT_TRANSFORM_ARGS="-g cpu".
"""
import sys, os, json, subprocess, tempfile, numpy as np
EXTRA = os.environ.get('SPLAT_TRANSFORM_ARGS', '').split()     # e.g. "-g cpu" on a machine without a usable GPU
src, room_dir = sys.argv[1], sys.argv[2].rstrip('/')
count = int(sys.argv[3]) if len(sys.argv) > 3 else 260000
room = json.load(open(f'{room_dir}/room.json'))
M = np.array(room['scan']['matrix']).reshape(4, 4)
raw = open(src, 'rb').read(8192); hl = raw.index(b'end_header\n') + 11; header = raw[:hl]
n = int([l for l in header.split(b'\n') if l.startswith(b'element vertex')][0].split()[2])
props = [l.split()[2].decode() for l in header.split(b'\n') if l.startswith(b'property')]
v = np.fromfile(src, dtype=np.float32, offset=hl).reshape(n, len(props))
P = v[:, :3] @ M[:3, :3].T + M[:3, 3]
devs = json.load(open(f"{room_dir}/{room['model']['devices']}"))
D = devs['devices'] if isinstance(devs, dict) else devs
C = np.array([d['center'] for d in D]); lo = C.min(0) - 1.2; hi = C.max(0) + 1.2
top = max(d['center'][1] + d['size'][1] / 2 for d in D) + 0.2           # just above the tallest kit: no ceiling
keep = (P[:, 0] > lo[0]) & (P[:, 0] < hi[0]) & (P[:, 2] > lo[2]) & (P[:, 2] < hi[2]) & (P[:, 1] > -0.05) & (P[:, 1] < top)
tmp = tempfile.mkdtemp()
crop, small = f'{tmp}/crop.ply', f'{tmp}/small.ply'
with open(crop, 'wb') as f: f.write(header.replace(f'element vertex {n}'.encode(), f'element vertex {keep.sum()}'.encode())); v[keep].tofile(f)
# decimation has to end in a .ply, so filter + decimate first, then convert to SOG
subprocess.run(['splat-transform', *EXTRA, '-w', crop, '-V', 'opacity,gt,0.08', '-d', str(count), small], check=True)
subprocess.run(['splat-transform', *EXTRA, '-w', small, f'{room_dir}/preview.sog'], check=True)
room['preview'] = 'preview.sog'; json.dump(room, open(f'{room_dir}/room.json', 'w'), indent=1)
print('wrote', f'{room_dir}/preview.sog')
