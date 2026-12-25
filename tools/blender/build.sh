#!/bin/sh
# Rebuild every equipment model into models/assets/. Needs: pip install bpy pillow ; npm i gltfpack
# usage: ./build.sh [device,device|all] [path to gltfpack]
cd "$(dirname "$0")" || exit 1
WHICH=${1:-all}; PACK=${2:-gltfpack}; T=$(mktemp -d); mkdir -p "$T/tex" ../../models/assets
python3 make_tex.py "$T/tex" || exit 1
for L in full light; do python3 devices.py "$WHICH" $L "$T" "$T/tex" | grep MODEL; done
for f in "$T"/*.glb; do "$PACK" -i "$f" -o "../../models/assets/$(basename "$f")" -cc -kn -ke -km -vc 12 || exit 1; done
rm -rf "$T"; ls -la ../../models/assets
