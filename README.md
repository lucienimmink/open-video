# Open-video

Play videos from your computer in a web browser. A small PWA that showcases [Project Fugu](https://developer.chrome.com/docs/capabilities) APIs.

![The start screen, with recently played videos](public/screenshot-wide-start.png)

![Playing a video, with the on-screen volume display](public/screenshot-wide.png)

## Features

- **Open videos** with the Open video button, by dropping them anywhere in the window, or (once installed) from your operating system's "Open with" menu.
- **Play a folder**: open or drop a folder and its videos play in order, one after the other.
- **Subtitles**: `.vtt` and `.srt` files with the same name as the video are picked up automatically. You can also drop a subtitle file onto a playing video.
- **Recently played and resume**: the start screen lists recent files, and videos continue where you left off.
- **GNOME look**: the interface follows libadwaita, in light or dark to match the system. The player uses its own controls (not the browser's) for every video: play/pause, position, volume, subtitles, picture-in-picture and fullscreen. Click the video to play or pause, double-click for fullscreen.
- **Media keys and OS media controls**: play/pause, seek and next/previous work from the keyboard's media keys, headsets and the system media controls.
- **Picture-in-picture** with keyboard shortcuts still working in the floating window. Switching away from a playing video can also pop it out automatically.
- **Fullscreen on any screen**: pick which connected display to go fullscreen on.
- **Choose audio output**: send the sound to a different speaker or headset than the system default.
- **Plays more formats with WebCodecs**: files the browser's own player can't open are decoded in the app instead. This covers MPEG-TS recordings (`.ts`, `.m2ts`, `.mts`) and videos with AC-3 / E-AC-3 (Dolby Digital) audio, common in `.mkv` and `.mp4` movie files. This happens automatically; turn on [debug info](#debug-info) to see when.
- **H.265 / HEVC everywhere**: on devices without a hardware HEVC decoder (common on Linux), HEVC video is decoded in software, using FFmpeg's decoder compiled to WebAssembly. This needs a one-time build step; see [Software HEVC decoder](#software-hevc-decoder).
- **Playback checks**: when a file can't be played, the app tells you why (for example, the browser can't decode HEVC), and warns when a video is likely to stutter on this device.
- **Share to the app** on Android: share a video from another app and it plays in Open-video.
- **Sized to the video**: the window resizes to fit the video, up to the size of your screen.
- **Works offline** after the first visit.

### Keyboard shortcuts

| Key               | Action                                                      |
| ----------------- | ----------------------------------------------------------- |
| Space             | Play / pause                                                |
| ← / →             | Seek back / forward 5 seconds                               |
| ↑ / ↓             | Volume up / down                                            |
| Shift+N / Shift+P | Next / previous video in the folder                         |
| Z                 | Fill window (crop) / fit (black bars) / stretch; remembered |
| C                 | Subtitles on / off                                          |
| P                 | Picture-in-picture                                          |
| F                 | Fullscreen                                                  |
| S                 | Fullscreen on a chosen screen                               |
| A                 | Choose audio output                                         |
| O                 | Open video                                                  |
| ?                 | Show / hide this list of shortcuts (Esc also hides it)      |

Supported formats: `.mp4`, `.webm`, `.ogv`, `.mov`, `.avi`, `.mkv`, `.m4v`, `.mpeg`, `.mpg`, `.ts`, `.m2ts`, `.mts`.

Not everything in these containers will play. WebCodecs uses the same video decoders as the browser, so it adds formats, not codecs. Videos using codecs the browser can't decode won't play either way: MPEG-2 (most `.mpeg`/`.mpg` files), DivX/Xvid (most `.avi` files), DTS and TrueHD audio aren't supported.

## Browser support

Built for current Chromium-based browsers (Chrome, Edge). Playing a dropped or selected file works in any modern browser; the other features need a Chromium-based browser and are skipped or explained where they're missing.

| Feature                          | API                                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Open files from the OS           | [File Handling](https://developer.chrome.com/docs/capabilities/web-apis/file-handling)                          |
| Reuse the open window            | [Launch Handler](https://developer.chrome.com/docs/web-platform/launch-handler)                                 |
| Folders, recently played         | [File System Access](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)                |
| Media keys and OS media controls | [Media Session](https://developer.mozilla.org/docs/Web/API/Media_Session_API)                                   |
| Picture-in-picture               | [Document Picture-in-Picture](https://developer.chrome.com/docs/web-platform/document-picture-in-picture)       |
| Fullscreen on a chosen screen    | [Window Management](https://developer.chrome.com/docs/capabilities/web-apis/window-management)                  |
| Choose audio output              | [Audio Output Devices](https://developer.mozilla.org/docs/Web/API/Audio_Output_Devices_API)                     |
| Play more formats                | [WebCodecs](https://developer.mozilla.org/docs/Web/API/WebCodecs_API), via [Mediabunny](https://mediabunny.dev) |
| Playback checks                  | [Media Capabilities](https://developer.mozilla.org/docs/Web/API/Media_Capabilities_API)                         |
| Share to the app                 | [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)                    |
| Title-bar layout                 | [Window Controls Overlay](https://developer.chrome.com/docs/capabilities/window-controls-overlay)               |

### Permission prompts

- **Choosing a screen** (S) asks for permission to see your connected displays.
- **Choosing an audio output** (A) asks for microphone permission in Chrome and Edge: they only list output devices after that permission is granted. The microphone is released immediately and nothing is recorded.
- **Recently played** files may ask to re-allow access when reopened, unless the browser remembers file permissions for the installed app.

## Development

Requires Node 26 and [pnpm](https://pnpm.io) 12. Volta users get the pinned versions automatically. npm is blocked; use pnpm.

```sh
pnpm install
pnpm start     # dev server, service worker enabled
pnpm build     # production build in dist/
pnpm preview   # serve the production build
pnpm format    # format with Prettier
```

### Debug info

Open the app with `?debug` (or press <kbd>Shift</kbd>+<kbd>D</kbd>) to show technical details: a panel with the container, codecs, resolution, frame rate, bitrates, which decoder is in use (browser, WebCodecs or WebAssembly) and frame counts, plus notices such as "Playing with WebCodecs". The setting is remembered; `?debug=0` or <kbd>Shift</kbd>+<kbd>D</kbd> turns it off.

### Project layout

| Path                          | Purpose                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `index.html`                  | The page                                                                                |
| `src/index.js`                | Entry point: sets up the modules in `src/app/`                                          |
| `src/app/session.js`          | What is playing, shared by the modules; also the event bus they listen to               |
| `src/app/playback.js`         | Playlist, loading files with `<video>` or WebCodecs, subtitle files, resume positions   |
| `src/app/commands.js`         | Player actions (play, seek, volume, fit, picture-in-picture, ...) with their feedback   |
| `src/app/controls.js`         | The control bar                                                                         |
| `src/app/keyboard.js`         | Keyboard shortcuts and the shortcut overlay                                             |
| `src/app/media-keys.js`       | Media keys and OS media controls                                                        |
| `src/app/open-files.js`       | File and folder pickers, drag and drop, file handlers, share target                     |
| `src/app/start-screen.js`     | Start screen and recently played files                                                  |
| `src/app/subtitle-overlay.js` | Subtitle rendering                                                                      |
| `src/app/messages.js`         | Banner messages and the on-screen display                                               |
| `src/app/page.js`             | Window title, window size and page state classes                                        |
| `src/app/stats.js`            | Debug info panel                                                                        |
| `src/app/preferences.js`      | Remembered settings (volume, fit, debug)                                                |
| `src/app/dom.js`              | The page's elements                                                                     |
| `src/lib/`                    | Browser feature wrappers: storage, picture-in-picture, screens, audio output, ...       |
| `src/shared/`                 | Video formats and share-target constants, shared by the page, service worker and config |
| `src/webcodecs/`              | WebCodecs player for files the `<video>` element can't open                             |
| `src/webcodecs/hevc/`         | Software HEVC decoder: Mediabunny integration, Web Worker, build output                 |
| `wasm/hevc/`                  | HEVC decoder source bridge (`bridge.c`) and build script                                |
| `src/sw.js`                   | Service worker: offline cache and share-target handling                                 |
| `vite.config.js`              | Vite and PWA manifest config                                                            |

To add a video format, add it to `src/shared/video-types.js`; the file picker, file handlers and share target all pick it up.

### Software HEVC decoder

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

## License

[MIT](LICENSE)
