#!/bin/bash
# Validate the files people will play, including the AAC round-trip.
set -euo pipefail
cd "$(dirname "$0")/.."
stem="KRONOS - Afterlight"
case "${1:-}" in
    wide) file="$PWD/output/film/$stem.mp4"; size=1600x1000 ;;
    tall) file="$PWD/output/film/$stem - Portrait.mp4"; size=720x1350 ;;
    *) echo 'Usage: bash tools/check-film.sh wide | tall' >&2; exit 2 ;;
esac
mkdir -p .studio/qa proof/film
audit=$(mktemp -d "$PWD/.studio/qa/$1.XXXXXXXX")
mkdir "$audit/frames"
report="$PWD/proof/film/$1.json"
echo "Decoding $file"
ffprobe -v error -show_streams -show_format -of json "$file" > "$PWD/proof/film/$1-media.json"
jq -e --arg size "$size" '
  (.streams | length == 2)
  and (.streams[0] | .codec_name=="h264" and .avg_frame_rate=="60/1"
      and .nb_frames=="1140" and .duration=="19.000000" and .pix_fmt=="yuv420p"
      and .color_range=="tv" and .color_space=="bt709" and .color_primaries=="bt709"
      and .color_transfer=="bt709" and ((.width|tostring)+"x"+(.height|tostring))==$size)
  and (.streams[1] | .codec_name=="aac" and .channels==2 and .sample_rate=="48000"
      and .duration=="19.000000")
' "$PWD/proof/film/$1-media.json" > /dev/null
# Decode the actual MP4. Trim any AAC encoder padding after the last video frame.
ffmpeg -v error -xerror -nostdin -i "$file" \
    -map 0:v:0 -fps_mode passthrough -pix_fmt rgb24 -compression_level 1 -start_number 0 "$audit/frames/%06d.png" \
    -map 0:a:0 -af atrim=end_sample=912000 -c:a pcm_s24le "$audit/mix.wav"
# The almost-stationary product portrait is intentional at 2.70–3.40 s.
# Check every decoded frame, including this hold, for exact duplicates.
ffmpeg -v error -xerror -nostdin -i "$file" -map 0:v:0 -an -fps_mode passthrough \
    -f framehash -hash sha256 "$audit/frames.sha256"
unique=$(awk '/^0,/ {print $NF}' "$audit/frames.sha256" | LC_ALL=C sort -u | wc -l | tr -d ' ')
echo "Unique decoded frames: $unique"
[[ "$unique" == 1140 ]]
echo "Running Bloodshot picture and sound checks on $audit"
bash studio.sh qa --frames "$audit/frames" --fps 60 --strict-small-patch --strict-health --hold 2.70..3.40 --flicker \
    --cues 'clasp:3.43,first:6.794,second:6.985,third:7.177,fourth:7.523,fifth:7.703,sixth:7.886,seventh:8.079,opening:11.65' \
    --audio "$audit/mix.wav" --sections "focus:0:3.3,mechanism:3.3:6.2,light:6.2:9.1,passage:9.1:11.7,shore:11.7:19" \
    --json > "$report" || { jq '{passed, picture:.picture | del(.frames_detail,.frames_data,.metrics),audio:.audio.checks}' "$report" | head -c 1460; exit 1; }
jq '{passed, frames:.picture.frames, flashes:.picture.flash_violations, warnings:.picture.warning_count,
    sound:.audio.checks, loudness:.audio.integrated_lufs, peak:.audio.true_peak_dbtp}' "$report"
jq -e '.passed and .picture.frames==1140 and .audio.frames==912000' "$report" > /dev/null
echo "Passed. The decoded frames are in $audit"
