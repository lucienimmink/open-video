// Playback history in IndexedDB: resume positions for every file, plus the
// file handle (when there is one) so recent files can be reopened.
const DB_NAME = 'open-video';
const STORE = 'files';
const RECENT_LIMIT = 10;
const HISTORY_LIMIT = 100;

let dbPromise;
const openDb = () =>
  (dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));

async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

const get = key => run('readonly', store => store.get(key));
const put = entry => run('readwrite', store => store.put(entry));
const getAll = () => run('readonly', store => store.getAll());
const byLastPlayed = (a, b) => b.lastPlayed - a.lastPlayed;

export const fileKey = file => `${file.name}|${file.size}|${file.lastModified}`;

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
