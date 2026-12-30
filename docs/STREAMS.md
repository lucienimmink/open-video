# Streams

[← README](../README.md)

Open URL (W) takes the `https://` address of a video or an HLS playlist (`.m3u8`), live or on demand, an AceStream link (`acestream://` and an ID, or only the ID), or the address of a stream from Stremio on the same computer.

- **Live streams** can be paused, and continue at the newest video. They can't be skipped through or sped up. When data arrives too late, the app waits for it.
- **Buffer**: for a live stream, the control bar shows how many seconds are ready to play in place of the position, in yellow when it's about to run out. While an AceStream link opens or buffers, a message shows its number of peers and download speed.
- **AceStream** is peer-to-peer, which a web page can't do. Install and start the [AceStream](https://www.acestream.org) engine on the same computer; the app plays what it serves on port 6878. The browser may ask whether the site can reach apps on this device: allow it. Opening can take a minute, while the engine finds peers.
- **Stremio**: copy the stream link in Stremio and paste it in Open URL. For torrents that is an address on Stremio's own streaming server, `http://127.0.0.1:11470`, so Stremio has to keep running. The browser may ask for access to apps on this device here too. Magnet links don't work.
- **Links that open a video**: `https://play-video-app.netlify.app/#url=` followed by the address, percent-encoded (`encodeURIComponent` in JavaScript), opens the app with that video. The app shows the address and asks first, as any site can make such a link. A Stremio add-on can offer it for its own streams, as the `externalUrl` of a stream.
- **Not every site works.** HLS, and formats that need WebCodecs, only play from sites that let other sites read their videos (CORS). Other videos play without that, but without enhanced upscaling.
- HLS plays in the best quality offered; it doesn't switch to a lower one on a slow connection. Encrypted (DRM) streams, RTSP, RTMP and magnet links aren't supported.
