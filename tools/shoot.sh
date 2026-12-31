#!/bin/bash
# Keep each partial RGB roll until its media and frame counts pass. Only
# one render runs at a time, and completed rolls are safe to reuse.
set -euo pipefail
cd "$(dirname "$0")/.."
for pair in 'lens 0' 'opening 216' 'light 396' 'lake 648'; do
    set -- $pair
    for gate in wide tall; do
        GATE="$gate" bash tools/plates.sh "$1"
        GATE="$gate" node tools/encode.mjs "$2"
    done
done
node tools/encode.mjs final
