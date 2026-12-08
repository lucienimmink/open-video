# Open-video

Play videos from your computer in a web browser. A small PWA that showcases [Project Fugu](https://developer.chrome.com/docs/capabilities) APIs.

![Open-video playing a video](public/screenshot-wide.png)

## Features

- **Open a video** by clicking the window, dropping a file on it, or (once installed) opening a file with it from your operating system.
- **Share to the app** on Android: share a video from another app and it plays in Open-video.
- **Sized to the video**: the window resizes to fit the video, up to the size of your screen.
- **Keyboard controls**:

  | Key   | Action                        |
  | ----- | ----------------------------- |
  | Space | Play / pause                  |
  | ← / → | Seek back / forward 5 seconds |
  | ↑ / ↓ | Volume up / down              |

- **Works offline** after the first visit.

Supported formats: `.mp4`, `.webm`, `.ogv`, `.mov`, `.avi`, `.mkv`, `.m4v`, `.mpeg`, `.mpg`. The browser has to be able to decode the file, so `.avi` and some `.mkv` files may not play.

## Browser support

Built for current Chromium-based browsers (Chrome, Edge). Playing a dropped or selected file works in any modern browser. Installing the app, opening files from the operating system, sharing to the app and the title-bar layout need a Chromium-based browser.

| Feature                | API                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| Open files from the OS | [File Handling](https://developer.chrome.com/docs/capabilities/web-apis/file-handling)            |
| Reuse the open window  | [Launch Handler](https://developer.chrome.com/docs/web-platform/launch-handler)                   |
| Share to the app       | [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)      |
| Title-bar layout       | [Window Controls Overlay](https://developer.chrome.com/docs/capabilities/window-controls-overlay) |

## Development

Requires Node 26 and [pnpm](https://pnpm.io) 12. Volta users get the pinned versions automatically. npm is blocked; use pnpm.

```sh
pnpm install
pnpm start     # dev server, service worker enabled
pnpm build     # production build in dist/
pnpm preview   # serve the production build
pnpm format    # format with Prettier
```

### Project layout

| Path                  | Purpose                                                          |
| --------------------- | ---------------------------------------------------------------- |
| `index.html`          | The page                                                         |
| `src/index.js`        | Player logic: file loading, keyboard controls, window sizing     |
| `src/sw.js`           | Service worker: offline cache and share-target handling          |
| `src/video-types.js`  | Accepted video formats, used by the manifest and the file picker |
| `src/share-target.js` | Constants shared by the page and the service worker              |
| `vite.config.js`      | Vite and PWA manifest config                                     |

To add a video format, add it to `src/video-types.js`; the file picker, file handlers and share target all pick it up.

## License

[MIT](LICENSE)
