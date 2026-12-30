# Tests and screenshots

[← README](../README.md)

## Tests

- **Unit tests** (`tests/unit/`) cover the modules that don't need a page, with Node's built-in test runner: `pnpm test:unit`.
- **End-to-end tests** (`tests/e2e/`) run the production build in Chromium with [Playwright](https://playwright.dev): `pnpm test:e2e`. They cover the start screen, playback with each engine (the `<video>` element, WebCodecs, software HEVC), subtitles, the control bar, the context menu, the settings panel, keyboard shortcuts, playback speed and the subtitle style, the mouse, enhanced and neural upscaling, opening files and folders, recently played and resuming, the playlist (adding, removing, reordering, shuffling, continuing after a restart), remembered settings, debug info, streams (web videos, HLS and a stand-in for the AceStream engine), watching together (between two windows, without a relay server), the website, and the installed app (manifest, offline use, share target, app shortcuts).

The browser is started with `--mute-audio`, so the tests make no sound; the app still sees its own volume and mute state, so those are tested too.

The tests need an installed Chrome or Chromium: Playwright's own Chromium can't play H.264 or AAC. The config finds the usual install locations; set `CHROMIUM_PATH` to use another. The tests serve the app on port 4174; set `PLAYWRIGHT_PORT` to use another, for example when Windows has reserved that port (`netsh interface ipv4 show excludedportrange protocol=tcp` lists the reserved ranges). File and folder pickers are replaced by versions that return files from the browser's private file system, so no dialogs open. The test videos are in `tests/fixtures/` (780 KB); `tests/fixtures/generate.sh` recreates them with FFmpeg.

## Screenshots

`pnpm screenshots` retakes the screenshots in `public/` (used by the web app manifest and the README), `docs/screenshots/` (the documentation only) and `site/images/` (the website), and the social card that link previews show (`public/social-card.jpg`, laid out in `tests/screenshots/social-card.html`), with the same browser and server as the end-to-end tests. The script is `tests/screenshots/screenshots.spec.js`. It needs [FFmpeg](https://ffmpeg.org), to render the Mandelbrot video into `.tmp/screenshots/` once and to make the website's WebP images.

`pnpm shortcut-icons` redraws the app shortcut icons in `public/shortcuts/` from the app's own icons (`src/lib/icons.js`), in the same browser. Run it after changing a shortcut (`src/shared/app-shortcuts.js`) or its icon.
