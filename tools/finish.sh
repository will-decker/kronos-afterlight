#!/bin/bash
# Mux the original native sound mix with the production camera takes.
# The website holds on the spectrum and adds live chapters. This clean
# film follows the original 1,140-exposure clock from start to finish.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p output/film .studio/rolls
sound=.studio/bloodshot/target/afterlight-effects.wav
[[ $(ffprobe -v error -show_entries stream=duration_ts -of csv=p=0 "$sound") == 912000 ]]
select_gate="${1:-both}"
[[ "$select_gate" == wide || "$select_gate" == tall || "$select_gate" == both ]] || exit 2
for gate in wide tall; do
    [[ "$select_gate" == both || "$select_gate" == "$gate" ]] || continue
    if [[ "$gate" == wide ]]; then
        size=1600x1000; name="KRONOS - Afterlight"
    else
        size=720x1350; name="KRONOS - Afterlight - Portrait"
    fi
    target="output/film/$name.mp4"
    temp=".studio/rolls/$gate-film.tmp.mp4"
    list=".studio/rolls/$gate-film.ffconcat"
    echo 'ffconcat version 1.0' > "$list"
    for pair in "0 216" "216 180" "396 252" "648 492"; do
        set -- $pair
        reel="$gate-$1.mov"
        info=$(ffprobe -v error -show_entries stream=width,height,pix_fmt,color_range,color_space,avg_frame_rate,nb_frames -of csv=p=0 ".studio/rolls/$reel")
        [[ "$info" == "${size/x/,},yuv444p12le,tv,bt709,60/1,$2" ]] || { echo "Check $reel ($info)";exit 1; }
        echo "file '$reel'" >> "$list"
    done
    ffmpeg -hide_banner -loglevel error -nostdin -y -xerror -f concat -safe 1 -i "$list" -i "$sound" \
      -map 0:v:0 -map 1:a:0 -vf 'setpts=N/(60*TB),scale=in_range=tv:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,setsar=1' \
      -c:v libx264 -profile:v high -preset slow -threads:v 6 -crf 16 -tune film -r 60 \
      -color_range tv -colorspace bt709 -color_trc bt709 -color_primaries bt709 \
      -c:a aac -b:a 256k -ac 2 -ar 48000 -movflags +faststart+write_colr \
      -metadata title="$name" -metadata artist="Will Decker" "$temp"
    [[ $(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 "$temp") == 1140 ]]
    mv "$temp" "$target"
    ls -lh "$target"
done
