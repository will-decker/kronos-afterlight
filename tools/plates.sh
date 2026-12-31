#!/bin/bash
# Capture hero plates and the low-bandwidth filmstrip, then expose both films.
# Invoke one task at a time on the production Mac. The Metal queue is shared.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .studio/{frames,logs,rolls} public/media
export BLOODSHOT_DENOISE=oidn BLOODSHOT_DENOISE_QUALITY=high
export BLOODSHOT_BOUNCES=16 BLOODSHOT_SPP=14
stills() {
    local dir="$1" size="$2" frames="$3"
    shift 3
    mkdir -p "$dir"
    bash studio.sh run --stills "$dir" --size "$size" --scale 1 --fps 60 --no-audio --at "$frames" "$@"
}
lake_poster() {
    local dir="$PWD/.studio/frames/$gate-posters"
    stills "$dir" "$print" f1139
    cwebp -quiet -m 6 -q 93 -sharp_yuv "$dir/f1139.png" -o "public/media/$gate-2.webp"
}
poster() {
    local dir="$PWD/.studio/frames/$gate-posters"
    mkdir -p "$dir"
    BLOODSHOT_SPP=24 stills "$dir" "$print" f0,f524
    for pair in '0 0' '1 524'; do
        set -- $pair
        cwebp -quiet -m 5 -q 91 -sharp_yuv "$dir/f$2.png" -o "public/media/$gate-$1.webp"
    done
    lake_poster
    ls -lh public/media/"$gate"-*.webp
}
strip() {
    local dir="$PWD/.studio/frames/$gate-strip" marks="" i
    local first="${1:-0}"
    for ((i=first;i<1140;i+=15)); do marks="${marks}f$i,"; done
    BLOODSHOT_SPP=4 BLOODSHOT_BOUNCES=10 stills "$dir" "$small" "${marks%,}"
    local list="$dir/tiles.ffconcat"
    echo 'ffconcat version 1.0' > "$list"
    for ((i=0;i<1140;i+=15)); do echo "file 'f$i.png'" >> "$list"; done
    ffmpeg -y -nostdin -loglevel error -f concat -safe 1 -i "$list" -vf "tile=${grid}:nb_frames=76:padding=0:margin=0" -frames:v 1 -update 1 "$dir/strip.png"
    cwebp -quiet -q 71 -m 5 "$dir/strip.png" -o "public/media/$gate-strip.webp"
    ls -lh "public/media/$gate-strip.webp"
}
render() {
    local start=$1 end=$2 roll="$PWD/.studio/rolls/$gate-$1.mov"
    if [[ ! -s "$roll" ]]; then
        echo "Exposing $gate at $size  $start through $((end-1))"
        bash studio.sh run --render "$roll" --from "f$start" --to "f$end" --size "$size" --fps 60 --backend ffmpeg --no-audio \
            > ".studio/logs/$gate-$start.log" 2>&1 || { tail -n 5 ".studio/logs/$gate-$start.log"; exit 1; }
    fi
    local check
    check=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,avg_frame_rate,nb_frames -of csv=p=0 "$roll")
    [[ "$check" == "${size/x/,},60/1,$((end-start))" ]] || { echo "Check the incomplete reel $roll $check"; exit 1; }
    echo "$gate $start checked $check"; date -u
}
for step in "$@"; do
    for gate in wide tall; do
        [[ "${GATE:-both}" == both || "${GATE:-both}" == "$gate" ]] || continue
        if [[ "$gate" == wide ]]; then
            size=1600x1000; print=2240x1400; small=320x200; grid=8x10
        else
            size=720x1350; print=1056x1980; small=192x360; grid=10x8
        fi
        case "$step" in
            posters) poster ;;
            valley) lake_poster; strip 660 ;;
            strip) strip ;;
            lens) render 0 216 ;;
            opening) render 216 396 ;;
            light) render 396 648 ;;
            lake) render 648 1140 ;;
            *) echo 'Use posters, valley, strip, lens, opening, light or lake.' >&2; exit 2 ;;
        esac
    done
done
