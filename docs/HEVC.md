# Software HEVC decoder

[← README](../README.md)

Browsers only decode HEVC in hardware. For devices without that, the app can decode it in software with FFmpeg's HEVC decoder, compiled to WebAssembly (with SIMD) and run in a Web Worker. Hardware decoding is always used where it works.

The decoder is built from source; the result is committed as `src/webcodecs/hevc/build/hevc.js` (1.3 MB, loaded only for HEVC files that need it). To rebuild it, for example after changing `wasm/hevc/bridge.c` or the FFmpeg version, you need [Emscripten](https://emscripten.org/docs/getting_started/downloads.html), or Docker/Podman:

```sh
# With Emscripten installed
source /path/to/emsdk/emsdk_env.sh
wasm/hevc/build.sh

# Or in a container
podman run --rm -v "$PWD":/src:Z -w /src docker.io/emscripten/emsdk:latest wasm/hevc/build.sh
```

The script fetches FFmpeg (pinned to `n9.1`), builds only the HEVC decoder, and links it with `wasm/hevc/bridge.c`. Without `src/webcodecs/hevc/build/hevc.js` the app still builds and runs; HEVC then only plays with hardware decoding.

Limits of software decoding:

- It runs on one CPU core, so speed depends on the CPU. On a 16-thread desktop CPU it kept up with 30 fps up to 4K, including grainy 25 Mbit/s video; slower or laptop CPUs may stutter on 4K.
- 10-bit video is shown as 8-bit, and HDR isn't tone-mapped, so HDR videos look washed out.
- Only 4:2:0 video (practically all HEVC files) is supported.
- HEVC is covered by patents. Before distributing this decoder publicly, check whether you need a license.
