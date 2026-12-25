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
- Modelled Dell 2U server (Blender), full version for browsers and a light one for headsets
- VR stage 1 (WebXR): room-scale, teleport, snap turn, controller and hand-pinch rays, wrist panel

## Next
- [ ] Model the other server types (1U, HPE-style) the same way if the 2U works well in class
- [ ] Test VR and AR on Quest 3 in the XR room; tune panel position, ray length, text size
- [ ] Try AR alignment in the real server room; add QR-code alignment if the two-point method drifts
- [ ] Merge static rack geometry to raise VR frame rate
- [ ] VR stage 2: grab-and-place parts by hand, physical buttons, mixed-reality passthrough placement
- [ ] VR stage 3: shared multi-user sessions over the XR room VLAN, instructor view and projector mirror
- [ ] 3D scan in VR (PlayCanvas WebXR viewer or a lighter in-scene splat)
- [ ] Exact device models once the computing lecturers confirm makes and models
- [ ] More scenarios (switch PSU, blade swap, cable tracing, labelling audit)
- [ ] Scenario results log for lecturers (export per student); a shared leaderboard on an https server so headsets join it too
- [ ] Canvas: ask ATU's Canvas team to allow embedding from the site's domain; later, an LTI 1.3 tool to send scenario results to the gradebook
- [ ] Second server room (L3 scan trial)
