# ATU Server Rooms – virtual training rooms

ATU's server and comms rooms, 3D-scanned and rebuilt as interactive training rooms, in the browser, in VR
and in AR. The site uses the same structure, design and editing system as the ATU Library
**Design Archive** (ATU_Digital_Archive): a hub, one catalogue per campus, and rooms added through a
**Manage rooms** form that publishes straight to this repo. The extra section is **Scenarios**.

**Live site:** https://raymondmcnally.github.io/ATU_Server_Room_Training/

See [ROADMAP.md](ROADMAP.md) for what's planned and [docs/ADDING_A_ROOM.md](docs/ADDING_A_ROOM.md)
to add another room.

## Structure (as in the Design Archive)
    index.html                     Hub: campus catalogues, live scan, intro, scenarios
    sligo/  letterkenny/  galway/  Campus catalogues: index.html + projects.json (one entry per room)
    scenarios/                     Scenarios section (reads the list from viewer/scenarios.js)
    walkthroughs/                  Walkthroughs section: a video of every scenario, with written steps
    games/                         Games section, and the laptop page for Control Room and Floor
    viewer/                        The room viewer: training model, scan, combined, bench, VR, AR, scenarios
    models/<campus>/<room>/        A room: room.json, model, scans, preview.sog (made with tools/)
    posters/<campus>/              Room thumbnails;  posters/scenarios/ scenario thumbnails
    documents/<campus>/            PDFs attached to rooms (rack elevations, safety rules, lab sheets)
    logo.png  lib/  tools/  docs/
    Start Server Rooms (Mac).command / (Windows).bat, OPEN ME FIRST.txt   run it locally

## Adding a room (per campus)
1. Make the room folder with the tools (docs/ADDING_A_ROOM.md) and upload it to `models/<campus>/`.
2. Open the campus page, click **Manage rooms** (or add `#admin` to the URL).
3. Type the room folder name: the form finds its `room.json`, fills in racks, devices, capture details,
   and loads the room so you can frame a thumbnail. Drop in a screenshot, tick the scenarios the room
   supports, add notes and documents.
4. **Publish live** (commits `projects.json`, thumbnails and PDFs to this repo; set it up once under
   **Publish setup** with a fine-grained token, Contents: read and write, on this repo only) or
   **Export for upload** and drag the zip's contents into the repo's Upload files page.

The editor keeps its settings and token separate from the Design Archive's, so publishing here never
touches the archive repo, even though both sites are on the same domain.

## Walkthroughs
`walkthroughs/index.html` has a video of every scenario from the ticket to the debrief, with its steps written beside it. Choosing a
step goes to that moment. Each video can be linked to on its own (`walkthroughs/index.html#raid`), and the `.mp4` files can be put
straight into Canvas. They have captions and no sound.
- The videos are filmed from the viewer itself by a script, so they can be made again when the viewer changes. What happens in each
  one, and every caption and written step, is in `tools/walkthroughs/scripts.py`.
- `python3 tools/walkthroughs/film.py --stills` takes one picture per step, to check first (about 20 seconds a scenario);
  `python3 tools/walkthroughs/film.py raid` films one. The page is built from `walkthroughs/walkthroughs.json`, which the script writes.
- Needs Python with Playwright, Chrome and ffmpeg, and the site running locally (`python3 -m http.server 8771`). A minute of video
  takes about ten minutes to film without a graphics card.

## Games
The games run the same faults and repairs in the same rooms. Start them from the Games page (`games/index.html`).

**Control Room and Floor** (two players, 12 to 24 minutes). One player is in the room (`viewer/index.html?game=floor`), in the
headset or on a second computer, and never sees the ticket. The other is at a laptop (`games/control.html`) with the tickets,
asset register, network records, notices, spare parts list, manual and room plan, and can't see the room.
- **No connection between the screens.** Both make the same shift from a 4-digit game code (`viewer/duo.js`). Control reads out a
  permit number to start each job in the room, and the Floor reads back a completion code, which also carries the number of
  mistakes. Both screens must have the same room chosen.
- **Three levels:** Starter (3 jobs), Standard (4) and Expert (5). From Standard on, some alarms belong to someone else and must
  be left alone: only Control's notices say which.
- **Eight kinds of job:** disk, power supply, fan, memory, UPS battery, new desk connection, lost link, unrecorded lead. Each is
  split so that neither player can finish it alone. Part numbers and records change with every code.
- Score is time + 30 s a hint + 60 s a mistake; a major incident counts as three mistakes. Teams can add themselves to the board.
- In the headset, the code, permit, spare parts and completion code screens are on the wrist panel.
- If a page is closed by accident: Control's page offers to carry on, and the Floor keys in the game code and the current permit.

**On Call** (one player, 5 or 10 minutes; `viewer/index.html?game=oncall`). One engineer, one shift, tickets that overlap. Each
ticket says how many people are cut off now and how many will be if it is left, so the player has to decide what to fix first.
- **The score is uptime:** the share of the campus's user time that wasn't lost. A hint costs 0.2% and a mistake 0.1%.
- **Three shifts:** Quiet night (4 tickets), Normal shift (7) and Bad day (10). A 4-digit shift number makes the tickets, so a
  class can all play the same shift and compare scores.
- Tickets that are left too long get worse. Lost data takes two minutes to restore, and nothing the player does speeds it up.
- The report charts the people cut off through the shift, and names the choices that cost the most.
- The tickets and time limits are in `viewer/oncall.js` (`SHIFTS`, `TICKETS`); what runs on each server and how many people use
  it is in `viewer/kinds.js` (`SERVICE`).

**Sabotage** (two teams, or one player; 10 to 20 minutes; `viewer/index.html?game=sabotage`). One team breaks the room and writes
the ticket, the other finds the faults and fixes them, and then they swap. The faster repair wins.
- **Breaking:** 10 points and up to five faults. Select a device, choose “Break it”, and pick from what can go wrong with it: from
  1 point (switched off) to 4 (two leads swapped, a loose memory module). The full list is `KINDS` in `viewer/mischief.js`.
- **Handing over:** pass on the same screen or headset; or read out the 12-digit room code, which holds the faults; or send the
  link (or its QR code), which carries the ticket too. Nothing is stored on a server. Both sides need the same room.
- **Fixing:** “Records” shows what should be plugged into the selected device, and its log. Tapping a port says where its lead goes
  and what the records say. With a lead in your hand, tapping a port in use exchanges the two leads. The game ends when every
  fault is fixed and nothing else has been left out of place.
- A hint adds 30 seconds, a mistake 1 minute, and an outage (the wrong server off, the last good power supply pulled) 3 minutes.
- **Against Ray:** the rabbit from the cardboard box does the breaking, at three levels. A 4-digit number gives everyone the same
  faults, and each level has a leaderboard. A room without an `easterEgg` in its `room.json` skips his entrance.

## Live data
Select a device to see its temperatures, on a label in the room and with the last half hour in its panel. **Live data** colours
every device by temperature and lists those outside their limits. It works in the training model, the combined view, the 3D scan and VR.
Readings are simulated, and marked so, until a sensor is given the address of a real system (a web API such as a server's Redfish,
or Modbus) and the site is run from a computer on that network: see [docs/LIVE_DATA.md](docs/LIVE_DATA.md).

## Leaderboard
The Scenarios page has a leaderboard of the fastest completed runs. Score = time + 30 s per hint + 60 s per
mistake; failed runs don't count. Students add themselves under a nickname from the debrief at the end of a run.
- **On GitHub Pages** (or any plain web server) the board is kept in each browser: good for one lab PC or a
  projector demo, but each student's own device has its own board.
- **Shared by a class:** run the site from a lab PC with **Start Server Rooms (Mac).command / (Windows).bat**,
  which start `tools/leaderboard_server.py`. Everyone opening `http://<that PC's address>:8000` shares one board,
  saved in `leaderboard-data/` on that PC. Set `LEADERBOARD_KEY` in the start script to be able to clear it
  from the page. (Headsets need https for VR, so they should keep using the GitHub Pages address for VR and AR;
  their runs then go to the headset's own board.)
- Ask students to use nicknames or initials: the board is visible to everyone using it.

## Using it in Canvas
Host the site on the web (GitHub Pages now, an ATU server later) and bring it into Canvas; don't upload it
to Canvas Files. Canvas blocks JavaScript in uploaded HTML files by default, and one room (about 180 MB)
is a large share of a course's file quota.
- **Embed a room in a Page:** open the room on its campus page → Share → *Embed in Canvas* → Copy, then paste
  into the Canvas page's HTML editor. Scenarios run inside the page.
- **Link from a module:** add the room's (or a scenario's) address as an *External URL* module item, set to open
  in a new tab.
- **VR and AR:** headsets need the room on its own page (the Full screen link), not inside Canvas's frame.
- Each room and scenario has its own address (`sligo/index.html#work/<room>`, `scenarios/index.html#scenario/<id>`)
  and a QR code, for lab sheets.
- Recording scenario results in the Canvas gradebook would need an LTI 1.3 tool (a small server, registered by
  ATU's Canvas administrators): see ROADMAP.md.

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
- Every type is **modelled in Blender** (`models/assets/`, made by `tools/blender/`), following what the scan shows of the
  real racks: servers with three bezel styles, switches with real port sockets, patch panels with punched-down
  cabling, two kinds of UPS, blade enclosures with the bay layout seen in the scan, the blue lab units, and so on.
  Computers load the full versions (about 1.8 MB for all 13), headsets and phones the light ones (1.1 MB). The **Models**
  button switches; `?detail=full|light` forces one. They are generic: no logos, not a copy of any product.
- Devices at rest in the racks are drawn together (`viewer/batch.js`), so the whole room is about 420 draw calls. A
  device is drawn on its own only while it is selected, slid out or on the bench.
- **Patch leads** (`viewer/net.js`, `viewer/patching.js`, `viewer/cables.js`). Every plugged port has a lead that goes somewhere: patch panel
  to switch, or switch to a server's network port.
  - Tap a free port: a lead is plugged in and the other end is in your hand. Tap the port for the other end, on any device.
    With a mouse or a VR controller, the lead follows the pointer, and pointing at a free port previews the route.
  - Tap a port in use: its whole route lights up, even behind the racks, with both ends labelled and the direction shown by
    moving dots. The bar gives the route in words, its length and the lead to pick (0.5, 1, 2, 3, 5 m ...), and buttons to
    go to the other end or see the whole route. Tap the port again to unplug it; Escape puts a lead away.
  - Leads run as in the real room: along to the gap at the side of the rack, up or down it, and along the top from rack to
    rack; between the rows they cross over the hot aisle.
  - The **Leads** button shows those of the selected device, all of them, or none. A selected switch or patch panel also
    lists its connections.
- Put any device **on the bench** (it slides out and lifts onto a workbench) to work on it. Removed parts
  (bezel, top cover, air shroud, heatsinks) are set down on the bench and refitted by tapping them;
  **Turn around** shows the rear. Servers follow the real order: cover → air shroud → heatsinks/memory.
- Servers on the bench are high-detail models: drive carriers with swing-out handles and labelled drives,
  control panels and information tag, backplane and SAS cables, fan cage, air shroud, CPUs under heatsinks
  with heat pipes and captive screws, memory slots with ejector clips, power regulation, chipset, CMOS
  battery, PCIe risers with cards, RAID controller, network daughter card, power supplies and rear I/O.
- **Fault-finding scenarios** (Scenarios button, `viewer/scenarios.js`). Each run injects a fault into a randomly
  chosen device and hands the student a realistic ticket that names a hostname or symptom, never a rack
  position. They find the device from hostname labels, the Devices list (asset register) and fault lights,
  then carry out the physical fix in the right order:
  - Degraded RAID array – hot-swap the failed disk
  - Power supply failure – find the amber PSU from the hot aisle and hot-swap it
  - Overheating server – replace the stopped fan
  - Memory errors – shut down, open up, reseat the named DIMM, reassemble, power on
  - UPS battery alarm – find the alarming UPS and swap the cartridge
  - New network connection – run a lead from a desk outlet's patch panel port to the named switch port
  - Server lost its network – find and reseat the loose cable
  Critical errors end the run (second disk from a degraded array, pulling the only working PSU, touching
  memory/CPUs/cards while powered, powering off the wrong server). Smaller slips are recorded as mistakes.
  Three levels of hints; a debrief gives time, hints, mistakes and learning points.
- Toggle between the 3D models and the original scan, and show the scanned rear cabling.

Device types and U positions were read from the scan and should be checked against the
room's asset register (`models/sligo/sligo-pod-1/devices.json`).

## Running it
It needs a web server (it will not run from a double-clicked file). The rooms and the viewer
are self-contained (three.js and PlayCanvas are in `lib/`); the hub's live scan and intro load three.js and
fonts from CDNs, as the Design Archive's do.

```
python3 -m http.server 8000 --bind 0.0.0.0
```
Or double-click **Start Server Rooms (Mac).command** / **(Windows).bat**. Then open
`http://<computer's IP>:8000` on any device on the network. WebXR needs HTTPS (or localhost),
so for headsets use the GitHub Pages site or another HTTPS server.

## Room folder files (`models/<campus>/<room>/`)
| File | What it is |
|---|---|
| `room.json` | The room's settings: model files, scans, alignment matrix, camera views, VR/AR spots |
| `server_room.obj` / `.mtl` | Rack and device model (metres, Y up, one object per part) |
| `server_room_devices.json` | Device list with positions, for Unity or other tools |
| `devices.json` | Device list per rack (input to the build scripts) |
| `sensors.json` | What each device measures, its limits and its simulation (docs/LIVE_DATA.md) |
| `*.jpg` | Rack face textures taken from the scan |
| `scan_full/`, `scan/` | Full and light scans (unpacked SOG: meta.json + WebP) |
| `shell_full/`, `shell/` | The same scans with the modelled devices cut out, for the Combined view |
| `preview.sog` | A small (about 3 MB) scan for the hub's live panel and intro (SOG v2 or v3) |

Other code: `viewer/equipment.js` (equipment: parts, behaviour, lights), `viewer/patching.js` and `viewer/cables.js`
(patch leads), `viewer/batch.js` (fast drawing), `viewer/scenarios.js` (scenarios),
`viewer/vr.js` (VR and AR), `viewer/live.js` and `tools/live_data.py` (live data), `lib/three/` (three.js r180), `lib/playcanvas/` (PlayCanvas 2.25), all MIT licence.

After changing anything in `viewer/` or `models/assets/`, run `python3 tools/stamp.py` before committing: it stamps the
page's scripts and models with a version, so returning visitors don't get a new page with old cached files.

## Rebuilding after correcting the device list
The scan itself (`scene.ply`, ~360 MB) is not stored here. With it in the working folder:
```
python3 tools/ply_to_npy.py scene.ply   # reads the splat
python3 tools/level_and_align.py        # levels the floor, aligns rows to X
python3 tools/tex.py                    # renders the front/rear textures
python3 tools/build_obj.py              # builds the OBJ + device JSON from devices.json
```
Run from a working folder holding `scene.ply` and a copy of the room's `devices.json`; the scripts
write to `model/` there. Copy the results into `models/<campus>/<room>/`.
