# Roadmap

## Done
- Interactive training model of the Sligo contained pod (88 devices) from a PortalCam scan
- 3D scan view (PlayCanvas) aligned to the model
- High-detail servers on a workbench; assembly order and set-aside parts
- Seven fault-finding scenarios with hints, mistakes, critical errors and debriefs
- Site restructured like the ATU Library Design Archive: hub, campus catalogues, Manage rooms editor, Scenarios section
- Combined view: scanned room with the interactive models in its racks
- Scenario leaderboard (per browser, or shared via tools/leaderboard_server.py)
- AR (passthrough): tabletop, full size, aligned to the real racks
- Every device type modelled in Blender, full versions for browsers and light ones for headsets
- Patch leads: plug in, trace, unplug and re-route between any two ports; routes and lead lengths shown; also in VR
- Racks drawn in about 420 calls (was about 2,000), for headset frame rate
- Walkthroughs: a filmed video of every scenario, with written steps (tools/walkthroughs)
- Game: Control Room and Floor (two players, joined only by numbers read aloud)
- Game: On Call (one player, overlapping tickets, scored on uptime)
- Game: Sabotage (two teams break and repair the room in turn, or one player against Ray the rabbit)
- Name plates on the racks, front and back; "Read label" moves in close to a device's label
- Live data: temperatures on the devices and a heat map, simulated or read from a real system (docs/LIVE_DATA.md)
- VR stage 1 (WebXR): room-scale, teleport, snap turn, controller and hand-pinch rays, wrist panel

## Next
- [ ] Check with the lecturers: A2 U40, A5 U38 and A5 U41 look like cable managers in the scan, not devices
- [ ] Replace the made-up patching with the room's real patching record, if there is one
- [ ] Live data: connect the first real sensors; check the limits in sensors.json; add BACnet, SNMP or MQTT if the systems need it
- [ ] Test VR and AR on Quest 3 in the XR room; tune panel position, ray length, text size
- [ ] Try AR alignment in the real server room; add QR-code alignment if the two-point method drifts
- [ ] VR stage 2: grab-and-place parts by hand, physical buttons, mixed-reality passthrough placement
- [ ] VR stage 3: shared multi-user sessions over the XR room VLAN, instructor view and projector mirror
- [ ] 3D scan in VR (PlayCanvas WebXR viewer or a lighter in-scene splat)
- [ ] Exact device models once the computing lecturers confirm makes and models
- [ ] More scenarios (switch PSU, blade swap, trace a mystery lead, tidy a badly patched rack, labelling audit)
- [ ] Scenario results log for lecturers (export per student); a shared leaderboard on an https server so headsets join it too
- [ ] Canvas: ask ATU's Canvas team to allow embedding from the site's domain; later, an LTI 1.3 tool to send scenario results to the gradebook
- [ ] Second server room (L3 scan trial)
