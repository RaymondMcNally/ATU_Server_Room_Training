# ATU Server Rooms – virtual training rooms

A portal of interactive server rooms for hands-on IT training. Each room is rebuilt from a 3D Gaussian
Splat scan into a working model that students can explore in a browser or in VR.

**Live portal:** https://raymondmcnally.github.io/ATU_Server_Room_Training/
**First room:** the Sligo contained pod (two rows of five 42U racks, XGRIDS PortalCam scan) –
`viewer/?room=sligo-pod-1`

See [ROADMAP.md](ROADMAP.md) for what's planned and [docs/ADDING_A_ROOM.md](docs/ADDING_A_ROOM.md)
to add another room.

## VR (stage 1)
Open the room in the **Meta Quest browser** and press **Enter VR** (WebXR).
- Walk around the room for real (room-scale), or point at the floor and pull the trigger to teleport.
- Right thumbstick left/right: turn 30°.
- Point and pull the trigger (or pinch, with hand tracking) to select a device or operate a part –
  the same actions as clicking with the mouse.
- The wrist panel (left hand) shows the selected device with **Work on bench / Turn around / Return to rack**,
  the scenario list, the ticket, hints and the debrief, and jump points for Row A, Row B and the hot aisle.
- The 3D scan view is desktop-only for now; VR uses the training model.

## AR (passthrough)
On a Quest 3 (or an Android phone with Chrome), press **Enter AR**. The training model appears in your real
surroundings; use the wrist panel to move it:
- **Tabletop** – a 1:15 miniature of the room set down on a table (or the floor). It starts this way.
- **Full size** – the room at real size on the floor, with Row A facing you. Walk around and into the aisles.
- **Align racks** – line the model up with the real racks: stand facing Row A and point at the floor at the
  left front corner of rack A1, then the right front corner of rack A5. The panel reports the measured
  distance against the model's (4.00 m) so a bad pick is obvious. Then every server, label and fault scenario
  sits on the real kit.
Selecting, the bench and the scenarios work in every placement. On Quest, tables are found by the headset's
room setup (Space Setup); without it, points land on the floor.

## What it does
- **Combined** view: the scanned room (walls, containment, rack frames, cabling) with the interactive models
  sitting in its racks. The scanned devices are cut out of this copy of the scan (`tools/cut_shell.py`), and the
  model's rack frames and floor are drawn invisibly so the scanned posts hide what's behind them.
- Switch between the **training model** and the **3D scan** (Gaussian splat, rendered with PlayCanvas, the SuperSplat engine).
  The scan is aligned to the model, so devices can still be tapped and identified in scan view.
- Every rack, rail set and device is a separate, clickable object (89 devices).
- Tap a device to see its rack, U position, type and size, and slide it out on its rails.
- Every identified device is an interactive 3D model (`viewer/equipment.js`): Dell-style, HPE-style and
  generic 1U/2U servers, 24/48-port switches, patch panels, UPS units and battery pack, the 10U blade
  enclosure, lab trainers, the 5U chassis, the network shelf and generic appliances.
- Put any device **on the bench** (it slides out and lifts onto a workbench) to work on it. Removed parts
  (bezel, top cover, air shroud, heatsinks) are set down on the bench and refitted by tapping them;
  **Turn around** shows the rear. Servers follow the real order: cover → air shroud → heatsinks/memory.
- Servers on the bench are high-detail models: drive carriers with swing-out handles and labelled drives,
  control panels and information tag, backplane and SAS cables, fan cage, air shroud, CPUs under heatsinks
  with heat pipes and captive screws, memory slots with ejector clips, power regulation, chipset, CMOS
  battery, PCIe risers with cards, RAID controller, network daughter card, power supplies and rear I/O.
  Switch and patch-panel ports can be patched in the rack.
- **Fault-finding scenarios** (Scenarios button, `viewer/scenarios.js`). Each run injects a fault into a randomly
  chosen device and hands the student a realistic ticket that names a hostname or symptom, never a rack
  position. They find the device from hostname labels, the Devices list (asset register) and fault lights,
  then carry out the physical fix in the right order:
  - Degraded RAID array – hot-swap the failed disk
  - Power supply failure – find the amber PSU from the hot aisle and hot-swap it
  - Overheating server – replace the stopped fan
  - Memory errors – shut down, open up, reseat the named DIMM, reassemble, power on
  - UPS battery alarm – find the alarming UPS and swap the cartridge
  - New network connection – patch a desk outlet to the named switch port
  - Server lost its network – find and reseat the loose cable
  Critical errors end the run (second disk from a degraded array, pulling the only working PSU, touching
  memory/CPUs/cards while powered, powering off the wrong server). Smaller slips are recorded as mistakes.
  Three levels of hints; a debrief gives time, hints, mistakes and learning points.
- Toggle between the 3D models and the original scan, and show the scanned rear cabling.

Device types and U positions were read from the scan and should be checked against the
room's asset register (`rooms/sligo-pod-1/devices.json`).

## Running it
It needs a web server (it will not run from a double-clicked file). Everything, including
three.js, is in the repo, so it works offline.

```
python3 -m http.server 8000 --bind 0.0.0.0
```
Then open `http://<computer's IP>:8000` on any device on the network. WebXR needs HTTPS (or localhost),
so for headsets use the GitHub Pages site or another HTTPS server.

## Files
| Path | What it is |
|---|---|
| `index.html` | Portal: lists the rooms from `rooms/rooms.json` |
| `viewer/index.html` | Shared room viewer (`?room=<id>`) |
| `viewer/equipment.js` | Procedural rack equipment with interactive parts |
| `viewer/scenarios.js` | Fault-finding scenarios |
| `viewer/vr.js` | WebXR mode: teleport, snap turn, controller rays, wrist panel |
| `rooms/rooms.json` | The list of rooms shown in the portal |
| `rooms/<id>/room.json` | One room's settings: model files, scan, alignment matrix, camera views, VR spots |
| `rooms/<id>/server_room.obj` / `.mtl` | Rack and device model (metres, Y up, one object per part) |
| `rooms/<id>/server_room_devices.json` | Device list with positions, for Unity or other tools |
| `rooms/<id>/devices.json` | Device list per rack (input to the build scripts) |
| `rooms/<id>/*.jpg` | Textures taken from the scan, and the portal thumbnail |
| `rooms/<id>/scan_full/`, `scan/` | Full and light scans (unpacked SOG: meta.json + WebP) |
| `rooms/<id>/shell_full/`, `shell/` | The same scans with the modelled devices cut out, for the Combined view |
| `lib/three/` | three.js r180 (MIT licence) |
| `lib/playcanvas/` | PlayCanvas engine 2.25 for the scan view (MIT licence) |
| `tools/` | Scripts that rebuild a room's model from its scan |

## Rebuilding after correcting the device list
The scan itself (`scene.ply`, ~360 MB) is not stored here. With it in the working folder:
```
python3 tools/ply_to_npy.py scene.ply   # reads the splat
python3 tools/level_and_align.py        # levels the floor, aligns rows to X
python3 tools/tex.py                    # renders the front/rear textures
python3 tools/build_obj.py              # builds the OBJ + device JSON from devices.json
```
Run from a working folder holding `scene.ply` and a copy of the room's `devices.json`; the scripts
write to `model/` there. Copy the results into `rooms/<id>/`.
