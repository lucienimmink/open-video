// The mailbox browsers use to find each other for watching together:
//   POST /api/watch/<room>/<box>  leaves a message
//   GET  /api/watch/<room>/<box>  takes the messages out, as a JSON array
// Messages are encrypted by the app (src/lib/invite.js) and can't be read
// here. The video itself never comes by: that goes from browser to browser.
//
// `store` has the methods of a Netlify Blobs store that are used here.
const PATH = /^\/api\/watch\/([\w-]{22})\/([\w-]{1,36})$/;
const MAX_LENGTH = 32_000;
const MAX_MESSAGES = 20;
// Older messages are from someone who is gone.
const MAX_AGE = 10 * 60_000;

const reply = (status, body = null) =>
  new Response(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      'content-type': 'application/json',
      'x-content-type-options': 'nosniff',
    },
  });

// Keys are <room>/<box>/<time>-<random>, so they sort by time.
const timeOf = key => Number(key.split('/').pop().split('-')[0]);

export async function handleMailbox(request, store) {
  const [, room, box] = new URL(request.url).pathname.match(PATH) ?? [];
  if (!room) return reply(404);
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return reply(403);
  const prefix = `${room}/${box}/`;

  if (request.method === 'POST') {
    const message = await request.text();
    if (!message || message.length > MAX_LENGTH) return reply(413);
    const { blobs } = await store.list({ prefix });
    if (blobs.length >= MAX_MESSAGES) return reply(429);
    await store.set(`${prefix}${Date.now()}-${crypto.randomUUID()}`, message);
    return reply(204);
  }

  if (request.method === 'GET') {
    const { blobs } = await store.list({ prefix });
    const keys = blobs.map(({ key }) => key).sort();
    const messages = await Promise.all(
      keys.map(async key => {
        const message = await store.get(key);
        await store.delete(key);
        return Date.now() - timeOf(key) < MAX_AGE ? message : null;
      }),
    );
    return reply(200, JSON.stringify(messages.filter(Boolean)));
  }
  return reply(405);
}

// Removes messages nobody took out.
export async function cleanMailboxes(store) {
  const { blobs } = await store.list();
  const old = blobs.filter(({ key }) => Date.now() - timeOf(key) >= MAX_AGE);
  for (const { key } of old) await store.delete(key);
}

// A store in memory, for the dev server and the tests.
export function memoryStore() {
  const entries = new Map();
  return {
    list: async ({ prefix = '' } = {}) => ({
      blobs: [...entries.keys()]
        .filter(key => key.startsWith(prefix))
        .map(key => ({ key })),
    }),
    get: async key => entries.get(key) ?? null,
    set: async (key, value) => void entries.set(key, value),
    delete: async key => void entries.delete(key),
  };
}
