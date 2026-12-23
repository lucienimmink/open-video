import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import {
  SHARE_ACTION,
  SHARED_CACHE,
  SHARED_KEY,
} from './shared/share-target.js';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/site(\/|$)/], // the website, a page of its own
  }),
);

// Web Share Target: stash the shared video, then hand off to the page.
registerRoute(
  ({ url }) => url.pathname === SHARE_ACTION,
  async ({ request }) => {
    const file = (await request.formData()).get('video');
    if (file instanceof File) {
      const cache = await caches.open(SHARED_CACHE);
      await cache.put(
        SHARED_KEY,
        new Response(file, {
          headers: {
            'content-type': file.type,
            'x-file-name': encodeURIComponent(file.name),
          },
        }),
      );
    }
    return Response.redirect('/?shared', 303);
  },
  'POST',
);
