#!/bin/bash
# Only the portion of the field after the last crown needs a second exposure.
# The virtual shutter is held open on the same pose while 212 spectral rays
# are retraced at each of 21 widths. The browser blends adjacent samples.
set -euo pipefail
cd "$(dirname "$0")/.."
export BLOODSHOT_DENOISE=oidn BLOODSHOT_DENOISE_QUALITY=high
export BLOODSHOT_BOUNCES=16 BLOODSHOT_SPP=12
for gate in wide tall; do
    if [[ $gate == wide ]]; then
        size=1440x900
        crop=504:702:936:198
    else
        size=672x1260
        crop=504:630:168:630
    fi
    dir="$PWD/.studio/frames/$gate-fan"
    mkdir -p "$dir"
    if [[ ! -s "$dir/f20.png" ]]; then
        bash studio.sh run --stills "$dir" --size "$size" --scale 1 --fps 60 --no-audio \
            --at f0,f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13,f14,f15,f16,f17,f18,f19,f20 --set variants=1
    fi
    ffmpeg -y -nostdin -loglevel error -i "$dir/f%d.png" -vf "crop=$crop,tile=7x3:nb_frames=21:padding=0:margin=0" -frames:v 1 -update 1 "$dir/fan.png"
    cwebp -quiet -m 5 -q 91 -sharp_yuv "$dir/fan.png" -o "public/media/$gate-fan.webp"
    ls -lh "public/media/$gate-fan.webp"
done
