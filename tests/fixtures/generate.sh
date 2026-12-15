#!/bin/sh
# Generates the test videos with FFmpeg. They are committed, so the tests
# don't need FFmpeg; run this only to change them.
#   native.mp4  H.264 + AAC, 20 s: plays in the <video> element; long enough
#               to test resuming (which skips the first 5 and last 10 s)
#   sample.ts   MPEG-TS: the element can't open it, so it plays with WebCodecs
#   ac3.mkv     H.264 + AC-3: AC-3 audio is decoded in WebAssembly
#   hevc.mp4    H.265: hardware decoding, or the software (WebAssembly) decoder
#   tracks.mkv  two video tracks (320×180, and 160×90 named "Small") and two
#               audio tracks (English 440 Hz, Dutch 880 Hz): track switching
set -eu
cd "$(dirname "$0")"

VIDEO="testsrc2=size=320x180:rate=25"
AUDIO="sine=frequency=440:sample_rate=48000"
H264="-c:v libx264 -preset veryslow -crf 38 -pix_fmt yuv420p -g 25"
ff() { ffmpeg -hide_banner -loglevel error -y "$@"; }

ff -f lavfi -i "$VIDEO:duration=20" -f lavfi -i "$AUDIO:duration=20" \
  $H264 -c:a aac -b:a 24k -ac 1 -movflags +faststart native.mp4
ff -f lavfi -i "$VIDEO:duration=6" -f lavfi -i "$AUDIO:duration=6" \
  $H264 -c:a aac -b:a 24k -ac 1 -f mpegts sample.ts
ff -f lavfi -i "$VIDEO:duration=6" -f lavfi -i "$AUDIO:duration=6" \
  $H264 -c:a ac3 -b:a 64k -ac 1 ac3.mkv
ff -f lavfi -i "$VIDEO:duration=6" -f lavfi -i "$AUDIO:duration=6" \
  -c:v libx265 -preset medium -crf 38 -pix_fmt yuv420p -tag:v hvc1 \
  -x265-params log-level=error:keyint=25 \
  -c:a aac -b:a 24k -ac 1 -movflags +faststart hevc.mp4
ff -f lavfi -i "$VIDEO:duration=8" -f lavfi -i "testsrc2=size=160x90:rate=25:duration=8" \
  -f lavfi -i "$AUDIO:duration=8" -f lavfi -i "sine=frequency=880:sample_rate=48000:duration=8" \
  -map 0 -map 1 -map 2 -map 3 $H264 -c:a aac -b:a 24k -ac 1 \
  -metadata:s:v:1 title=Small \
  -metadata:s:a:0 language=eng -metadata:s:a:1 language=nld \
  -disposition:a:0 default -disposition:a:1 0 tracks.mkv
ls -l native.mp4 sample.ts ac3.mkv hevc.mp4 tracks.mkv
