#!/bin/bash
# Compose both gates on the same source clock. Keep shot decisions in Blood.
set -euo pipefail
cd "$(dirname "$0")/.."
export BLOODSHOT_DENOISE=oidn BLOODSHOT_DENOISE_QUALITY=high
export BLOODSHOT_BOUNCES=12 BLOODSHOT_SPP="${BLOODSHOT_SPP:-5}"
for gate in wide tall; do
    if [[ $gate == wide ]]; then size=800x500; else size=384x720; fi
    out="$PWD/.studio/frames/look/$gate"
    mkdir -p "$out"
    bash studio.sh run --stills "$out" --size "$size" --scale 1 --no-audio --at "${1:-f0,f110,f200,f247,f310,f396,f452,f524,f556,f591,f636,f673,f722,f768,f912,f1138}"
done
