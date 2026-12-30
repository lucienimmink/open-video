# Open Video

[How it works and how to install it](https://play-video-app.netlify.app/site/)

Play videos from your computer or the web in a browser, and watch them together with others. A small PWA that showcases [Project Fugu](https://developer.chrome.com/docs/capabilities) APIs.

![The start screen, with a playlist to continue and recently played videos](public/screenshot-wide-start.png)

![Playing a video, with the control bar and the on-screen volume display](public/screenshot-wide.png)

It plays files, folders, playlists and [streams](docs/STREAMS.md), also in formats the browser itself can't open. You can [watch together](docs/WATCHING-TOGETHER.md), [make subtitles](docs/SUBTITLES.md) from what is said, and use media keys, picture-in-picture and keyboard shortcuts. All of it is in [Features](docs/FEATURES.md).

## Contents

- [Development](#development)
- [Project layout](#project-layout)
- [Debug info](#debug-info)
- [Website](#website)
- [Documentation](#documentation)
- [License](#license)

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

## Project layout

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
| `docs/screenshots/`             | Screenshots for the documentation                                                                         |
| `playwright.config.js`          | End-to-end test config; `playwright.screenshots.config.js` for the screenshots                            |
| `vite.config.js`                | Vite and PWA manifest config                                                                              |
| `pnpm-workspace.yaml`           | pnpm settings: overrides for vulnerable versions deeper in the dependency tree                            |

To add a video format, add it to `src/shared/video-types.js`; the file picker, file handlers and share target all pick it up.

## Debug info

Open the app with `?debug` (or press <kbd>Shift</kbd>+<kbd>D</kbd>) to show technical details: a panel with the container, codecs, resolution, frame rate, bitrates, which decoder is in use (browser, WebCodecs or WebAssembly) and frame counts, plus notices such as "Playing with WebCodecs". The setting is remembered; `?debug=0` or <kbd>Shift</kbd>+<kbd>D</kbd> turns it off.

![The debug info panel over a paused video: file, container, codecs, engine, frames and output](docs/screenshots/debug.png)

## Website

`site/` is the website about the player, served at `/site/`: one page without JavaScript, with the look of the [JSMusicDB website](https://www.arielext.org) and its [style guide](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/STYLEGUIDE.md). It's built along with the player (`pnpm dev` serves it too), and the service worker leaves it alone. When a feature changes, change it there as well.

## Documentation

| Document                                       | What it covers                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| [Features](docs/FEATURES.md)                   | What the player does, the keyboard shortcuts and the formats it plays |
| [Streams](docs/STREAMS.md)                     | Web addresses, live streams, AceStream and Stremio                    |
| [Watching together](docs/WATCHING-TOGETHER.md) | How it works, its server, and a relay server (TURN)                   |
| [Making subtitles](docs/SUBTITLES.md)          | Subtitles from speech, on your own device                             |
| [Upscaling](docs/UPSCALING.md)                 | The three ways to scale a video up                                    |
| [Browser support](docs/BROWSER-SUPPORT.md)     | The APIs each feature uses, and the permissions it asks for           |
| [Footprint](docs/FOOTPRINT.md)                 | Download size, memory and CPU                                         |
| [Tests and screenshots](docs/TESTING.md)       | Running the tests, and retaking the screenshots                       |
| [Software HEVC decoder](docs/HEVC.md)          | What it does, its limits, and building it                             |
| [Deployment](docs/DEPLOYMENT.md)               | Netlify, the content security policy and caching                      |

## License

[MIT](LICENSE)
