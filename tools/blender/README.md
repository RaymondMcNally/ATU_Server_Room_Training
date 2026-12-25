# Equipment models

Every device type in the viewer, built with Blender's Python module.

    pip install bpy pillow        # Blender as a Python module (Python version must match the bpy release)
    npm i -g gltfpack
    ./build.sh                    # everything; ./build.sh server1u,switch gltfpack   for some of them

| File | What it does |
|---|---|
| `devices.py` | One function per device: `server` (1U and 2U), `switch`, `patch`, `ups`, `upspack`, `enclosure`, `appliance`, `lab3u`, `lab5u`, `chassis5u`, `shelf` |
| `kit.py` | Building blocks: boxes, tubes, RJ45 sockets, fan grilles, power supplies, colours, export |
| `make_tex.py` | Draws the textures (grilles, vents, circuit board, labels, lab panels) |
| `lab_layout.py` | Where the controls sit on the blue lab panels, shared by the printed panel and the 3D knobs |

Each is made at two levels, `full` and `light`, and compressed with gltfpack into `models/assets/<name>_<level>.glb`.

Models are built in the viewer's own device coordinates (metres; x across, y up, front at z = 0). Nodes carry glTF
extras that say what they are (listed at the top of `kit.py`): a moving part and its exact name, a pivot such as a
drive handle, the fixed chassis, the shell used in the racks, insides that are only drawn on the bench, and variants
such as the bezel style. `viewer/equipment.js` (`loadAssets`, `dress`, `dressRack`) swaps them in for the plain boxes of
its built-in versions, so behaviour, lights, labels, faults and scenarios don't change. Repeated parts (drives, fans,
blades, memory) are stored once: a node called "Drive bay" serves every drive.

Shapes follow the scan and the usual layout of each kind of equipment. No logos; nothing copied from photos.
