// Playback history in IndexedDB: resume positions for every file, plus the
// file handle (when there is one) so recent files can be reopened; and the
// playlist, so it can be continued after a restart. Streams are saved in the
// place of a handle.
import { isStream } from './streams.js';

const DB_NAME = 'open-video';
const STORE = 'files';
const STATE_STORE = 'state';
const PLAYLIST_KEY = 'playlist';
const VIDEO_FOLDERS_KEY = 'video-folders';
const RECENT_LIMIT = 10;
const HISTORY_LIMIT = 100;

let dbPromise;
const openDb = () =>
  (dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of [STORE, STATE_STORE]) {
        if (!db.objectStoreNames.contains(name))
          db.createObjectStore(name, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));

async function run(mode, fn, storeName = STORE) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

const get = key => run('readonly', store => store.get(key));
const put = entry => run('readwrite', store => store.put(entry));
const getAll = () => run('readonly', store => store.getAll());
const byLastPlayed = (a, b) => b.lastPlayed - a.lastPlayed;

export const fileKey = file =>
  isStream(file) ? file.url : `${file.name}|${file.size}|${file.lastModified}`;

export async function rememberFile(file, handle) {
  const key = fileKey(file);
  const entry = (await get(key)) ?? {
    key,
    name: file.name,
    position: 0,
    duration: 0,
  };
  if (handle) entry.handle = handle;
  entry.lastPlayed = Date.now();
  await put(entry);

  const stale = (await getAll()).sort(byLastPlayed).slice(HISTORY_LIMIT);
  if (stale.length) {
    await run('readwrite', store => {
      for (const { key } of stale) store.delete(key);
    });
  }
}

export async function savePosition(file, position, duration) {
  const entry = await get(fileKey(file));
  if (entry) await put({ ...entry, position, duration });
}

export const getPosition = async file =>
  (await get(fileKey(file)))?.position ?? 0;

export const recentFiles = async () =>
  (await getAll())
    .filter(entry => entry.handle)
    .sort(byLastPlayed)
    .slice(0, RECENT_LIMIT);

export const forgetFile = key => run('readwrite', store => store.delete(key));

// Also forgets the files past the limit, which would otherwise move up into
// the list. Files without a handle were never listed and keep their position.
export async function forgetRecentFiles() {
  const listed = (await getAll()).filter(entry => entry.handle);
  await run('readwrite', store => {
    for (const { key } of listed) store.delete(key);
  });
}

// --- Playlist ----------------------------------------------------------------

// Saves the playlist: entries of { source, subtitle, folder } handles, and
// the index of the one playing. Files without a handle can't be reopened
// later, so they are left out.
export function savePlaylist(entries, index) {
  const current = entries[index];
  const saved = entries
    .filter(entry => !(entry.source instanceof File))
    .map(({ source, subtitle, folder }) => ({
      source,
      subtitle: subtitle instanceof File ? undefined : subtitle,
      folder,
    }));
  if (!saved.length) return clearPlaylist();
  const savedIndex = Math.max(
    0,
    saved.findIndex(entry => entry.source === current?.source),
  );
  return run(
    'readwrite',
    store =>
      store.put({ key: PLAYLIST_KEY, entries: saved, index: savedIndex }),
    STATE_STORE,
  );
}

export const loadPlaylist = () =>
  run('readonly', store => store.get(PLAYLIST_KEY), STATE_STORE);

export const clearPlaylist = () =>
  run('readwrite', store => store.delete(PLAYLIST_KEY), STATE_STORE);

// --- Video folders -----------------------------------------------------------

// The directory handles of the folders to find subtitles in.
export const saveVideoFolders = handles =>
  run(
    'readwrite',
    store => store.put({ key: VIDEO_FOLDERS_KEY, handles }),
    STATE_STORE,
  );

export const loadVideoFolders = async () =>
  (await run('readonly', store => store.get(VIDEO_FOLDERS_KEY), STATE_STORE))
    ?.handles ?? [];
