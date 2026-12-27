// The ways videos reach the player: file and folder pickers, an address, drag and drop,
// and other apps (share target). Files from the OS: see ./launch.js.
import { dialogs, start } from './dom.js';
import { flash, report } from './messages.js';
import { appendSources, playDirectory, playSources } from './playback.js';
import {
  ACCEPT_WITH_SUBTITLES,
  SUBTITLE_TYPES,
  VIDEO_TYPES,
} from '../shared/video-types.js';
import { showDialog } from '../lib/dialog.js';
import { linkedStream, parseStream } from '../lib/streams.js';
import { SHARED_CACHE, SHARED_KEY } from '../shared/share-target.js';

// What the fallback file input does with its files: play or add them.
let inputAppends = false;

const pickFiles = () =>
  window.showOpenFilePicker({
    id: 'videos',
    multiple: true,
    types: [
      {
        description: 'Videos and subtitles',
        accept: { ...VIDEO_TYPES, ...SUBTITLE_TYPES },
      },
    ],
  });

function openFileInput(append) {
  inputAppends = append;
  start.fileInput.click();
}

export async function openFiles() {
  if (!('showOpenFilePicker' in window)) return openFileInput(false);
  playSources(await pickFiles());
}

export const folderPickerSupported = 'showDirectoryPicker' in window;

export async function openFolder() {
  if (!folderPickerSupported) {
    throw new Error('This browser can’t open folders: drop one instead');
  }
  await playDirectory(await window.showDirectoryPicker({ id: 'video-folder' }));
}

// Asks for the address of a video or stream, and plays it.
export async function openUrl() {
  const input = dialogs.url.querySelector('input');
  input.value = '';
  input.setCustomValidity('');
  if ((await showDialog(dialogs.url)) === 'open')
    playSources([parseStream(input.value)]);
}

// Plays the video in a link to the app (/#url=<address>). Any site can link
// here, so nothing is requested from the address until the user agrees.
let linked = null;

export async function openLink(link) {
  const { hash } = new URL(link);
  // So a reload doesn't ask again.
  if (hash && location.hash === hash)
    history.replaceState(null, '', location.pathname + location.search);
  linked = linkedStream(link);
  const dialog = dialogs.link;
  dialog.querySelector('.link-host').textContent = new URL(linked.url).host;
  dialog.querySelector('.link-address').textContent = linked.url;
  // Another link while it asks replaces the first.
  if (dialog.open) return;
  if ((await showDialog(dialog)) === 'open') playSources([linked]);
}

// The form only submits, and so the dialog only closes, with a valid address.
function setupUrlDialogs() {
  const input = dialogs.url.querySelector('input');
  input.addEventListener('input', () => {
    let problem = '';
    try {
      if (input.value.trim()) parseStream(input.value);
    } catch (error) {
      problem = error.message;
    }
    input.setCustomValidity(problem);
  });
  dialogs.url
    .querySelector('.url-cancel')
    .addEventListener('click', () => dialogs.url.close());
  dialogs.link
    .querySelector('.link-cancel')
    .addEventListener('click', () => dialogs.link.close());
}

// Adds videos to the end of the playlist.
export async function addFiles() {
  if (!('showOpenFilePicker' in window)) return openFileInput(true);
  announceAdded(appendSources(await pickFiles()));
}

const announceAdded = count =>
  count &&
  flash('list-add', count === 1 ? 'Added 1 video' : `Added ${count} videos`);

function setupPickers() {
  const {
    fileInput,
    openFiles: filesButton,
    openFolder: folderButton,
    openUrl: urlButton,
  } = start;
  fileInput.accept = ACCEPT_WITH_SUBTITLES.join(',');
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    if (inputAppends) announceAdded(appendSources(files));
    else playSources(files);
    fileInput.value = '';
  });
  filesButton.addEventListener('click', () => report(openFiles()));
  urlButton.addEventListener('click', () => report(openUrl()));
  folderButton.hidden = !folderPickerSupported;
  folderButton.addEventListener('click', () => report(openFolder()));
}

// Only files from outside count: dragging a playlist row is not a drop.
const hasFiles = dataTransfer => dataTransfer?.types.includes('Files');

function setupDragAndDrop() {
  window.addEventListener('dragover', event => {
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    document.body.classList.add('dropping');
  });
  window.addEventListener('dragleave', event => {
    if (!event.relatedTarget) document.body.classList.remove('dropping');
  });
  window.addEventListener('drop', event => {
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    document.body.classList.remove('dropping');
    report(playDropped(event.dataTransfer));
  });
}

// Must be called during the drop event: the data transfer is only readable
// until the first await.
async function playDropped(dataTransfer) {
  const files = [...dataTransfer.files];
  if (!('getAsFileSystemHandle' in DataTransferItem.prototype)) {
    playSources(files);
    return;
  }
  const pending = [...dataTransfer.items]
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFileSystemHandle());
  const handles = await Promise.all(pending);
  const directory = handles.find(handle => handle?.kind === 'directory');
  if (directory) await playDirectory(directory);
  // Some sources (archives, other apps) give files without a handle.
  else playSources(handles.every(Boolean) ? handles : files);
}

// Web Share Target: the service worker stashed the shared file in a cache.
async function playSharedFile() {
  history.replaceState(null, '', '/');
  const cache = await caches.open(SHARED_CACHE);
  const response = await cache.match(SHARED_KEY);
  if (!response) return;
  await cache.delete(SHARED_KEY);
  const blob = await response.blob();
  const name = decodeURIComponent(
    response.headers.get('x-file-name') ?? 'Shared video',
  );
  playSources([new File([blob], name, { type: blob.type })]);
}

export function setupOpenFiles() {
  setupPickers();
  setupUrlDialogs();
  setupDragAndDrop();
  if (new URLSearchParams(location.search).has('shared')) playSharedFile();
}
