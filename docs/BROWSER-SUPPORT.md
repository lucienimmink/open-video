# Browser support

[← README](../README.md)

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

## Permission prompts

- **Choosing a screen** (S) asks for permission to see your connected displays.
- **Choosing an audio output** (A) asks for microphone permission in Chrome and Edge: they only list output devices after that permission is granted. The microphone is released immediately and nothing is recorded.
- **Recently played** files may ask to re-allow access when reopened, unless the browser remembers file permissions for the installed app.
- **Continuing a playlist** asks the same, once for each folder the videos came from and once for each video opened on its own. Videos opened without file access (dropped from an archive, shared from another app, or picked in a browser without File System Access) can't be reopened, so they aren't saved in the playlist.
