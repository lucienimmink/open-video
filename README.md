# Open Video

[How it works and how to install it](https://play-video-app.netlify.app/site/)

Play videos from your computer or the web in a browser, and watch them together with others. A small PWA that showcases [Project Fugu](https://developer.chrome.com/docs/capabilities) APIs.

![The start screen, with a playlist to continue and recently played videos](public/screenshot-wide-start.png)

![Playing a video, with the control bar and the on-screen volume display](public/screenshot-wide.png)

## Features

- **Open videos** with the Open video button, by dropping them anywhere in the window, or (once installed) from your operating system's "Open with" menu.
- **Open a URL**: press W to play a video from the web, a live stream (HLS), an AceStream link or a stream from Stremio. See [Streams](#streams).
- **Watch together**: press T to invite someone to watch along live, with a link. They only need a browser. See [Watching together](#watching-together).
- **Play a folder**: open or drop a folder and its videos play in order, one after the other, including those in subfolders. A toast shows the name of each video as it starts.
- **Playlist**: press L (or the playlist button in the control bar) to see what plays next. Click a video to play it, remove videos, drag them to reorder (or press Alt+↑ / Alt+↓ on a focused row), and shuffle the list when it has more than one video; the video that plays stays first. Press + to add videos to the end of the playlist.
- **Continue a playlist**: the playlist is saved as it changes. After a restart, the start screen offers to continue it at the video you were watching, from where you left off.
- **Subtitles**: `.vtt` and `.srt` files with the same name as the video, with or without a language (`Film.srt`, `Film.nl.srt`), are picked up when you open a folder, or the video and the subtitles together. With more than one, your browser's first language goes first. For videos you open by themselves, choose Find Subtitles in a Folder… in the settings once for each folder or network share you keep videos in; subfolders are included (Chrome and Edge): browsers don't let a page look next to a file otherwise. You can also drop a subtitle file onto a playing video. The settings make them bigger or smaller (50% to 300%) and put a dark background behind them; both are remembered.
- **Make subtitles** from what is said in a video, translated if you like, with Make Subtitles… in the settings. It happens on your own device. See [Making subtitles](#making-subtitles).
- **Playback speed**: from 0.25× to 3× with [ and ] (or < and >), = for normal speed, or the Speed row in the settings. The pitch stays the same, also for files played with WebCodecs, whose audio is time-stretched in the app. The speed carries over to the next video until the app is closed.
- **Recently played and resume**: the start screen lists the last 10 files, which you can clear, and videos continue where you left off.
- **GNOME look**: the interface follows libadwaita and the [style guide](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/STYLEGUIDE.md) of JSMusicDB, in light or dark to match the system. The control bar and the playlist are frosted glass over the video. The [Dark Reader](https://darkreader.org) extension leaves it alone, as the app has its own dark style. The player uses its own controls (not the browser's) for every video: play/pause, position, volume, subtitles, picture-in-picture and fullscreen. Point at the position bar, or drag it, to see the time there. On a phone, picture-in-picture is only in the right-click menu, to make room. Click the video to play or pause, double-click for fullscreen, scroll to change the volume, right-click for a menu with what you can do at that moment, and the shortcuts.
- **Settings**: the button with the sliders in the control bar opens a panel with the speed, fit, window size, upscaling, subtitles and audio output. It stays open while you try things out; click the video or press Esc to close it. On a phone, Watch Together is in there too. People who watch along have the settings that are their own.
- **Video details**: Video Details… in the right-click menu shows the name, size, duration, resolution, codecs and bitrates of the video that plays. For a video from an opened folder it also shows the path, starting at that folder: browsers don't tell a page where on your computer a file is.
- **Media keys and OS media controls**: play/pause, seek and next/previous work from the keyboard's media keys, headsets and the system media controls.
- **Picture-in-picture** with keyboard shortcuts still working in the floating window. Switching away from a playing video can also pop it out automatically.
- **Fullscreen on any screen**: pick which connected display to go fullscreen on.
- **Choose audio output**: send the sound to a different speaker or headset than the system default.
- **Plays more formats with WebCodecs**: files the browser's own player can't open are decoded in the app instead. This covers MPEG-TS recordings (`.ts`, `.m2ts`, `.mts`) and videos with AC-3 / E-AC-3 (Dolby Digital) audio, common in `.mkv` and `.mp4` movie files. This happens automatically; turn on [debug info](#debug-info) to see when.
- **H.265 / HEVC everywhere**: on devices without a hardware HEVC decoder (common on Linux), HEVC video is decoded in software, using FFmpeg's decoder compiled to WebAssembly. This needs a one-time build step; see [Software HEVC decoder](#software-hevc-decoder).
- **Playback checks**: when a file can't be played, the app tells you why (for example, the browser can't decode HEVC), also for streams from sites that let other sites read them, and warns when a video is likely to stutter on this device.
- **App shortcuts**: right-click the installed app's icon (or long-press it) for previous, play/pause, next and mute/unmute. They control the running app instead of opening a new window.
- **Share to the app** on Android: share a video from another app and it plays in Open Video.
- **Sized to the video**: the window resizes to fit the video, up to the size of your screen. Press 1, 2, 3 or 4 to size it to 75%, 100%, 150% or 200% of the video; the size is kept for the next video until the app is closed. Resizing works in the installed app; browser tabs can't be resized by a page.
- **Enhanced upscaling**: videos shown larger than they are can be drawn with a sharper scaler, [AMD FidelityFX Super Resolution 1.0](https://gpuopen.com/fidelityfx-superresolution/), or a small neural network from [WebSR](https://github.com/sb2702/websr). It's off by default; turn it on in the settings. See [Upscaling](#upscaling).
- **Works offline** after the first visit, except for streams, watching together and making subtitles.

![The playlist panel next to a playing video, with buttons to shuffle, add videos and close](docs/screenshots/playlist.png)

![The start screen in dark mode](docs/screenshots/start-dark.png)

### Keyboard shortcuts

The lists in the app, like the right-click menu and the settings, only show what you can do at that moment: no speed for a live stream, for example, and window sizes only in the installed app.

| Key               | Action                                                      |
| ----------------- | ----------------------------------------------------------- |
| Space             | Play / pause                                                |
| ← / →             | Seek back / forward 5 seconds                               |
| ↑ / ↓             | Volume up / down                                            |
| [ / ]             | Slower / faster, 0.25× to 3× (also < / >)                   |
| =                 | Normal speed                                                |
| Mouse wheel       | Volume up / down                                            |
| Right-click       | Menu of actions (also the Menu key or Shift+F10)            |
| Shift+N / Shift+P | Next / previous video in the playlist                       |
| L                 | Show / hide the playlist                                    |
| +                 | Add videos to the end of the playlist                       |
| Alt+↑ / Alt+↓     | Move the focused video up / down in the playlist            |
| Z                 | Fill window (crop) / fit (black bars) / stretch; remembered |
| 1 / 2 / 3 / 4     | Window size 75% / 100% / 150% / 200% of the video           |
| U                 | Standard / enhanced / neural upscaling; remembered          |
| C                 | Subtitles on / off                                          |
| P                 | Picture-in-picture                                          |
| F                 | Fullscreen                                                  |
| S                 | Fullscreen on a chosen screen                               |
| A                 | Choose audio output                                         |
| O                 | Open video                                                  |
| Shift+O           | Open folder                                                 |
| T                 | Watch together                                              |
| W                 | Open URL                                                    |
| ?                 | Show / hide this list of shortcuts (Esc also hides it)      |

![The keyboard shortcuts overlay (?) over a paused video](docs/screenshots/shortcuts.png)

![The right-click menu over a paused video: playback, playlist, fullscreen, opening files and the settings, with their shortcuts](docs/screenshots/context-menu.png)

![The settings panel above the control bar: speed, fit, upscaling, making subtitles and audio output](docs/screenshots/settings.png)

Supported formats: `.mp4`, `.webm`, `.ogv`, `.mov`, `.avi`, `.mkv`, `.m4v`, `.mpeg`, `.mpg`, `.ts`, `.m2ts`, `.mts`.

Not everything in these containers will play. WebCodecs uses the same video decoders as the browser, so it adds formats, not codecs. Videos using codecs the browser can't decode won't play either way: MPEG-2 (most `.mpeg`/`.mpg` files), DivX/Xvid (most `.avi` files), DTS and TrueHD audio aren't supported.

### Streams

Open URL (W) takes the `https://` address of a video or an HLS playlist (`.m3u8`), live or on demand, an AceStream link (`acestream://` and an ID, or only the ID), or the address of a stream from Stremio on the same computer.

- **Live streams** can be paused, and continue at the newest video. They can't be skipped through or sped up. When data arrives too late, the app waits for it.
- **Buffer**: for a live stream, the control bar shows how many seconds are ready to play in place of the position, in yellow when it's about to run out. While an AceStream link opens or buffers, a message shows its number of peers and download speed.
- **AceStream** is peer-to-peer, which a web page can't do. Install and start the [AceStream](https://www.acestream.org) engine on the same computer; the app plays what it serves on port 6878. The browser may ask whether the site can reach apps on this device: allow it. Opening can take a minute, while the engine finds peers.
- **Stremio**: copy the stream link in Stremio and paste it in Open URL. For torrents that is an address on Stremio's own streaming server, `http://127.0.0.1:11470`, so Stremio has to keep running. The browser may ask for access to apps on this device here too. Magnet links don't work.
- **Links that open a video**: `https://play-video-app.netlify.app/#url=` followed by the address, percent-encoded (`encodeURIComponent` in JavaScript), opens the app with that video. The app shows the address and asks first, as any site can make such a link. A Stremio add-on can offer it for its own streams, as the `externalUrl` of a stream.
- **Not every site works.** HLS, and formats that need WebCodecs, only play from sites that let other sites read their videos (CORS). Other videos play without that, but without enhanced upscaling.
- HLS plays in the best quality offered; it doesn't switch to a lower one on a slow connection. Encrypted (DRM) streams, RTSP, RTMP and magnet links aren't supported.

### Watching together

While a video plays, press T (or the button in the control bar) and send someone the link. They see and hear what you play, live, until you stop sharing or close the app; you control the video, they have their own volume. The next video in the playlist follows by itself.

- **Up to four viewers.** Anyone with the link can take a place, so only share it with the people it's for.
- **They see** the name of the video, how far it is, when it's paused, and its subtitles, which they can hide or style for themselves.
- **A lost connection** is made again by itself, for a minute and a half.
- **The video goes from your browser to theirs** (WebRTC, encrypted) and isn't stored anywhere. It's compressed again on the way, and takes up to 8 Mbit/s of your upload for one viewer, and 12 Mbit/s for all of them together.
- **The browsers find each other** through a small mailbox on the site's server, with messages it can't read: the key is the part of the link after the `#`, which isn't sent to the server. Cloudflare's STUN server tells each browser its address on the internet. You and your viewers can find out each other's IP address.
- **Use the same version** on both sides: the bottom of the start screen shows when the app was built. Click that line to get the newest version.
- **Some networks don't allow a direct connection**, such as those of some companies and mobile providers. The video can then go through a relay server (TURN), if the site has one and you sign in when you share. Without an account, choose Skip: then only direct connections work. Your viewers don't need an account. See [Relay server](#relay-server-turn). The relay server can't see the video, which is encrypted between the browsers. It gets at most 5 Mbit/s per viewer, about 5 GB for a two-hour film, as these servers usually have a traffic limit. The invitation shows how many viewers are connected this way.
- **Sharing needs Chrome or Edge.** Watching along works in Firefox too; it hasn't been tested in Safari yet. Video from another site can only be shared if that site allows it (CORS).

### Making subtitles

![The Make subtitles dialog, with the spoken language and the language to translate to](docs/screenshots/make-subtitles.png)

Make Subtitles… in the settings writes down what is said in a video, for files on your computer. You can keep watching: it starts where you are, works ahead, and follows when you skip to another part. The subtitles are made on your device; the video and its sound aren't sent anywhere.

- **Language**: detected from a few places in the video, or choose it yourself, which is quicker. Your choice is remembered for the next video, so change it when that one is in another language. A video in more than one language comes out less well.
- **Translation** to one of the languages set in your browser, by the browser itself ([Translator API](https://developer.chrome.com/docs/ai/translator-api)). It downloads a language pack the first time. Where the browser can't translate, the choice is missing or the subtitles stay as spoken.
- **Saving**: when they are ready, the app offers to save them as `.srt`; Save Subtitles in the settings does the same. In Chrome and Edge the save dialog opens in the folder of the video, elsewhere they are downloaded. Next to the video, they are picked up by themselves when you open its folder, or when it's in a folder you chose for finding subtitles. Subtitles that aren't saved are gone when another video starts.
- **With a graphics card** the browser can use (WebGPU), it runs [Whisper](https://github.com/openai/whisper) large-v3-turbo: a download of about 600 MB (800 MB for some older cards), and about 1.5 GB of the card's memory while it works. On a GeForce RTX 4070 SUPER it took about a tenth of the video's length.
- **Without one**, the processor runs the smaller Whisper small (280 MB), which makes more mistakes. On a fast desktop processor it took a bit under half of the video's length while playing; a slower one may not keep up. On Linux, browsers often have WebGPU turned off.
- **Expect mistakes**, most of all in names, with loud music, or when people talk at the same time.

The models come from [Hugging Face](https://huggingface.co/onnx-community) and stay in the browser's storage for this site; clearing the site's data removes them. They run with [Transformers.js](https://huggingface.co/docs/transformers.js), and [Silero VAD](https://github.com/snakers4/silero-vad) finds where someone speaks.

### Upscaling

The Upscaling row in the settings (or U) has three settings; the choice is remembered.

- **Standard** (the default) leaves scaling to the browser. This is also the setting for upscaling by the graphics driver, such as NVIDIA RTX Video Super Resolution: turn that on in the driver's own settings, where your browser and graphics card support it. A web page can't detect it or turn it on, so the app can't show whether it is active.
- **Enhanced** draws the video with FSR 1.0 in WebGL2, for smoother edges and a sharper picture. It covers the browser's output, so driver upscaling has no effect with it (nor with Neural). It needs a graphics card, and turns itself off when that can't keep up.
- **Neural** first doubles the video's size with a small neural network (WebSR's cnn-s, also in WebGL2), for the sharpest picture. It needs a faster graphics card, and about 300 MB of its memory for a 1080p video. When the card can't keep up, or for videos larger than 1080p, Enhanced is used instead.

Enhanced and Neural are only used while the video is shown larger than its own resolution, and not for HDR videos, which would lose their HDR range. In browsers without Document Picture-in-Picture, the floating window shows the video without them. [Debug info](#debug-info) shows what is in use.

## Footprint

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

## Browser support

Built for current Chromium-based browsers (Chrome, Edge). Playing a dropped or selected file works in any modern browser; the other features need a Chromium-based browser and are skipped or explained where they're missing.

| Feature                          | API                                                                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open files from the OS           | [File Handling](https://developer.chrome.com/docs/capabilities/web-apis/file-handling)                                                                           |
| Reuse the open window            | [Launch Handler](https://developer.chrome.com/docs/web-platform/launch-handler)                                                                                  |
| Folders, recently played         | [File System Access](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)                                                                 |
| Media keys and OS media controls | [Media Session](https://developer.mozilla.org/docs/Web/API/Media_Session_API)                                                                                    |
| Picture-in-picture               | [Document Picture-in-Picture](https://developer.chrome.com/docs/web-platform/document-picture-in-picture)                                                        |
| Fullscreen on a chosen screen    | [Window Management](https://developer.chrome.com/docs/capabilities/web-apis/window-management)                                                                   |
| Choose audio output              | [Audio Output Devices](https://developer.mozilla.org/docs/Web/API/Audio_Output_Devices_API)                                                                      |
| Play more formats                | [WebCodecs](https://developer.mozilla.org/docs/Web/API/WebCodecs_API), via [Mediabunny](https://mediabunny.dev)                                                  |
| Live streams                     | HLS via [Mediabunny](https://mediabunny.dev)                                                                                                                     |
| Watch together                   | [WebRTC](https://developer.mozilla.org/docs/Web/API/WebRTC_API), [captureStream()](https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/captureStream)    |
| Make subtitles                   | [WebGPU](https://developer.mozilla.org/docs/Web/API/WebGPU_API), WebCodecs, [Translator](https://developer.chrome.com/docs/ai/translator-api)                    |
| Playback checks                  | [Media Capabilities](https://developer.mozilla.org/docs/Web/API/Media_Capabilities_API)                                                                          |
| App shortcuts                    | [Manifest shortcuts](https://developer.mozilla.org/docs/Web/Manifest/shortcuts), [Launch Handler](https://developer.chrome.com/docs/web-platform/launch-handler) |
| Share to the app                 | [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)                                                                     |
| Title-bar layout                 | [Window Controls Overlay](https://developer.chrome.com/docs/capabilities/window-controls-overlay)                                                                |

### Permission prompts

- **Choosing a screen** (S) asks for permission to see your connected displays.
- **Choosing an audio output** (A) asks for microphone permission in Chrome and Edge: they only list output devices after that permission is granted. The microphone is released immediately and nothing is recorded.
- **Recently played** files may ask to re-allow access when reopened, unless the browser remembers file permissions for the installed app.
- **Continuing a playlist** asks the same, once for each folder the videos came from and once for each video opened on its own. Videos opened without file access (dropped from an archive, shared from another app, or picked in a browser without File System Access) can't be reopened, so they aren't saved in the playlist.

## Development

Requires [pnpm](https://pnpm.io) 12; its [standalone install](https://pnpm.io/installation) needs no Node.js. pnpm also manages Node.js: `pnpm install` downloads the version pinned in `package.json` (`devEngines.runtime`), and every `pnpm` command and script runs with it, whatever Node.js is installed on the system. npm is blocked; use pnpm.

```sh
pnpm install
pnpm dev            # dev server, service worker enabled
pnpm build          # production build in dist/
pnpm preview        # serve the production build
pnpm format         # format with Prettier
pnpm test           # unit and end-to-end tests
pnpm screenshots    # retake the screenshots
pnpm shortcut-icons # redraw the app shortcut icons
pnpm hash-password  # make the hash for USER_PASSWORD
```

### Tests

- **Unit tests** (`tests/unit/`) cover the modules that don't need a page, with Node's built-in test runner: `pnpm test:unit`.
- **End-to-end tests** (`tests/e2e/`) run the production build in Chromium with [Playwright](https://playwright.dev): `pnpm test:e2e`. They cover the start screen, playback with each engine (the `<video>` element, WebCodecs, software HEVC), subtitles, the control bar, the context menu, the settings panel, keyboard shortcuts, playback speed and the subtitle style, the mouse, enhanced and neural upscaling, opening files and folders, recently played and resuming, the playlist (adding, removing, reordering, shuffling, continuing after a restart), remembered settings, debug info, streams (web videos, HLS and a stand-in for the AceStream engine), watching together (between two windows, without a relay server), the website, and the installed app (manifest, offline use, share target, app shortcuts).

The browser is started with `--mute-audio`, so the tests make no sound; the app still sees its own volume and mute state, so those are tested too.

The tests need an installed Chrome or Chromium: Playwright's own Chromium can't play H.264 or AAC. The config finds the usual install locations; set `CHROMIUM_PATH` to use another. The tests serve the app on port 4174; set `PLAYWRIGHT_PORT` to use another, for example when Windows has reserved that port (`netsh interface ipv4 show excludedportrange protocol=tcp` lists the reserved ranges). File and folder pickers are replaced by versions that return files from the browser's private file system, so no dialogs open. The test videos are in `tests/fixtures/` (780 KB); `tests/fixtures/generate.sh` recreates them with FFmpeg.

### Screenshots

`pnpm screenshots` retakes the screenshots in `public/` (used by the web app manifest and this README), `docs/screenshots/` (this README only) and `site/images/` (the website), and the social card that link previews show (`public/social-card.jpg`, laid out in `tests/screenshots/social-card.html`), with the same browser and server as the end-to-end tests. The script is `tests/screenshots/screenshots.spec.js`. It needs [FFmpeg](https://ffmpeg.org), to render the Mandelbrot video into `.tmp/screenshots/` once and to make the website's WebP images.

`pnpm shortcut-icons` redraws the app shortcut icons in `public/shortcuts/` from the app's own icons (`src/lib/icons.js`), in the same browser. Run it after changing a shortcut (`src/shared/app-shortcuts.js`) or its icon.

### Debug info

Open the app with `?debug` (or press <kbd>Shift</kbd>+<kbd>D</kbd>) to show technical details: a panel with the container, codecs, resolution, frame rate, bitrates, which decoder is in use (browser, WebCodecs or WebAssembly) and frame counts, plus notices such as "Playing with WebCodecs". The setting is remembered; `?debug=0` or <kbd>Shift</kbd>+<kbd>D</kbd> turns it off.

![The debug info panel over a paused video: file, container, codecs, engine, frames and output](docs/screenshots/debug.png)

### Website

`site/` is the website about the player, served at `/site/`: one page without JavaScript, with the look of the [JSMusicDB website](https://www.arielext.org) and its [style guide](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/STYLEGUIDE.md). It's built along with the player (`pnpm dev` serves it too), and the service worker leaves it alone. When a feature changes, change it there as well.

### Project layout

| Path                            | Purpose                                                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `index.html`                    | The page                                                                                                  |
| `site/`                         | The website about the player, at `/site/`                                                                 |
| `src/index.js`                  | Entry point: sets up the modules in `src/app/`                                                            |
| `src/app/session.js`            | What is playing, shared by the modules; also the event bus they listen to                                 |
| `src/app/playback.js`           | Playlist, loading files with `<video>` or WebCodecs, subtitle files, resume positions                     |
| `src/app/commands.js`           | Player actions (play, seek, volume, fit, picture-in-picture, ...) with their feedback                     |
| `src/app/controls.js`           | The control bar                                                                                           |
| `src/app/playlist.js`           | The playlist panel (play, remove, reorder, shuffle), saving and continuing the playlist                   |
| `src/app/keyboard.js`           | Keyboard shortcuts and the shortcut overlay                                                               |
| `src/app/mouse.js`              | Mouse input on the video: click, double-click, wheel for volume                                           |
| `src/app/context-menu.js`       | The right-click menu on the video                                                                         |
| `src/app/details.js`            | The Video Details dialog                                                                                  |
| `src/app/settings-panel.js`     | The settings panel above the control bar                                                                  |
| `src/app/menu-item.js`          | The rows that menu and panel share, and closing them on a click elsewhere                                 |
| `src/app/available.js`          | What can be done now, for that menu, that panel and the keyboard shortcuts                                |
| `src/app/media-keys.js`         | Media keys and OS media controls                                                                          |
| `src/app/open-files.js`         | File and folder pickers, drag and drop, share target                                                      |
| `src/app/launch.js`             | Launches of the installed app: file handlers, app shortcuts, and invitation links                         |
| `src/app/video-folders.js`      | The folders to find subtitles in, for videos opened by themselves                                         |
| `src/app/start-screen.js`       | Start screen and recently played files                                                                    |
| `src/app/subtitle-overlay.js`   | Subtitle rendering                                                                                        |
| `src/app/speech-subtitles.js`   | Making subtitles from speech: the dialog, the worker, translating and saving                              |
| `src/app/messages.js`           | Banner messages and the on-screen display                                                                 |
| `src/app/page.js`               | Window title, window size and page state classes                                                          |
| `src/app/upscaling.js`          | Enhanced upscaling: when to use it, and drawing each frame                                                |
| `src/app/invitations.js`        | Loads the code for watching together when it's needed                                                     |
| `src/app/together.js`           | Watching together: inviting someone, and watching along                                                   |
| `src/lib/peer.js`               | The WebRTC connection for watching together                                                               |
| `src/lib/invite.js`             | Invitation links and the encrypted messages between browsers                                              |
| `src/lib/ice.js`                | Gets the STUN and TURN servers that help browsers connect                                                 |
| `src/lib/account.js`            | Signing in to use the relay server                                                                        |
| `src/lib/streams.js`            | Web addresses, HLS and the AceStream engine                                                               |
| `src/lib/update.js`             | Gets the newest version of the app                                                                        |
| `netlify/`                      | Netlify Functions: the mailbox for those messages, the STUN and TURN servers, and signing in              |
| `src/app/stats.js`              | Debug info panel                                                                                          |
| `src/app/preferences.js`        | Remembered settings (volume, fit, upscaling, subtitle style, debug)                                       |
| `src/app/dom.js`                | The page's elements                                                                                       |
| `src/lib/`                      | Browser feature wrappers: storage, picture-in-picture, screens, audio output, ...                         |
| `src/lib/upscaler.js`           | The FSR 1.0 upscaler in WebGL2                                                                            |
| `src/lib/neural/`               | The neural network that doubles a frame in WebGL2, and its weights (from WebSR)                           |
| `src/shared/`                   | Video formats, share-target and app-shortcut constants, shared by page, worker, config                    |
| `src/speech/`                   | Making subtitles in a Web Worker: reading the sound, finding speech, Whisper, cutting text into subtitles |
| `src/webcodecs/`                | WebCodecs player for files the `<video>` element can't open                                               |
| `src/webcodecs/time-stretch.js` | Changes the speed of WebCodecs audio without changing its pitch                                           |
| `src/webcodecs/ticker.js`       | Keeps the WebCodecs player going in a hidden tab                                                          |
| `src/webcodecs/hevc/`           | Software HEVC decoder: Mediabunny integration, Web Worker, build output                                   |
| `wasm/hevc/`                    | HEVC decoder source bridge (`bridge.c`) and build script                                                  |
| `src/sw.js`                     | Service worker: offline cache and share-target handling                                                   |
| `public/_headers`               | Response headers on Netlify: security policy, caching, the manifest's type                                |
| `scripts/netlify-headers.js`    | Reads `public/_headers` for `vite preview`                                                                |
| `tests/`                        | Unit tests, end-to-end tests, test videos and the screenshot script                                       |
| `docs/screenshots/`             | Screenshots for this README                                                                               |
| `playwright.config.js`          | End-to-end test config; `playwright.screenshots.config.js` for the screenshots                            |
| `vite.config.js`                | Vite and PWA manifest config                                                                              |
| `pnpm-workspace.yaml`           | pnpm settings: overrides for vulnerable versions deeper in the dependency tree                            |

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

## Deployment

The app is a static site on [Netlify](https://www.netlify.com): `dist/` after `pnpm build`. Netlify compresses files with Brotli and sends HSTS by itself; [public/_headers](public/_headers) adds the rest:

- **Content security policy**: the page only loads this site's own scripts, styles, images and workers; no inline scripts or styles, no `eval()`. Exceptions it needs: `'wasm-unsafe-eval'` to compile the WebAssembly decoders, `blob:` URLs for videos and for Mediabunny's workers, and, for [streams](#streams), video and requests from any `https:` site (also used to download the speech models) and from the AceStream engine on this computer (`http://127.0.0.1:6878`) and Stremio's streaming server (`http://127.0.0.1:11470`).
- **Other security headers**: no framing by other sites, no MIME sniffing, no referrer, an isolated browsing context (`Cross-Origin-Opener-Policy`), files only for this site (`Cross-Origin-Resource-Policy`), and no camera, location, payment or USB access (`Permissions-Policy`; the microphone stays allowed, see [Permission prompts](#permission-prompts)).
- **Caching**: built files in `/assets/` have a content hash in their name and are cached for a year as immutable. Icons and screenshots are cached for a day, then refreshed in the background. `index.html`, `sw.js` and the manifest keep Netlify's default, checked on every visit, so a new deploy shows up right away.

`pnpm preview` sends the same headers (a small plugin in `vite.config.js`), so the end-to-end tests run under the same policy as the live site; a test fails when the policy blocks anything. The dev server (`pnpm dev`) doesn't: its hot reloading needs inline scripts. A new feature that loads something from elsewhere needs its source added to the policy.

The site's address is written out in full where search engines and link previews need it: the metadata in `index.html`, `public/robots.txt` and `public/sitemap.xml`. Change it there when the site moves; a unit test checks that they agree.

To check the live headers:

```sh
curl -sI https://play-video-app.netlify.app/
```

### Server for watching together

Watching together uses four [Netlify Functions](https://docs.netlify.com/build/functions/overview/) in `netlify/functions/`, which Netlify deploys by itself: the mailbox where browsers leave messages for each other, kept in [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/), a daily clean-up, the list of servers that help browsers connect, and signing in to use the relay server. While someone shares, the app looks in the mailbox every 1.5 seconds, and after five minutes every 5 seconds; each time counts as a function call. The dev server, `pnpm preview` and the tests run the same code with the messages in memory (see `vite.config.js`).

### Relay server (TURN)

For viewers whose network doesn't allow a direct connection, set up a TURN server with environment variables in Netlify (scope: Functions), and deploy again. Without one, only direct connections work. Its traffic can cost money, so only one account can use it:

| Variable        | Value                                               |
| --------------- | --------------------------------------------------- |
| `USER_NAME`     | The user name                                       |
| `USER_PASSWORD` | The hash of the password, never the password itself |

`pnpm hash-password` asks for a password of at least 12 characters and prints its hash, which starts with `scrypt:`. **Without these two variables nobody can use the relay server.** Signing in lasts 30 days, in a cookie the page can't read; a new password signs everyone out. The account's viewers can use the relay server without an account: the app gives them its password through the encrypted invitation.

With [Cloudflare's TURN service](https://developers.cloudflare.com/realtime/turn/), create a TURN key in its dashboard, under **Realtime** > **TURN Server**:

| Variable             | Value                             |
| -------------------- | --------------------------------- |
| `TURN_KEY_ID`        | The key's ID                      |
| `TURN_KEY_API_TOKEN` | The key's secret, shown only once |

The secret stays on the server. The function `/api/ice` uses it to get a user name and password that work for six hours, for each viewer who joins an account's video.

With another TURN server, which is used when the variables above aren't set:

| Variable          | Value                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `TURN_URLS`       | The `turn:` and `turns:` addresses, with commas between them. Include one with `turns:` on port 443 for strict networks. |
| `TURN_USERNAME`   | The user name                                                                                                            |
| `TURN_CREDENTIAL` | The password                                                                                                             |

Browsers need this password to connect, so **your viewers can find it**: use a TURN account for this app only, with a traffic limit.

For local use, put the variables in a `.env` file, which Git ignores.

To check the TURN server, open the app with `?relay`, share a video and sign in: everything then goes through it, and the invitation says "1 person is watching along (1 through the relay server)" once someone watches. If the server refuses the user name or password, or can't be reached, a message says so; for Cloudflare, the reason is in the log of the function `ice` in Netlify.

## License

[MIT](LICENSE)
