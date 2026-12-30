// The folders the user keeps videos in. A video opened by itself gives no
// access to the files next to it; with access to a folder it is in, its
// subtitles can be found anyway. Only for browsers with a folder picker.
import { session } from './session.js';
import { isSubtitle } from '../shared/video-types.js';
import { matchSubtitle } from '../lib/subtitle-match.js';
import { loadVideoFolders, saveVideoFolders } from '../lib/storage.js';

// { handle, lapsed }: lapsed when the browser wants the user to allow access
// again.
let folders = [];
let restored = null;

export const videoFolders = () => folders;

async function setFolders(changed) {
  await saveVideoFolders(changed.map(({ handle }) => handle));
  folders = changed;
  session.emit('settingschange');
}

export async function addVideoFolder() {
  const handle = await window.showDirectoryPicker({ id: 'video-folder' });
  await restored;
  const same = await Promise.all(
    folders.map(folder => folder.handle.isSameEntry(handle)),
  );
  // One that was there already now has access again.
  await setFolders([
    ...folders.filter((_, i) => !same[i]),
    { handle, lapsed: false },
  ]);
}

export const removeVideoFolder = folder =>
  setFolders(folders.filter(other => other !== folder));

const hasAccess = async handle =>
  (await handle.queryPermission()) === 'granted';

// Asks for access if needed. Returns whether there is.
export async function allowVideoFolder(folder) {
  const { handle } = folder;
  let granted = await hasAccess(handle);
  try {
    granted ||= (await handle.requestPermission()) === 'granted';
  } catch {
    // Browsers only ask right after a click or key press, which a video
    // opened from the file manager doesn't have.
  }
  folder.lapsed = !granted;
  session.emit('settingschange');
  return granted;
}

// Looks for the subtitle file next to a video (a file handle) that is in the
// folder it was opened with (`opened`, if any), or in one of the video folders
// or their subfolders. Returns { subtitle }, if there is one,
// or { blocked }: the name of the folder that needs access first. Only asks
// for access to a folder the video is in.
export async function findSubtitle(video, opened) {
  if (opened && (await hasAccess(opened))) {
    const path = await opened.resolve(video);
    if (path) return { subtitle: await subtitleIn(opened, path) };
  }
  await restored;
  const containing = [];
  for (const folder of folders) {
    const path = await folder.handle.resolve(video);
    if (path) containing.push({ folder, path });
  }
  // One folder can be in another: no need to ask if either has access.
  containing.sort((a, b) => a.folder.lapsed - b.folder.lapsed);
  for (const { folder, path } of containing) {
    if (await allowVideoFolder(folder))
      return { subtitle: await subtitleIn(folder.handle, path) };
  }
  return { blocked: containing[0]?.folder.handle.name };
}

async function subtitleIn(root, path) {
  const name = path.at(-1);
  let directory = root;
  for (const part of path.slice(0, -1))
    directory = await directory.getDirectoryHandle(part);
  const subtitles = [];
  for await (const entry of directory.values())
    if (entry.kind === 'file' && isSubtitle(entry.name)) subtitles.push(entry);
  subtitles.sort((a, b) => a.name.localeCompare(b.name));
  return matchSubtitle(name, subtitles, navigator.languages);
}

async function restore() {
  const handles = await loadVideoFolders();
  folders = await Promise.all(
    handles.map(async handle => ({
      handle,
      lapsed: !(await hasAccess(handle)),
    })),
  );
  session.emit('settingschange');
}

export function setupVideoFolders() {
  restored = restore().catch(() => {});
}
