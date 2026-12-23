# Adding a server room to the portal

Each room is a folder under `rooms/` plus one entry in `rooms/rooms.json`. The shared viewer
(`viewer/?room=<id>`) reads everything else from the room's `room.json`.

## 1. Capture
- Scan the room with an XGRIDS PortalCam or Lixel L3 (or any scanner that gives a Gaussian splat `.ply`).
  Walk both faces of every rack row and the hot aisle; slow passes close to the racks give readable labels.
- Note the room name, campus and scan date.

## 2. Prepare the splat
- Convert to SOG for the web with PlayCanvas splat-transform:
  `splat-transform scene.ply -V opacity,gt,0.05 scan.sog` (full) and a lighter copy with `-d 2200000`.
- Unzip each `.sog` into a folder (`scan_full/`, `scan/`): `meta.json` + WebP images.

## 3. Align and measure (`tools/`)
- `ply_to_npy.py` reads the splat; `level_and_align.py` levels the floor and turns the rack rows onto the X axis.
- Measure the row ends, rack depth and the 44.45 mm U grid (see the comments in `build_obj.py`).
- The 4×4 matrix that takes the scan into the model's coordinates goes in `room.json` → `scan.matrix`.

## 4. Identify devices
- Fill in `devices.json` per rack: `{"u": 17, "h": 2, "type": "Dell EMC 2U server"}`.
  Types drive the 3D model (`viewer/equipment.js` → `classify`): server (Dell/HPE/generic), switch (24/48),
  patch panel, UPS, battery, enclosure, lab equipment, shelf, chassis.
- Check against the room's asset register.

## 5. Build
- `tex.py` renders the front/rear textures; `build_obj.py` writes the OBJ, MTL and `server_room_devices.json`.

## 6. Combined view (optional)
- Follow the steps at the top of `tools/cut_shell.py` to cut the modelled devices out of the scan
  and add `scan.shell` to `room.json`. Without it, the Combined view uses the whole scan.

## 7. Register the room
Create `rooms/<id>/room.json` (copy `rooms/sligo-pod-1/room.json`):

| Key | What it is |
|---|---|
| `name`, `campus`, `location`, `description`, `captured`, `scanner` | Shown in the portal and viewer |
| `model.obj`, `model.mtl`, `model.devices` | The training model files |
| `scan.full.dir`, `scan.light.dir`, `.mb` | Unpacked SOG folders and their download sizes |
| `scan.matrix` | 16 numbers, row-major: scan → model coordinates |
| `views` | Desktop camera positions `[[x,y,z],[targetX,targetY,targetZ]]` for the view buttons |
| `vrStart`, `vrSpots` | Where VR users start and the teleport spots `[x,0,z,rotationY]` |
| `ar.centre`, `ar.tableScale` | AR: the room point placed where the user points, and the tabletop scale |
| `ar.alignA`, `ar.alignB` | AR: two floor points (`pos`) and how to find them in the real room (`label`), for lining up with the real racks |
| `vrBounds` | `[minX,minZ,maxX,maxZ]` of open floor users may teleport to beyond the modelled floor |

Add a `thumb.jpg` (about 1280×800) and an entry to `rooms/rooms.json`. The room then appears in the portal.
