import { readFileSync } from 'node:fs';
import { loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { handleLogin } from './netlify/account.js';
import { handleIce } from './netlify/ice.js';
import { handleMailbox, memoryStore } from './netlify/mailbox.js';
import { headersFor, parseHeaders } from './scripts/netlify-headers.js';
import { ACCEPT, VIDEO_TYPES } from './src/shared/video-types.js';
import { SHARE_ACTION } from './src/shared/share-target.js';
import {
  APP_SHORTCUTS,
  SHORTCUT_ICON_SIZE,
  shortcutIconPath,
  shortcutURL,
} from './src/shared/app-shortcuts.js';

// `vite preview` sends the headers the site gets on Netlify
// (public/_headers), so the end-to-end tests run under its security policy.
// Not the dev server: its hot reloading needs inline scripts.
const netlifyHeaders = () => ({
  name: 'netlify-headers',
  configurePreviewServer(server) {
    const rules = parseHeaders(readFileSync('public/_headers', 'utf8'));
    server.middlewares.use((request, response, next) => {
      const path = new URL(request.url, 'http://localhost').pathname;
      for (const [name, value] of headersFor(rules, path))
        response.setHeader(name, value);
      next();
    });
  },
});

// The Netlify Functions for watching together (netlify/functions/), with the
// messages in memory. The settings of the TURN server and the account that may
// use it can be in a .env file.
const functions = () => {
  const store = memoryStore();
  const env = loadEnv('', process.cwd(), ['TURN_', 'USER_']);
  const routes = {
    '/api/watch': request => handleMailbox(request, store),
    '/api/ice': request => handleIce(request, env),
    '/api/login': request => handleLogin(request, env),
  };
  const serve = server => {
    for (const [path, handle] of Object.entries(routes))
      server.middlewares.use(path, async (request, response) => {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const reply = await handle(
          new Request(new URL(request.originalUrl, 'http://localhost'), {
            method: request.method,
            headers: ['sec-fetch-site', 'cookie']
              .filter(name => request.headers[name])
              .map(name => [name, request.headers[name]]),
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }),
        );
        response
          .writeHead(reply.status, Object.fromEntries(reply.headers))
          .end(await reply.text());
      });
  };
  return {
    name: 'functions',
    configureServer: serve,
    configurePreviewServer: serve,
  };
};

// Who only reads the website doesn't need the player's service worker, which
// downloads the whole player for offline use.
const websiteWithoutWorker = () => ({
  name: 'website-without-worker',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler: (html, { path }) =>
      path.startsWith('/site/')
        ? html.replace(/<script[^>]*register-sw[^>]*><\/script>/, '')
        : html,
  },
});

export default {
  // Shown on the start screen, to tell which version someone has.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  build: {
    // The WebAssembly decoders (AC-3 ~1.2 MB, HEVC ~1.6 MB) are one chunk
    // each by design, loaded only for files that need them.
    chunkSizeWarningLimit: 1700,
    rolldownOptions: {
      // The player, and the website about it at /site/.
      input: { index: 'index.html', site: 'site/index.html' },
      // Keep license notices (/*! ... */), such as the upscaler's.
      output: { comments: { legal: true } },
    },
  },
  // Made for browsers already; Vite would lose the runtime's files.
  optimizeDeps: { exclude: ['@huggingface/transformers', 'onnxruntime-web'] },
  worker: {
    // The HEVC worker loads its decoder with a dynamic import.
    format: 'es',
    rolldownOptions: {
      output: {
        // The speech worker's own copy of the AC-3 decoder, named so that it
        // can be left out of what is kept offline.
        chunkFileNames: ({ name }) =>
          `assets/${name.includes('ac3') ? 'speech-' : ''}[name]-[hash].js`,
      },
    },
  },
  plugins: [
    netlifyHeaders(),
    functions(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: {
        // The neural upscaler's weights are a .bin file.
        globPatterns: ['**/*.{js,css,html,bin}'],
        // The website is for before you install: it's not kept offline.
        // Making subtitles needs a much larger download anyway.
        globIgnores: ['site/**', 'assets/site-*', 'assets/speech*'],
        // Precache the WebAssembly decoders too, so they work offline.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      includeAssets: ['favicon.ico', 'logo.svg'],
      devOptions: {
        enabled: true,
        type: 'module',
      },
      manifest: {
        id: '/',
        start_url: '/',
        scope: '/',
        name: 'Open Video',
        short_name: 'Open Video',
        description:
          'Free video player in your browser for MP4, MKV, WebM and HEVC, with subtitles, playlists and live streams. Your files stay on your computer.',
        lang: 'en',
        display: 'fullscreen',
        display_override: ['window-controls-overlay', 'standalone'],
        // Turns with the phone; 'natural' would keep it upright.
        orientation: 'any',
        theme_color: '#000000',
        background_color: '#000000',
        launch_handler: {
          client_mode: 'focus-existing',
        },
        categories: ['entertainment', 'video'],
        file_handlers: [
          {
            action: '/',
            accept: VIDEO_TYPES,
            launch_type: 'single-client',
          },
        ],
        shortcuts: APP_SHORTCUTS.map(({ action, icon, ...shortcut }) => ({
          ...shortcut,
          url: shortcutURL(action),
          icons: [
            {
              src: shortcutIconPath(action),
              sizes: `${SHORTCUT_ICON_SIZE}x${SHORTCUT_ICON_SIZE}`,
              type: 'image/png',
            },
          ],
        })),
        share_target: {
          action: SHARE_ACTION,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [{ name: 'video', accept: ACCEPT }],
          },
        },
        icons: [
          {
            src: 'logo-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'logo-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'logo.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: 'maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        screenshots: [
          {
            src: 'screenshot-wide.png',
            sizes: '1280x720',
            type: 'image/png',
            form_factor: 'wide',
            label: 'Playing a video, with the on-screen volume display',
          },
          {
            src: 'screenshot-wide-start.png',
            sizes: '1280x720',
            type: 'image/png',
            form_factor: 'wide',
            label: 'Start screen with recently played videos',
          },
          {
            src: 'screenshot-narrow.png',
            sizes: '720x1280',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'Playing a video, with the on-screen volume display',
          },
          {
            src: 'screenshot-narrow-start.png',
            sizes: '720x1280',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'Start screen with recently played videos',
          },
        ],
      },
    }),
    websiteWithoutWorker(),
  ],
};
