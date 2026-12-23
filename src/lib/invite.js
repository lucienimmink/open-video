// Invitations to watch together: the link, and the encrypted messages the
// browsers use to find each other (through netlify/mailbox.js).
//
// A link ends in a secret, after the #, which browsers don't send to the
// server. The name of the mailbox and the encryption key both come from it.
const FRAGMENT = /^#watch=([\w-]{22})$/;
const POLL_INTERVAL = 1500;
// Right after a message, the answer to it is on its way.
const FAST_FOR = 10_000;
const FAST_POLL_INTERVAL = 400;
// After a while it's less likely that someone is about to join.
const SLOW_AFTER = 5 * 60_000;
const SLOW_POLL_INTERVAL = 5000;
// Failed polls in a row before it counts as a problem.
const MAX_FAILURES = 3;

const toBase64Url = bytes =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const fromBase64Url = text =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    character => character.charCodeAt(0),
  );

export const createSecret = () =>
  toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

export const inviteLink = (secret, origin = location.origin) =>
  `${origin}/#watch=${secret}`;

// The secret in an address, or null if it isn't an invitation.
export const secretOf = url => new URL(url).hash.match(FRAGMENT)?.[1] ?? null;

async function derive(secret) {
  const material = await crypto.subtle.importKey(
    'raw',
    fromBase64Url(secret),
    'HKDF',
    false,
    ['deriveBits', 'deriveKey'],
  );
  const parameters = info => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(),
    info: new TextEncoder().encode(`open-video ${info}`),
  });
  const [room, key] = await Promise.all([
    crypto.subtle.deriveBits(parameters('room'), material, 128),
    crypto.subtle.deriveKey(
      parameters('key'),
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ),
  ]);
  return { room: toBase64Url(new Uint8Array(room)), key };
}

// Messages are only valid in the box they were meant for.
const cipher = (iv, box) => ({
  name: 'AES-GCM',
  iv,
  additionalData: new TextEncoder().encode(box),
});

async function encrypt(key, box, message) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    cipher(iv, box),
    key,
    new TextEncoder().encode(JSON.stringify(message)),
  );
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(data))}`;
}

async function decrypt(key, box, text) {
  const [iv, data] = text.split('.').map(fromBase64Url);
  const message = await crypto.subtle.decrypt(cipher(iv, box), key, data);
  return JSON.parse(new TextDecoder().decode(message));
}

// Opens a channel to the others with this link; `box` is where messages for
// this browser go. Set `onmessage` to receive them. `onProblem` is called when
// the server can't be reached.
export async function openChannel(secret, box, { onProblem = () => {} } = {}) {
  const { room, key } = await derive(secret);
  const address = to => `/api/watch/${room}/${to}`;
  const aborter = new AbortController();
  const { signal } = aborter;
  let started = Date.now();
  let lastMessage = 0;
  let failures = 0;
  let timer = null;
  let paused = false;
  let polling = false;

  const channel = {
    onmessage: null,
    async send(to, message) {
      lastMessage = Date.now();
      const response = await fetch(address(to), {
        method: 'POST',
        body: await encrypt(key, to, message),
        signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    },
    // Someone may be about to join: look often again.
    hurry() {
      started = Date.now();
    },
    // Stops looking for messages, until resume().
    pause() {
      paused = true;
      clearTimeout(timer);
    },
    resume() {
      if (!paused) return;
      paused = false;
      poll();
    },
    close() {
      clearTimeout(timer);
      aborter.abort();
    },
  };

  function pollInterval() {
    const now = Date.now();
    if (now - lastMessage < FAST_FOR) return FAST_POLL_INTERVAL;
    return now - started > SLOW_AFTER ? SLOW_POLL_INTERVAL : POLL_INTERVAL;
  }

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      const response = await fetch(address(box), { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      failures = 0;
      for (const text of await response.json()) {
        // Anyone can leave a message, but only with the link a valid one.
        const message = await decrypt(key, box, text).catch(() => null);
        if (!message || signal.aborted) continue;
        lastMessage = Date.now();
        channel.onmessage?.(message);
      }
    } catch {
      if (signal.aborted) return;
      if (++failures === MAX_FAILURES) onProblem();
    }
    polling = false;
    if (signal.aborted || paused) return;
    timer = setTimeout(poll, pollInterval());
  }
  timer = setTimeout(poll);
  return channel;
}
