# ATU Server Room Training

An interactive 3D model of an ATU training server room pod (two rows of five 42U racks),
rebuilt from an XGRIDS PortalCam 3D Gaussian Splat scan.

**Live site:** https://raymondmcnally.github.io/ATU_Server_Room_Training/

## What it does
- Switch between the **training model** and the **3D scan** (Gaussian splat, rendered with PlayCanvas, the SuperSplat engine).
  The scan is aligned to the model, so devices can still be tapped and identified in scan view.
- Every rack, rail set and device is a separate, clickable object (89 devices).
- Tap a device to see its rack, U position, type and size, and slide it out on its rails.
- Every identified device is an interactive 3D model (`equipment.js`): Dell-style, HPE-style and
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
- **Fault-finding scenarios** (Scenarios button, `scenarios.js`). Each run injects a fault into a randomly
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
room's asset register (`tools/devices.json`).

## Running it
It needs a web server (it will not run from a double-clicked file). Everything, including
three.js, is in the repo, so it works offline.

```
python3 -m http.server 8000 --bind 0.0.0.0
```
Then open `http://<computer's IP>:8000` on any device on the network (e.g. Quest headsets).

## Files
| File | What it is |
|---|---|
| `index.html` | Viewer |
| `equipment.js` | Procedural rack equipment with interactive parts |
| `server_room.obj` / `.mtl` | Rack and device model (metres, Y up, one object per part) |
| `server_room_devices.json` | Device list with positions, for Unity or other tools |
| `*.jpg` | Textures taken from the scan |
| `scan_full/` | The full scan, 6.45M Gaussians (unpacked SOG: meta.json + WebP) |
| `scan/` | Light copy, 2.2M Gaussians, default on phones and headsets |
| `lib/three/` | three.js r180 (MIT licence) |
| `lib/playcanvas/` | PlayCanvas engine 2.25 for the scan view (MIT licence) |
| `tools/` | Scripts that rebuild the model from the scan |

## Rebuilding after correcting the device list
The scan itself (`scene.ply`, ~360 MB) is not stored here. With it in the working folder:
```
python3 tools/ply_to_npy.py scene.ply   # reads the splat
python3 tools/level_and_align.py        # levels the floor, aligns rows to X
python3 tools/tex.py                    # renders the front/rear textures
python3 tools/build_obj.py              # builds the OBJ + device JSON from tools/devices.json
```
(Run from the folder holding the scripts' outputs; paths in the scripts are relative.)
