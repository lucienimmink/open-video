#!/bin/sh
# Generates the test videos with FFmpeg. They are committed, so the tests
# don't need FFmpeg; run this only to change them.
#   native.mp4  H.264 + AAC, 20 s: plays in the <video> element; long enough
#               to test resuming (which skips the first 5 and last 10 s)
#   sample.ts   MPEG-TS: the element can't open it, so it plays with WebCodecs
#   ac3.mkv     H.264 + AC-3: AC-3 audio is decoded in WebAssembly
#   hevc.mp4    H.265: hardware decoding, or the software (WebAssembly) decoder
#   anamorphic.mp4  H.264, no audio, stored as 320×180 but shown as 427×180
#   mpeg2.mkv   MPEG-2 video, no audio: browsers can't decode it
#   live0-9.ts  one 10 s MPEG-TS video in 1 s HLS segments; the tests write the
#               playlists (tests/e2e/streams.spec.js)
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
ff -f lavfi -i "$VIDEO:duration=3" -vf setsar=4/3 $H264 -an \
  -movflags +faststart anamorphic.mp4
ff -f lavfi -i "$VIDEO:duration=1" -c:v mpeg2video -q:v 20 -an mpeg2.mkv
ff -f lavfi -i "$VIDEO:duration=10" -f lavfi -i "$AUDIO:duration=10" \
  $H264 -c:a aac -b:a 24k -ac 1 -f hls -hls_time 1 -hls_list_size 0 \
  -hls_segment_filename 'live%d.ts' live.m3u8
rm live.m3u8 # the tests make their own
ls -l live?.ts native.mp4 sample.ts ac3.mkv hevc.mp4 anamorphic.mp4 mpeg2.mkv
