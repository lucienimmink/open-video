// Videos opened by address instead of from a file. A stream is a plain
// object, { url, name }, so it can be saved like a file handle.
//
// AceStream is peer-to-peer, which a page can't do by itself: the AceStream
// engine on this computer does it, and serves the video as HLS.
const ACE_ENGINE = 'http://127.0.0.1:6878';
const ACE_ID = /^(?:acestream:\/\/)?([0-9a-f]{40})\/?$/i;
const ACE_TIMEOUT = 20_000;
const ACE_STATUS_TIMEOUT = 3000;

export const isStream = source => typeof source?.url === 'string';

// Turns what was typed or pasted into a stream. Throws an error to show when
// it's not something a browser can play. `origin` is the app's own.
export function parseStream(text, origin = location.origin) {
  const input = text.trim();
  const aceId = input.match(ACE_ID)?.[1].toLowerCase();
  if (aceId) {
    return {
      url: `acestream://${aceId}`,
      name: `AceStream ${aceId.slice(0, 8)}`,
    };
  }
  if (/^acestream:/i.test(input))
    throw new Error('An AceStream link has an ID of 40 letters and digits');

  let url;
  try {
    url = new URL(
      /^[a-z][a-z\d+.-]*:/i.test(input) ? input : `https://${input}`,
    );
  } catch {
    throw new Error('This is not a web address');
  }
  // The content security policy (public/_headers) allows the same addresses.
  if (url.protocol !== 'https:' && ![origin, ACE_ENGINE].includes(url.origin))
    throw new Error('Only https:// and acestream:// addresses can be opened');
  return { url: url.href, name: streamName(url) };
}

// The file name; for playlists, which are mostly called "index" or
// "master", the site's name.
function streamName(url) {
  const file = url.pathname.split('/').pop();
  if (!file || isPlaylist(url)) return url.hostname;
  try {
    return decodeURIComponent(file);
  } catch {
    return file;
  }
}

const isPlaylist = url => /\.m3u8?$/i.test(new URL(url).pathname);

// Whether a resolved stream is HLS, going by its address.
export const isHls = stream => isPlaylist(stream.playUrl);

// Gets a stream ready to play: adds `playUrl`, the address of the video.
export async function resolveStream(stream, signal) {
  if (!stream.url.startsWith('acestream:'))
    return { ...stream, playUrl: stream.url };

  const id = stream.url.slice('acestream://'.length);
  let result;
  try {
    const response = await fetch(
      `${ACE_ENGINE}/ace/manifest.m3u8?format=json&id=${id}`,
      { signal: AbortSignal.any([signal, AbortSignal.timeout(ACE_TIMEOUT)]) },
    );
    result = await response.json();
  } catch (error) {
    signal.throwIfAborted();
    throw new Error(
      error.name === 'TimeoutError'
        ? 'the AceStream engine did not answer'
        : 'start the AceStream engine on this computer, and allow access to it if the browser asks',
    );
  }
  if (result.error || !result.response?.playback_url)
    throw new Error(result.error || 'AceStream could not find it');
  const {
    playback_url: playUrl,
    command_url: commandUrl,
    stat_url: statUrl,
  } = result.response;
  return { ...stream, playUrl, commandUrl, statUrl };
}

// How the AceStream engine's download goes, like "40% · 2 peers · 1.2 MB/s".
// Empty for other streams, and when the engine doesn't say.
export async function streamProgress(stream) {
  if (!stream?.statUrl) return '';
  try {
    const response = await fetch(stream.statUrl, {
      signal: AbortSignal.timeout(ACE_STATUS_TIMEOUT),
    });
    return describeProgress((await response.json()).response);
  } catch {
    return '';
  }
}

// `speed_down` is in kB/s; `progress` only counts while prebuffering.
export function describeProgress(status) {
  if (!Number.isFinite(status?.peers)) return '';
  const { peers, progress, speed_down: speed = 0 } = status;
  return [
    status.status === 'prebuf' && `${progress ?? 0}%`,
    peers === 1 ? '1 peer' : `${peers} peers`,
    speed >= 1000 ? `${(speed / 1000).toFixed(1)} MB/s` : `${speed} kB/s`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// Tells the AceStream engine to stop downloading.
export function releaseStream(stream) {
  if (!stream?.commandUrl) return;
  fetch(`${stream.commandUrl}?method=stop`, { keepalive: true }).catch(
    () => {},
  );
}
