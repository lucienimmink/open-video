# Deployment

[← README](../README.md)

The app is a static site on [Netlify](https://www.netlify.com): `dist/` after `pnpm build`. Netlify compresses files with Brotli and sends HSTS by itself; [public/_headers](../public/_headers) adds the rest:

- **Content security policy**: the page only loads this site's own scripts, styles, images and workers; no inline scripts or styles, no `eval()`. Exceptions it needs: `'wasm-unsafe-eval'` to compile the WebAssembly decoders, `blob:` URLs for videos and for Mediabunny's workers, and, for [streams](STREAMS.md#streams), video and requests from any `https:` site (also used to download the speech models) and from the AceStream engine on this computer (`http://127.0.0.1:6878`) and Stremio's streaming server (`http://127.0.0.1:11470`).
- **Other security headers**: no framing by other sites, no MIME sniffing, no referrer, an isolated browsing context (`Cross-Origin-Opener-Policy`), files only for this site (`Cross-Origin-Resource-Policy`), and no camera, location, payment or USB access (`Permissions-Policy`; the microphone stays allowed, see [Permission prompts](BROWSER-SUPPORT.md#permission-prompts)).
- **Caching**: built files in `/assets/` have a content hash in their name and are cached for a year as immutable. Icons and screenshots are cached for a day, then refreshed in the background. `index.html`, `sw.js` and the manifest keep Netlify's default, checked on every visit, so a new deploy shows up right away.

`pnpm preview` sends the same headers (a small plugin in `vite.config.js`), so the end-to-end tests run under the same policy as the live site; a test fails when the policy blocks anything. The dev server (`pnpm dev`) doesn't: its hot reloading needs inline scripts. A new feature that loads something from elsewhere needs its source added to the policy.

The site's address is written out in full where search engines and link previews need it: the metadata in `index.html`, `public/robots.txt` and `public/sitemap.xml`. Change it there when the site moves; a unit test checks that they agree.

To check the live headers:

```sh
curl -sI https://play-video-app.netlify.app/
```
