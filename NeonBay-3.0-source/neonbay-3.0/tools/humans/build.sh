#!/bin/bash
# NEON BAY 3.0 human assets: roster -> ara3d export -> pack (LODs, atlas, clips) -> gltfpack -> bundle
# needs: /tmp/ext/ara3d (MIT CLI) and /tmp/ext/ara3d-data/package/assets (CC0 data) extracted from npm
set -e
cd "$(dirname "$0")/../.."
W=${W:-/tmp/arawork}
export ARA3D_DATA=${ARA3D_DATA:-/tmp/ext/ara3d-data/package/assets} ARA3D_CACHE=$W/cache
CLI=/tmp/ext/ara3d/package/dist/cli.js
if [ "$1" != "pack" ]; then
  python3 -I tools/humans/roster.py $W/roster
  args=""; for f in $W/roster/*.json; do [ "$(basename $f)" = roster.json ] || args="$args --params $f"; done
  node $CLI export $args --out $W/roster/out > $W/export.log 2>&1
  node $CLI export --params tools/humans/ref.json --animations $(cat tools/humans/clips.txt) --out $W/anim/out >> $W/export.log 2>&1
fi
python3 -I tools/humans/pack_humans.py $W/roster/out $W/roster/roster.json $W/anim/out/ref.glb $W/pack
mkdir -p $W/packc
for f in $W/pack/*.raw.glb; do
  b=$(basename $f .raw.glb)
  if [ "$b" = anims ]; then node node_modules/gltfpack/cli.js -i $f -o $W/packc/$b.glb -cc -kn -ke -af 30 -ar 14 > /dev/null
  else node node_modules/gltfpack/cli.js -i $f -o $W/packc/$b.glb -cc -kn -km -ke -kv -vtf -vp 14 > /dev/null; fi
done
python3 -I tools/humans/bundle.py $W/pack $W/packc src/assets/humans.bin
ls -la src/assets/humans.bin
