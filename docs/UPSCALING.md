# Upscaling

[← README](../README.md)

The Upscaling row in the settings (or U) has three settings; the choice is remembered.

- **Standard** (the default) leaves scaling to the browser. This is also the setting for upscaling by the graphics driver, such as NVIDIA RTX Video Super Resolution: turn that on in the driver's own settings, where your browser and graphics card support it. A web page can't detect it or turn it on, so the app can't show whether it is active.
- **Enhanced** draws the video with FSR 1.0 in WebGL2, for smoother edges and a sharper picture. It covers the browser's output, so driver upscaling has no effect with it (nor with Neural). It needs a graphics card, and turns itself off when that can't keep up.
- **Neural** first doubles the video's size with a small neural network (WebSR's cnn-s, also in WebGL2), for the sharpest picture. It needs a faster graphics card, and about 300 MB of its memory for a 1080p video. When the card can't keep up, or for videos larger than 1080p, Enhanced is used instead.

Enhanced and Neural are only used while the video is shown larger than its own resolution, and not for HDR videos, which would lose their HDR range. In browsers without Document Picture-in-Picture, the floating window shows the video without them. [Debug info](../README.md#debug-info) shows what is in use.
