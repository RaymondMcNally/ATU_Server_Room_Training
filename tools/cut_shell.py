"""Cut the modelled devices out of a room scan, for the viewer's Combined view.

The Combined view shows the scanned room with the interactive device models in its racks. So the
scanned devices don't double up with the models, every Gaussian inside a device model's volume is
removed. The model rack frames and floor then act as invisible occluders in the viewer.

1. Export the device model volumes from the viewer (browser console, viewer open on the room):
     copy(JSON.stringify(__api.deviceBoxes()))
   and save as boxes.json.
2. python3 tools/cut_shell.py scene.ply models/<campus>/<room> boxes.json shell.ply
3. Convert and unpack (PlayCanvas splat-transform):
     splat-transform shell.ply shell_full.sog
     splat-transform shell.ply -d 1900000 shell_light.ply && splat-transform shell_light.ply shell.sog
   unzip each .sog into models/<campus>/<room>/shell_full/ and models/<campus>/<room>/shell/, and add "shell" to room.json "scan".
"""
import sys, json, numpy as np
src, room_dir, boxes_path, out_path = sys.argv[1:5]
raw = open(src, 'rb').read(8192); hl = raw.index(b'end_header\n') + len(b'end_header\n'); header = raw[:hl]
n = int([l for l in header.split(b'\n') if l.startswith(b'element vertex')][0].split()[2])
props = [l for l in header.split(b'\n') if l.startswith(b'property')]
assert all(p.split()[1] == b'float' for p in props), 'expects an all-float 3DGS PLY'
v = np.fromfile(src, dtype=np.float32, offset=hl).reshape(n, len(props))
room = json.load(open(f'{room_dir}/room.json'))
M = np.array(room['scan']['matrix']).reshape(4, 4)
P = v[:, :3] @ M[:3, :3].T + M[:3, 3]           # scan -> model coordinates
boxes = json.load(open(boxes_path))
ids = {b['id'] for b in boxes}
for d in json.load(open(f"{room_dir}/{room['model']['devices']}"))['devices']:
    if d['id'] not in ids:                      # unmodelled devices: use the proxy box
        c = np.array(d['center']); s = np.array(d['size']) / 2
        boxes.append({'id': d['id'], 'min': list(c - s), 'max': list(c + s), 'n': d['front_normal']})
keep = np.ones(n, bool)
for b in boxes:
    mn = np.array(b['min']) - [0.015, 0.008, 0.01]; mx = np.array(b['max']) + [0.015, 0.008, 0.01]
    if b['n'][2] > 0: mx[2] += 0.03             # take the scanned bezel in front of the model too
    else: mn[2] -= 0.03
    keep &= ~np.all((P >= mn) & (P <= mx), axis=1)
print(f'removed {(~keep).sum()} of {n} Gaussians')
out = v[keep]
with open(out_path, 'wb') as f:
    f.write(header.replace(f'element vertex {n}'.encode(), f'element vertex {len(out)}'.encode()))
    out.astype(np.float32).tofile(f)
