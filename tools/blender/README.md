# Modelled 2U server

`build_server2u.py` builds the Dell-style 2U server used by the viewer, in Blender's Python module (`pip install bpy`):

    python3 make_tex.py                      # draws the textures into tex/ (hex grilles, perforated metal, board, labels)
    python3 build_server2u.py full  server2u_full.glb  tex
    python3 build_server2u.py light server2u_light.glb tex
    gltfpack -i server2u_full.glb  -o ../../models/assets/server2u_full.glb  -cc -kn -ke -km
    gltfpack -i server2u_light.glb -o ../../models/assets/server2u_light.glb -cc -kn -ke -km

The model is built in the viewer's own device coordinates, and every moving part is a separate node whose
glTF extras give its exact part name (`role: part`), its pivots (`role: sub`, `key: handle|latch|rotor`;
`role: clip` for memory clips), the fixed chassis (`role: static`) and the outer shell used in the racks
(`role: exterior`). `viewer/equipment.js` (`loadServerAsset`, `assetBench`, `assetRack`) swaps these in for the
plain boxes of the procedural model, so parts, lights, labels, faults and scenarios keep working unchanged.
Textures are drawn by `make_tex.py`; nothing is copied from manufacturers' photos and there are no logos.
