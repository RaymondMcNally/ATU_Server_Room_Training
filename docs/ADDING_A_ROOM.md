# Adding a server room

A room is a folder in `models/<campus>/` plus one entry in that campus's `projects.json`, which you add
with the campus page's **Manage rooms** form, exactly as works are added to the Design Archive.
The shared viewer (`viewer/index.html?room=<campus>/<room>`) reads everything else from the room's `room.json`.

## 1. Capture
- Scan the room with an XGRIDS PortalCam or Lixel L3 (or any scanner that gives a Gaussian splat `.ply`).
  Walk both faces of every rack row and the hot aisle; slow passes close to the racks give readable labels.
- Note the room name, campus, location and scan date. Check with the room's owners what may be shown publicly.

## 2. Prepare the splat
- Convert to SOG for the web with PlayCanvas splat-transform:
  `splat-transform scene.ply scan.sog` (full) and a lighter copy with `-d 2200000`.
- Unzip each `.sog` into a folder (`scan_full/`, `scan/`): `meta.json` + WebP images.

## 3. Align and measure (`tools/`)
- `ply_to_npy.py` reads the splat; `level_and_align.py` levels the floor and turns the rack rows onto the X axis.
- Measure the row ends, rack depth and the 44.45 mm U grid (see the comments in `build_obj.py`).
- The 4×4 matrix that takes the scan into the model's coordinates goes in `room.json` → `scan.matrix`.

## 4. Identify devices
- Fill in `devices.json` per rack: `{"u": 17, "h": 2, "type": "Dell EMC 2U server"}`.
  Types drive the 3D model (`viewer/equipment.js` → `classify`): server (Dell/HPE/generic), switch (24/48),
  patch panel, UPS, battery, enclosure, lab equipment, shelf, chassis. The detailed model is picked from the type
  and height; an unusual size falls back to a plainer built-in one.
- An enclosure can have a `bays` entry: two rows of eight, top row first, `B` blade, `S` storage, `-` blank,
  e.g. `"bays": "B-BB--SS/----SSSS"`.
- Patch leads are made up from the switches, patch panels and servers in the list; nothing to add.
- Check against the room's asset register.

## 5. Build
- `tex.py` renders the front/rear textures; `build_obj.py` writes the OBJ, MTL and `server_room_devices.json`.

## 6. Combined view (optional)
- Follow the steps at the top of `tools/cut_shell.py` to cut the modelled devices out of the scan
  and add `scan.shell` to `room.json`. Without it, the Combined view uses the whole scan.

## 7. Preview scan for the home page
- `python3 tools/make_preview.py scene.ply models/<campus>/<room>` crops the scan to the room, takes off
  the ceiling and writes `preview.sog` (about 260,000 splats, 3 MB) and sets `"preview"` in `room.json`.
- Use the current splat-transform. The home page reads SOG version 2 and version 3 (version 3 is what
  splat-transform 3.5 and later write).

## 8. room.json
Copy `models/sligo/sligo-pod-1/room.json` and change:

| Key | What it is |
|---|---|
| `name`, `location`, `description`, `captured`, `scanner` | Read by Manage rooms to fill in the form |
| `model.obj`, `model.mtl`, `model.devices` | The training model files |
| `sensors` | `sensors.json`: what each device measures, for Live data (optional; [LIVE_DATA.md](LIVE_DATA.md)). The Sligo room's can be copied |
| `scan.full.dir`, `scan.light.dir`, `.mb` | Unpacked SOG folders and their download sizes |
| `scan.shell` | The cut-out scans for the Combined view (optional) |
| `scan.matrix` | 16 numbers, row-major: scan → model coordinates |
| `preview` | `preview.sog`: the small scan for the home page |
| `views` | Desktop camera positions `[[x,y,z],[targetX,targetY,targetZ]]` for the view buttons |
| `vrStart`, `vrSpots` | Where VR users start and the teleport spots `[x,0,z,rotationY]` |
| `vrBounds` | `[minX,minZ,maxX,maxZ]` of open floor users may teleport to beyond the modelled floor |
| `ar.centre`, `ar.tableScale` | AR: the room point placed where the user points, and the tabletop scale |
| `ar.alignA`, `ar.alignB` | AR: two floor points (`pos`) and how to find them in the real room (`label`) |

## 9. Upload and add it to the catalogue
- Upload the room folder to `models/<campus>/` in the repo (GitHub's Upload files page, or git).
  Files over 100 MB can't go to GitHub: keep scans unpacked (each WebP is well under that).
- Open the campus page → **Manage rooms** → type the folder name. The form checks the folder, fills in
  racks, devices and capture details, and loads the room. Frame a view, screenshot it and drop it in as the
  thumbnail; tick the scenarios the room supports; tick **Show in the home page intro** if it should be one
  of the rooms the logo turns into. **Publish live** or **Export for upload**.
- A new campus: copy a campus folder (e.g. `galway/`), change the `SITE` block and `MODELS_BASE` at the top
  of its `index.html`, and add it to `CATALOGUES` and `INTRO_CATALOGUES` in the hub, and to `CAMPUSES` in
  `scenarios/index.html`.
