#!/usr/bin/env bash
# Builds the software HEVC decoder: FFmpeg's HEVC decoder compiled to
# WebAssembly (with SIMD), plus bridge.c. Output: src/webcodecs/hevc/build/hevc.js,
# an ES module with the WebAssembly inlined. Commit the output; the app works
# without it, but then HEVC only plays where the device decodes it in hardware.
#
# Needs Emscripten (emcc) on the PATH, e.g. from https://emscripten.org/docs/getting_started/downloads.html
#   source /path/to/emsdk/emsdk_env.sh && wasm/hevc/build.sh
# or in a container, from the repo root:
#   podman run --rm -v "$PWD":/src -w /src docker.io/emscripten/emsdk:latest wasm/hevc/build.sh
set -euo pipefail

FFMPEG_VERSION=n9.1
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$ROOT/wasm/hevc/.build"
FFMPEG="$WORK/ffmpeg-$FFMPEG_VERSION"
OUT="$ROOT/src/webcodecs/hevc/build"
JOBS="$(nproc 2>/dev/null || echo 4)"

mkdir -p "$WORK" "$OUT"
if [ ! -d "$FFMPEG" ]; then
  git clone --depth 1 --branch "$FFMPEG_VERSION" https://github.com/FFmpeg/FFmpeg.git "$FFMPEG"
fi

cd "$FFMPEG"
emconfigure ./configure \
  --target-os=none \
  --arch=wasm \
  --enable-cross-compile \
  --disable-x86asm \
  --disable-inline-asm \
  --disable-programs \
  --disable-doc \
  --disable-debug \
  --disable-all \
  --disable-everything \
  --disable-autodetect \
  --disable-pthreads \
  --disable-runtime-cpudetect \
  --enable-avcodec \
  --enable-decoder=hevc \
  --cc=emcc \
  --cxx=em++ \
  --ar=emar \
  --ranlib=emranlib \
  --extra-cflags="-DNDEBUG -O3 -msimd128 -flto" \
  --extra-ldflags="-O3 -flto"
emmake make -j"$JOBS"

emcc "$ROOT/wasm/hevc/bridge.c" \
  "$FFMPEG/libavcodec/libavcodec.a" \
  "$FFMPEG/libavutil/libavutil.a" \
  -I"$FFMPEG" \
  -s MODULARIZE=1 \
  -s EXPORT_ES6=1 \
  -s SINGLE_FILE=1 \
  -s ENVIRONMENT=worker \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s INITIAL_MEMORY=64MB \
  -s FILESYSTEM=0 \
  -s SUPPORT_LONGJMP=0 \
  -s EXPORTED_RUNTIME_METHODS=cwrap,HEAPU8 \
  -s EXPORTED_FUNCTIONS=_malloc,_free \
  -msimd128 \
  -flto \
  -O3 \
  -o "$OUT/hevc.js"

echo "Built $OUT/hevc.js ($(du -h "$OUT/hevc.js" | cut -f1))"
