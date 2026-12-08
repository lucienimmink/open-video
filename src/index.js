import './index.css';
import {
  ACCEPT_WITH_SUBTITLES,
  SUBTITLE_TYPES,
  VIDEO_TYPES,
  isSubtitle,
  isVideo,
} from './video-types.js';
import { SHARED_CACHE, SHARED_KEY } from './share-target.js';
import {
  forgetFile,
  getPosition,
  recentFiles,
  rememberFile,
  savePosition,
} from './storage.js';
import { checkDecoding, describePlaybackError } from './capabilities.js';
import {
  enterPictureInPicture,
  isPictureInPicture,
  pictureInPictureSupported,
  togglePictureInPicture,
} from './pip.js';
import { setupMediaSession } from './media-session.js';
import { addSubtitles, clearSubtitles, toggleSubtitles } from './subtitles.js';
import {
  audioOutputSupported,
  chooseAudioOutput,
  restoreAudioOutput,
} from './audio-output.js';
import { chooseScreen, screensSupported, toggleFullscreen } from './screens.js';

const $ = selector => document.querySelector(selector);
const video = $('video');
const banner = $('.banner');
const bannerText = $('.banner-text');
const feedback = $('.key-feedback');
const fileInput = $('input[type=file]');
const folderButton = $('[data-action=open-folder]');
const recentSection = $('.recent');
const recentList = $('.recent-list');
const audioDialog = $('.audio-dialog');
const screenDialog = $('.screen-dialog');

const SEEK_STEP = 5;
const VOLUME_STEP = 0.05;
const SAVE_INTERVAL = 5000;
const collator = new Intl.Collator(undefined, { numeric: true });

// A playlist entry's source is a FileSystemFileHandle, or a File when the
// browser gave us no handle (file input fallback, browsers without handles).
let playlist = [];
let index = -1;
let currentFile = null;
let currentUrl = null;
let lastSaved = 0;
let feedbackAnimation = null;
let bannerTimer = null;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const toFile = source => (source instanceof File ? source : source.getFile());
const handleOf = source => (source instanceof File ? null : source);

function formatTime(seconds) {
  const s = Math.floor(seconds % 60);
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// --- Messages and feedback ---------------------------------------------------

function showMessage(text, { warning = false, timeout = 0 } = {}) {
  clearTimeout(bannerTimer);
  bannerText.textContent = text;
  banner.classList.toggle('warning', warning);
  banner.classList.remove('hidden');
  if (timeout) bannerTimer = setTimeout(hideMessage, timeout);
}
const hideMessage = () => banner.classList.add('hidden');
const showWarning = text => showMessage(text, { warning: true, timeout: 5000 });

const report = promise =>
  promise.catch(error => {
    if (error.name !== 'AbortError') showMessage(error.message);
  });

function flash(symbol) {
  feedbackAnimation?.cancel();
  video.controls = false;
  feedback.textContent = symbol;
  feedbackAnimation = feedback.animate(
    { opacity: [1, 0] },
    { duration: 1000, fill: 'forwards', easing: 'ease-in' },
  );
  feedbackAnimation.onfinish = () => {
    video.controls = true;
  };
}

// --- Start screen and recent files -------------------------------------------

function showStart() {
  document.body.classList.add('idle');
  document.title = 'Open Video';
  renderRecent();
}

async function renderRecent() {
  const entries = await recentFiles().catch(() => []);
  recentList.replaceChildren(
    ...entries.map(entry => {
      const item = document.createElement('li');
      const open = document.createElement('button');
      open.className = 'recent-open';
      open.textContent = entry.name;
      if (entry.duration) {
        const progress = document.createElement('span');
        progress.className = 'recent-progress';
        progress.textContent = `${formatTime(entry.position)} / ${formatTime(entry.duration)}`;
        open.append(progress);
      }
      open.addEventListener('click', () => report(playRecent(entry)));
      const remove = document.createElement('button');
      remove.className = 'recent-remove';
      remove.textContent = '×';
      remove.ariaLabel = `Remove ${entry.name} from recently played`;
      remove.addEventListener('click', async () => {
        await forgetFile(entry.key);
        renderRecent();
      });
      item.append(open, remove);
      return item;
    }),
  );
  recentSection.classList.toggle('hidden', !entries.length);
}

async function playRecent({ key, name, handle }) {
  if (
    (await handle.queryPermission()) !== 'granted' &&
    (await handle.requestPermission()) !== 'granted'
  ) {
    return;
  }
  try {
    await handle.getFile();
  } catch {
    await forgetFile(key);
    showMessage(`${name} is no longer available`);
    renderRecent();
    return;
  }
  playSources([handle]);
}

// --- Playlist ----------------------------------------------------------------

function matchSubtitle(videoSource, subtitles) {
  const base = videoSource.name.replace(/\.[^.]+$/, '');
  return subtitles.find(sub => sub.name.startsWith(`${base}.`));
}

// Plays a list of handles or Files: videos become the playlist, subtitle
// files are paired with the video of the same name. Subtitles on their own
// are added to the video that is playing.
function playSources(sources) {
  const subtitles = sources.filter(source => isSubtitle(source.name));
  const videos = sources.filter(source => !isSubtitle(source.name));
  if (!videos.length) {
    if (subtitles.length && currentFile) {
      loadSubtitles(subtitles[0]).then(ok => ok && flash('💬'));
    }
    return;
  }
  playlist = videos.map(source => ({
    source,
    subtitle: matchSubtitle(source, subtitles),
  }));
  playIndex(0);
}

async function playDirectory(directory) {
  const entries = [];
  for await (const entry of directory.values()) {
    if (
      entry.kind === 'file' &&
      (isVideo(entry.name) || isSubtitle(entry.name))
    )
      entries.push(entry);
  }
  if (!entries.some(entry => isVideo(entry.name))) {
    showMessage(`No videos found in ${directory.name}`);
    return;
  }
  playSources(entries.sort((a, b) => collator.compare(a.name, b.name)));
}

async function playIndex(i) {
  const entry = playlist[i];
  if (!entry) return;
  index = i;
  try {
    load(await toFile(entry.source), handleOf(entry.source));
  } catch (error) {
    showMessage(`Couldn't open ${entry.source.name}: ${error.message}`);
    showStart();
    return;
  }
  if (entry.subtitle) loadSubtitles(entry.subtitle);
}

async function loadSubtitles(source) {
  try {
    await addSubtitles(video, await toFile(source));
    return true;
  } catch {
    showWarning(`Couldn't load subtitles from ${source.name}`);
    return false;
  }
}

function load(file, handle) {
  saveCurrentPosition();
  currentFile = file;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);
  clearSubtitles(video);
  video.src = currentUrl; // `autoplay` attribute starts playback
  video.controls = true;
  document.body.classList.remove('idle');
  document.activeElement?.blur();
  hideMessage();
  rememberFile(file, handle).catch(() => {});
  mediaSession.update({
    title: file.name,
    hasPrevious: index > 0,
    hasNext: index < playlist.length - 1,
  });
}

const previous = () => index > 0 && playIndex(index - 1);
const next = () => index < playlist.length - 1 && playIndex(index + 1);

function saveCurrentPosition() {
  if (!currentFile || !Number.isFinite(video.duration)) return;
  const position = video.ended ? 0 : video.currentTime;
  savePosition(currentFile, position, video.duration).catch(() => {});
}

// --- Video events --------------------------------------------------------------

function resizeToVideo() {
  if (document.fullscreenElement || isPictureInPicture()) return;
  const chromeHeight = window.outerHeight - window.innerHeight;
  window.resizeTo(
    Math.min(screen.availWidth, video.videoWidth),
    Math.min(screen.availHeight, video.videoHeight + chromeHeight),
  );
}

video.addEventListener('loadedmetadata', async () => {
  const file = currentFile;
  document.title = file.name;
  resizeToVideo();

  const position = await getPosition(file).catch(() => 0);
  if (file !== currentFile) return;
  if (position > SEEK_STEP && position < video.duration - 2 * SEEK_STEP) {
    video.currentTime = position;
    flash('↩️');
  }

  const result = await checkDecoding(file, {
    width: video.videoWidth,
    height: video.videoHeight,
    duration: video.duration,
  });
  if (file === currentFile && result?.supported && !result.smooth) {
    showWarning(
      `${result.codec} at ${video.videoWidth}×${video.videoHeight} may not play smoothly on this device`,
    );
  }
});
video.addEventListener('error', async () => {
  const file = currentFile;
  if (!file) return;
  const message = await describePlaybackError(file, video);
  if (file !== currentFile) return;
  showMessage(message);
  showStart();
});
video.addEventListener('pause', () => {
  document.title = `Paused: ${currentFile.name}`;
  saveCurrentPosition();
});
video.addEventListener('play', () => {
  document.title = currentFile.name;
});
video.addEventListener('timeupdate', () => {
  if (Date.now() - lastSaved < SAVE_INTERVAL) return;
  lastSaved = Date.now();
  saveCurrentPosition();
});
video.addEventListener('ended', () => {
  saveCurrentPosition();
  next();
});
window.addEventListener('pagehide', saveCurrentPosition);

// --- Opening files -------------------------------------------------------------

async function openFiles() {
  if (!('showOpenFilePicker' in window)) {
    fileInput.click();
    return;
  }
  const handles = await window.showOpenFilePicker({
    id: 'videos',
    multiple: true,
    types: [
      {
        description: 'Videos and subtitles',
        accept: { ...VIDEO_TYPES, ...SUBTITLE_TYPES },
      },
    ],
  });
  playSources(handles);
}

async function openFolder() {
  await playDirectory(await window.showDirectoryPicker({ id: 'video-folder' }));
}

fileInput.accept = ACCEPT_WITH_SUBTITLES.join(',');
fileInput.addEventListener('change', () => {
  playSources([...fileInput.files]);
  fileInput.value = '';
});
$('[data-action=open-files]').addEventListener('click', () =>
  report(openFiles()),
);
folderButton.hidden = !('showDirectoryPicker' in window);
folderButton.addEventListener('click', () => report(openFolder()));

window.addEventListener('dragover', event => {
  event.preventDefault();
  document.body.classList.add('dropping');
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('dropping');
});
window.addEventListener('drop', async event => {
  event.preventDefault();
  document.body.classList.remove('dropping');
  if (!('getAsFileSystemHandle' in DataTransferItem.prototype)) {
    playSources([...event.dataTransfer.files]);
    return;
  }
  // Read everything before the first await: the data transfer is only
  // readable during the event.
  const files = [...event.dataTransfer.files];
  const pending = [...event.dataTransfer.items]
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFileSystemHandle());
  const handles = await Promise.all(pending);
  const directory = handles.find(handle => handle?.kind === 'directory');
  if (directory) report(playDirectory(directory));
  // Some sources (archives, other apps) give files without a handle.
  else playSources(handles.every(Boolean) ? handles : files);
});

if ('launchQueue' in window) {
  window.launchQueue.setConsumer(({ files }) => {
    if (files?.length) playSources(files);
  });
}

// Web Share Target: the service worker stashed the shared file in a cache.
async function consumeSharedFile() {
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
if (new URLSearchParams(location.search).has('shared')) consumeSharedFile();

// --- Keyboard and media keys ---------------------------------------------------

const seekBy = seconds => {
  video.currentTime = clamp(
    video.currentTime + seconds,
    0,
    video.duration || 0,
  );
};

const pipOptions = { video, extras: [feedback], onKeydown };

const mediaSession = setupMediaSession(video, {
  seekBy,
  previous,
  next,
  enterPictureInPicture: () => report(enterPictureInPicture(pipOptions)),
});

// Each action returns the symbol to flash, if any.
const playerActions = {
  ArrowLeft() {
    seekBy(-SEEK_STEP);
    return '⏪';
  },
  ArrowRight() {
    seekBy(SEEK_STEP);
    return '⏩';
  },
  ArrowUp() {
    video.volume = clamp(video.volume + VOLUME_STEP, 0, 1);
    return '🔊';
  },
  ArrowDown() {
    video.volume = clamp(video.volume - VOLUME_STEP, 0, 1);
    return '🔉';
  },
  ' '() {
    if (video.paused) {
      video.play().catch(() => {});
      return '▶️';
    }
    video.pause();
    return '⏸';
  },
  N() {
    if (next() !== false) return '⏭';
  },
  P() {
    if (previous() !== false) return '⏮';
  },
  p() {
    if (!pictureInPictureSupported)
      showWarning("This browser doesn't support picture-in-picture");
    else report(togglePictureInPicture(pipOptions));
  },
  c() {
    const showing = toggleSubtitles(video);
    if (showing === null)
      showWarning('No subtitles: drop a .srt or .vtt file on the video');
    else return showing ? '💬' : 'CC off';
  },
};

const appActions = {
  o() {
    report(openFiles());
  },
  f() {
    report(toggleFullscreen());
  },
  s() {
    if (!screensSupported)
      showWarning("This browser can't choose a screen; press F for fullscreen");
    else report(chooseScreen(screenDialog));
  },
  a() {
    if (!audioOutputSupported)
      showWarning("This browser can't choose an audio output");
    else report(chooseAudioOutput(video, audioDialog));
  },
};

function onKeydown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (event.target.closest?.('button, input, select, textarea')) return;
  const action =
    appActions[event.key] ?? (currentFile && playerActions[event.key]);
  if (!action) return;
  event.preventDefault();
  const symbol = action();
  if (symbol) flash(symbol);
}
window.addEventListener('keydown', onKeydown);

restoreAudioOutput(video);
renderRecent();
