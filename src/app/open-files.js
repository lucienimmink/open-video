// The ways files reach the player: file and folder pickers, drag and drop,
// the OS (file handlers) and other apps (share target).
import { start } from './dom.js';
import { flash, report } from './messages.js';
import { appendSources, playDirectory, playSources } from './playback.js';
import {
  ACCEPT_WITH_SUBTITLES,
  SUBTITLE_TYPES,
  VIDEO_TYPES,
} from '../shared/video-types.js';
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

// Adds videos to the end of the playlist.
export async function addFiles() {
  if (!('showOpenFilePicker' in window)) return openFileInput(true);
  announceAdded(appendSources(await pickFiles()));
}

const announceAdded = count =>
  count &&
  flash('list-add', count === 1 ? 'Added 1 video' : `Added ${count} videos`);

function setupPickers() {
  const { fileInput, openFiles: filesButton, openFolder: folderButton } = start;
  fileInput.accept = ACCEPT_WITH_SUBTITLES.join(',');
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    if (inputAppends) announceAdded(appendSources(files));
    else playSources(files);
    fileInput.value = '';
  });
  filesButton.addEventListener('click', () => report(openFiles()));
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

// Files opened with the installed app from the OS (file handlers).
function setupLaunchQueue() {
  if (!('launchQueue' in window)) return;
  window.launchQueue.setConsumer(({ files }) => {
    if (files?.length) playSources(files);
  });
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
  setupDragAndDrop();
  setupLaunchQueue();
  if (new URLSearchParams(location.search).has('shared')) playSharedFile();
}
