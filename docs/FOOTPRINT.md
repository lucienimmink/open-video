# Footprint

[← README](../README.md)

Open Video is small and light: no framework, no dependencies in the browser besides [Mediabunny](https://mediabunny.dev) and, only for making subtitles, [Transformers.js](https://huggingface.co/docs/transformers.js), and nothing loaded before it's needed.

| What                                 | Size (gzip)                                                              |
| ------------------------------------ | ------------------------------------------------------------------------ |
| Start screen (HTML, CSS, JavaScript) | **30 KB** (92 KB uncompressed)                                           |
| File inspection, WebCodecs player    | 120 KB, loaded when the first video is opened                            |
| AC-3 / E-AC-3 audio decoder          | 305 KB, only for videos with Dolby Digital audio                         |
| Enhanced upscaling                   | 4 KB, loaded when it is turned on                                        |
| Neural upscaling                     | 35 KB more, loaded when it is turned on                                  |
| Watching together                    | 4 KB, loaded when it's first used                                        |
| Software HEVC decoder                | 377 KB, only for HEVC on devices without hardware                        |
| Making subtitles                     | 280 to 800 MB, when it's first used                                      |
| Installed for offline use            | 3.4 MB (the rows above except making subtitles, uncompressed, and icons) |

At run time, measured in Chromium on Linux with audio muted:

| State                              | JavaScript memory | CPU (share of one core, all browser processes)     |
| ---------------------------------- | ----------------- | -------------------------------------------------- |
| Start screen                       | 1.1 MB            | idle                                               |
| Playing 1080p30 H.264 (`<video>`)  | 2.0 MB            | 18%, decoded by the browser without the GPU        |
| Playing 1080p30 HEVC (WebAssembly) | 3.8 MB            | about 40%, 0 dropped frames; 6% on the page itself |

Playing MPEG-TS or AC-3 files with WebCodecs takes about 3 MB of JavaScript memory. The start screen is about 330 DOM elements. The measurements were made without a GPU; with hardware video decoding, the browser does less work. The software HEVC decoder runs in a Web Worker, so the controls stay responsive while it works.
