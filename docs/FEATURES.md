# Features

[← README](../README.md)

- **Open videos** with the Open video button, by dropping them anywhere in the window, or (once installed) from your operating system's "Open with" menu.
- **Open a URL**: press W to play a video from the web, a live stream (HLS), an AceStream link or a stream from Stremio. See [Streams](STREAMS.md#streams).
- **Watch together**: press T to invite someone to watch along live, with a link. They only need a browser. See [Watching together](WATCHING-TOGETHER.md#watching-together).
- **Play a folder**: open or drop a folder and its videos play in order, one after the other, including those in subfolders. A toast shows the name of each video as it starts.
- **Playlist**: press L (or the playlist button in the control bar) to see what plays next. Click a video to play it, remove videos, drag them to reorder (or press Alt+↑ / Alt+↓ on a focused row), and shuffle the list when it has more than one video; the video that plays stays first. Press + to add videos to the end of the playlist.
- **Continue a playlist**: the playlist is saved as it changes. After a restart, the start screen offers to continue it at the video you were watching, from where you left off.
- **Subtitles**: `.vtt` and `.srt` files with the same name as the video, with or without a language (`Film.srt`, `Film.nl.srt`), are picked up when you open a folder, or the video and the subtitles together. With more than one, your browser's first language goes first. For videos you open by themselves, choose Find Subtitles in a Folder… in the settings once for each folder or network share you keep videos in; subfolders are included (Chrome and Edge): browsers don't let a page look next to a file otherwise. You can also drop a subtitle file onto a playing video. The settings make them bigger or smaller (50% to 300%) and put a dark background behind them; both are remembered.
- **Make subtitles** from what is said in a video, translated if you like, with Make Subtitles… in the settings. It happens on your own device. See [Making subtitles](SUBTITLES.md#making-subtitles).
- **Playback speed**: from 0.25× to 3× with [ and ] (or < and >), = for normal speed, or the Speed row in the settings. The pitch stays the same, also for files played with WebCodecs, whose audio is time-stretched in the app. The speed carries over to the next video until the app is closed.
- **Recently played and resume**: the start screen lists the last 10 files, which you can clear, and videos continue where you left off.
- **GNOME look**: the interface follows libadwaita and the [style guide](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/STYLEGUIDE.md) of JSMusicDB, in light or dark to match the system. The control bar and the playlist are frosted glass over the video. The [Dark Reader](https://darkreader.org) extension leaves it alone, as the app has its own dark style. The player uses its own controls (not the browser's) for every video: play/pause, position, volume, subtitles, picture-in-picture and fullscreen. Point at the position bar, or drag it, to see the time there. On a phone, picture-in-picture is only in the right-click menu, to make room. Click the video to play or pause, double-click for fullscreen, scroll to change the volume, right-click for a menu with what you can do at that moment, and the shortcuts.
- **Settings**: the button with the sliders in the control bar opens a panel with the speed, fit, window size, upscaling, subtitles and audio output. It stays open while you try things out; click the video or press Esc to close it. On a phone, Watch Together is in there too. People who watch along have the settings that are their own.
- **Video details**: Video Details… in the right-click menu shows the name, size, duration, resolution, codecs and bitrates of the video that plays. For a video from an opened folder it also shows the path, starting at that folder: browsers don't tell a page where on your computer a file is.
- **Media keys and OS media controls**: play/pause, seek and next/previous work from the keyboard's media keys, headsets and the system media controls.
- **Picture-in-picture** with keyboard shortcuts still working in the floating window. Switching away from a playing video can also pop it out automatically.
- **Fullscreen on any screen**: pick which connected display to go fullscreen on.
- **Choose audio output**: send the sound to a different speaker or headset than the system default.
- **Plays more formats with WebCodecs**: files the browser's own player can't open are decoded in the app instead. This covers MPEG-TS recordings (`.ts`, `.m2ts`, `.mts`) and videos with AC-3 / E-AC-3 (Dolby Digital) audio, common in `.mkv` and `.mp4` movie files. This happens automatically; turn on [debug info](../README.md#debug-info) to see when.
- **H.265 / HEVC everywhere**: on devices without a hardware HEVC decoder (common on Linux), HEVC video is decoded in software, using FFmpeg's decoder compiled to WebAssembly. This needs a one-time build step; see [Software HEVC decoder](HEVC.md#software-hevc-decoder).
- **Playback checks**: when a file can't be played, the app tells you why (for example, the browser can't decode HEVC), also for streams from sites that let other sites read them, and warns when a video is likely to stutter on this device.
- **App shortcuts**: right-click the installed app's icon (or long-press it) for previous, play/pause, next and mute/unmute. They control the running app instead of opening a new window.
- **Share to the app** on Android: share a video from another app and it plays in Open Video.
- **Sized to the video**: the window resizes to fit the video, up to the size of your screen. Press 1, 2, 3 or 4 to size it to 75%, 100%, 150% or 200% of the video; the size is kept for the next video until the app is closed. Resizing works in the installed app; browser tabs can't be resized by a page.
- **Enhanced upscaling**: videos shown larger than they are can be drawn with a sharper scaler, [AMD FidelityFX Super Resolution 1.0](https://gpuopen.com/fidelityfx-superresolution/), or a small neural network from [WebSR](https://github.com/sb2702/websr). It's off by default; turn it on in the settings. See [Upscaling](UPSCALING.md#upscaling).
- **Works offline** after the first visit, except for streams, watching together and making subtitles.

![The playlist panel next to a playing video, with buttons to shuffle, add videos and close](screenshots/playlist.png)

![The start screen in dark mode](screenshots/start-dark.png)

## Keyboard shortcuts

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

![The keyboard shortcuts overlay (?) over a paused video](screenshots/shortcuts.png)

![The right-click menu over a paused video: playback, playlist, fullscreen, opening files and the settings, with their shortcuts](screenshots/context-menu.png)

![The settings panel above the control bar: speed, fit, upscaling, making subtitles and audio output](screenshots/settings.png)

## Supported formats

Supported formats: `.mp4`, `.webm`, `.ogv`, `.mov`, `.avi`, `.mkv`, `.m4v`, `.mpeg`, `.mpg`, `.ts`, `.m2ts`, `.mts`.

Not everything in these containers will play. WebCodecs uses the same video decoders as the browser, so it adds formats, not codecs. Videos using codecs the browser can't decode won't play either way: MPEG-2 (most `.mpeg`/`.mpg` files), DivX/Xvid (most `.avi` files), DTS and TrueHD audio aren't supported.
