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
import { addSubtitles, clearSubtitles } from './subtitles.js';
import {
  audioOutputSupported,
  chooseAudioOutput,
  restoreAudioOutput,
} from './audio-output.js';
import { chooseScreen, screensSupported, toggleFullscreen } from './screens.js';
import { icon } from './icons.js';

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
const subtitleOverlay = $('.subtitle-overlay');
const controls = $('.controls');
const seekBar = $('.control-seek');
const elapsedLabel = $('.control-elapsed');
const durationLabel = $('.control-duration');
const volumeSlider = $('.control-volume-slider');
const controlButtons = {
  previous: $('.control-previous'),
  play: $('.control-play'),
  next: $('.control-next'),
  mute: $('.control-mute'),
  subtitles: $('.control-subtitles'),
  pip: $('.control-pip'),
  fullscreen: $('.control-fullscreen'),
};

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
// What is playing: the <video> element, or a WebCodecsPlayer for files the
// element can't play by itself (see webcodecs.js).
let media = video;
let player = null;
let subtitlesVisible = true;
let pointerTimer = null;

const webCodecsSupported = 'VideoDecoder' in window && 'AudioDecoder' in window;

// Debug flag: technical notices and a panel with details about the playing
// video. Turn on with ?debug in the URL (?debug=0 turns it off) or Shift+D;
// the setting is remembered.
const DEBUG_KEY = 'debug';
{
  const value = new URLSearchParams(location.search).get('debug');
  if (value !== null)
    localStorage.setItem(DEBUG_KEY, value === '0' ? '0' : '1');
}
let debug = localStorage.getItem(DEBUG_KEY) === '1';
let fileInfo = null;
const loadWebCodecs = () => import('./webcodecs.js');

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

function showMessage(text, { tone = 'error', timeout = 0 } = {}) {
  clearTimeout(bannerTimer);
  bannerText.textContent = text;
  banner.dataset.tone = tone;
  banner.classList.remove('hidden');
  if (timeout) bannerTimer = setTimeout(hideMessage, timeout);
}
const hideMessage = () => banner.classList.add('hidden');
$('.banner-close').addEventListener('click', hideMessage);
const showWarning = text =>
  showMessage(text, { tone: 'warning', timeout: 5000 });

const report = promise =>
  promise.catch(error => {
    if (error.name !== 'AbortError') showMessage(error.message);
  });

// Shows an on-screen display like GNOME's: an icon, an optional label (time,
// volume) and an optional level bar (0–1).
function flash(iconName, detail = '', level = null) {
  feedbackAnimation?.cancel();
  const label = document.createElement('span');
  label.className = 'osd-label';
  label.textContent = detail;
  const parts = [icon(iconName), label];
  if (level !== null) {
    const bar = document.createElement('span');
    bar.className = 'osd-level';
    bar.style.setProperty('--level', String(clamp(level, 0, 1)));
    parts.push(bar);
  }
  feedback.replaceChildren(...parts);
  feedbackAnimation = feedback.animate(
    { opacity: [1, 0] },
    { duration: 1000, fill: 'forwards', easing: 'ease-in' },
  );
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
      const title = document.createElement('span');
      title.className = 'row-title';
      title.textContent = entry.name;
      open.append(title);
      if (entry.duration) {
        const progress = document.createElement('span');
        progress.className = 'row-subtitle';
        progress.textContent = `${formatTime(entry.position)} / ${formatTime(entry.duration)}`;
        open.append(progress);
      }
      open.addEventListener('click', () => report(playRecent(entry)));
      const remove = document.createElement('button');
      remove.className = 'recent-remove flat circular';
      remove.append(icon('close'));
      remove.ariaLabel = `Remove ${entry.name} from recently played`;
      remove.title = 'Remove from recently played';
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
      loadSubtitles(subtitles[0]).then(ok => ok && flash('subtitles'));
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
    await load(await toFile(entry.source), handleOf(entry.source));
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
    // Cues are drawn by renderSubtitles(), so they can move out of the way
    // of the controls (and with WebCodecs the element's clock isn't the
    // video's). cuechange gives exact timing for native playback.
    video.textTracks[0].oncuechange = renderSubtitles;
    subtitlesVisible = true;
    renderSubtitles();
    updateControls();
    return true;
  } catch {
    showWarning(`Couldn't load subtitles from ${source.name}`);
    return false;
  }
}

async function load(file, handle) {
  saveCurrentPosition();
  stopWebCodecs();
  currentFile = file;
  loadFileInfo(file);
  clearSubtitles(video);
  renderSubtitles();
  document.body.classList.remove('idle');
  document.activeElement?.blur();
  hideMessage();
  rememberFile(file, handle).catch(() => {});
  mediaSession.update({
    title: file.name,
    hasPrevious: index > 0,
    hasNext: index < playlist.length - 1,
  });

  if (webCodecsSupported) {
    const { needsWebCodecs } = await loadWebCodecs();
    if ((await needsWebCodecs(file)) && (await startWebCodecs(file))) return;
  }
  if (file !== currentFile) return;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);
  video.src = currentUrl; // `autoplay` attribute starts playback
}

// Plays `file` with WebCodecs. Resolves false if it can't be played that way.
async function startWebCodecs(file) {
  const { WebCodecsPlayer } = await loadWebCodecs();
  const opened = await WebCodecsPlayer.open(file);
  if (!opened) return false;
  if (file !== currentFile) {
    opened.destroy();
    return true;
  }
  player = opened;
  media = player;
  for (const [type, handler] of Object.entries(mediaEvents)) {
    player.addEventListener(type, handler);
  }
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = null;
  video.removeAttribute('src');
  video.srcObject = player.stream;
  document.body.classList.add('webcodecs');
  video.play().catch(() => {});
  await player.load();
  await player.play();
  if (debug) {
    showMessage('Playing with WebCodecs', { tone: 'info', timeout: 3000 });
  }
  return true;
}

function stopWebCodecs() {
  if (!player) return;
  player.destroy();
  player = null;
  media = video;
  video.srcObject = null;
  document.body.classList.remove('webcodecs');
  subtitleOverlay.hidden = true;
}

const previous = () => index > 0 && playIndex(index - 1);
const next = () => index < playlist.length - 1 && playIndex(index + 1);

function saveCurrentPosition() {
  if (!currentFile || !Number.isFinite(media.duration)) return;
  const position = media.ended ? 0 : media.currentTime;
  savePosition(currentFile, position, media.duration).catch(() => {});
}

// --- Video events --------------------------------------------------------------

function resizeToVideo() {
  if (document.fullscreenElement || isPictureInPicture()) return;
  const chromeHeight = window.outerHeight - window.innerHeight;
  window.resizeTo(
    Math.min(screen.availWidth, media.videoWidth),
    Math.min(screen.availHeight, media.videoHeight + chromeHeight),
  );
}

async function onLoadedMetadata() {
  const file = currentFile;
  document.title = file.name;
  resizeToVideo();
  updateControls();

  const position = await getPosition(file).catch(() => 0);
  if (file !== currentFile) return;
  if (position > SEEK_STEP && position < media.duration - 2 * SEEK_STEP) {
    media.currentTime = position;
    flash('resume', `Resumed at ${formatTime(position)}`);
  }

  const result = await checkDecoding(file, {
    width: media.videoWidth,
    height: media.videoHeight,
    duration: media.duration,
  });
  if (file === currentFile && result?.supported && !result.smooth) {
    showWarning(
      `${result.codec} at ${media.videoWidth}×${media.videoHeight} may not play smoothly on this device`,
    );
  }
}

async function onError() {
  const file = currentFile;
  if (!file) return;
  // The element couldn't play it; WebCodecs may still manage.
  if (media === video && webCodecsSupported && (await startWebCodecs(file)))
    return;
  const message = await describePlaybackError(file, video);
  if (file !== currentFile) return;
  showMessage(message);
  showStart();
}

function onPlayStateChange() {
  document.title = media.paused
    ? `Paused: ${currentFile.name}`
    : currentFile.name;
  document.body.classList.toggle('paused', media.paused);
  mediaSession.updateState();
  mediaSession.updatePosition();
  updateControls();
  if (media.paused) saveCurrentPosition();
}

function onTimeUpdate() {
  updateControls();
  renderSubtitles();
  if (Date.now() - lastSaved < SAVE_INTERVAL) return;
  lastSaved = Date.now();
  saveCurrentPosition();
}

function onSeeked() {
  mediaSession.updatePosition();
  updateControls();
  renderSubtitles();
}

function onEnded() {
  saveCurrentPosition();
  next();
}

// Events from the <video> element, or from the WebCodecs player. With
// WebCodecs, the element's own events are about its stream and are ignored.
const forCurrentMedia = handler => event => {
  if (event.target === media) handler(event);
};
const mediaEvents = Object.fromEntries(
  Object.entries({
    loadedmetadata: onLoadedMetadata,
    error: onError,
    play: onPlayStateChange,
    pause: onPlayStateChange,
    timeupdate: onTimeUpdate,
    seeked: onSeeked,
    durationchange: updateControls,
    ended: onEnded,
  }).map(([type, handler]) => [type, forCurrentMedia(handler)]),
);
for (const [type, handler] of Object.entries(mediaEvents)) {
  video.addEventListener(type, handler);
}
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

// --- Controls and subtitles (libadwaita style, for both engines) -------------

function renderSubtitles() {
  const track = video.textTracks[0];
  const lines = [];
  if (currentFile && subtitlesVisible && track?.cues) {
    const time = media.currentTime;
    for (const cue of track.cues) {
      if (cue.startTime <= time && time < cue.endTime)
        lines.push(cue.getCueAsHTML().textContent);
    }
  }
  subtitleOverlay.textContent = lines.join('\n');
  subtitleOverlay.hidden = !lines.length;
}

const setIcon = (button, name) => {
  if (button.dataset.icon === name) return;
  button.dataset.icon = name;
  button.replaceChildren(icon(name));
};
const setLabel = (button, label) => {
  button.ariaLabel = label;
  button.title = label;
};
const setProgress = (input, fraction) =>
  input.style.setProperty('--progress', String(clamp(fraction || 0, 0, 1)));

let draggingSeekBar = false;

function updateControls() {
  if (!currentFile) return;
  const duration = Number.isFinite(media.duration) ? media.duration : 0;
  const {
    previous: prev,
    play,
    next: nxt,
    subtitles,
    pip,
    fullscreen,
  } = controlButtons;

  setIcon(play, media.paused ? 'play' : 'pause');
  setLabel(play, media.paused ? 'Play (Space)' : 'Pause (Space)');
  prev.hidden = nxt.hidden = playlist.length < 2;
  prev.disabled = index <= 0;
  nxt.disabled = index >= playlist.length - 1;

  seekBar.max = String(duration || 1);
  if (!draggingSeekBar) seekBar.value = String(media.currentTime);
  setProgress(seekBar, duration && seekBar.valueAsNumber / duration);
  elapsedLabel.textContent = formatTime(
    draggingSeekBar ? seekBar.valueAsNumber : media.currentTime,
  );
  durationLabel.textContent = formatTime(duration);

  subtitles.hidden = !video.textTracks.length;
  subtitles.classList.toggle('checked', subtitlesVisible);
  subtitles.ariaPressed = String(subtitlesVisible);
  pip.hidden = !pictureInPictureSupported;
  setIcon(
    fullscreen,
    document.fullscreenElement ? 'leave-fullscreen' : 'fullscreen',
  );
  setLabel(
    fullscreen,
    document.fullscreenElement ? 'Leave fullscreen (F)' : 'Fullscreen (F)',
  );
  controls.classList.toggle('paused', media.paused);
  liftSubtitles();
}

function updateVolumeControls() {
  const level = video.muted ? 0 : video.volume;
  setIcon(
    controlButtons.mute,
    level === 0 ? 'volume-muted' : level < 0.5 ? 'volume-low' : 'volume-high',
  );
  setLabel(controlButtons.mute, video.muted ? 'Unmute' : 'Mute');
  volumeSlider.value = String(level);
  setProgress(volumeSlider, level);
}

// Subtitles move up while the controls are showing.
const liftSubtitles = () =>
  subtitleOverlay.classList.toggle(
    'lifted',
    controls.classList.contains('revealed') || media.paused,
  );

// Controls show while the pointer moves, and hide (with the cursor) after a
// moment of stillness during playback.
let revealTimer = null;
function revealControls() {
  controls.classList.add('revealed');
  document.body.classList.add('pointer-active');
  liftSubtitles();
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => {
    if (controls.contains(controls.ownerDocument.activeElement)) return;
    controls.classList.remove('revealed');
    document.body.classList.remove('pointer-active');
    liftSubtitles();
  }, 2500);
}
window.addEventListener('pointermove', revealControls);

// Icons that don't change with state.
setIcon(controlButtons.previous, 'skip-backward');
setIcon(controlButtons.next, 'skip-forward');
setIcon(controlButtons.subtitles, 'subtitles');
setIcon(controlButtons.pip, 'picture-in-picture');

// Buttons drop focus after a click, so the keyboard shortcuts keep working.
const onClick = (button, handler) =>
  button.addEventListener('click', () => {
    handler();
    button.blur();
  });

onClick(controlButtons.play, () => playerActions[' ']());
onClick(controlButtons.previous, () => previous());
onClick(controlButtons.next, () => next());
onClick(controlButtons.mute, () => {
  if (video.muted || video.volume === 0) {
    video.muted = false;
    if (video.volume === 0) video.volume = 0.5;
  } else {
    video.muted = true;
  }
});
onClick(controlButtons.subtitles, () => playerActions.c());
onClick(controlButtons.pip, () => playerActions.p());
onClick(controlButtons.fullscreen, () => appActions.f());

seekBar.addEventListener('input', () => {
  draggingSeekBar = true;
  updateControls();
});
seekBar.addEventListener('change', () => {
  draggingSeekBar = false;
  media.currentTime = seekBar.valueAsNumber;
  seekBar.blur();
});
volumeSlider.addEventListener('input', () => {
  video.muted = false;
  video.volume = volumeSlider.valueAsNumber;
});
volumeSlider.addEventListener('change', () => volumeSlider.blur());
video.addEventListener('volumechange', updateVolumeControls);
document.addEventListener('fullscreenchange', updateControls);

// Click the video to play or pause; double-click for fullscreen.
video.addEventListener('click', () => {
  if (currentFile) playerActions[' ']();
});
video.addEventListener('dblclick', () => appActions.f());

// --- Debug panel ---------------------------------------------------------------

const statsPanel = $('.stats');
const statsList = statsPanel.querySelector('dl');

const formatBitrate = bps =>
  !bps
    ? '–'
    : bps >= 1e6
      ? `${(bps / 1e6).toFixed(2)} Mbit/s`
      : `${Math.round(bps / 1e3)} kbit/s`;
const formatBytes = bytes =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(2)} GB`
    : `${(bytes / 1e6).toFixed(1)} MB`;

async function loadFileInfo(file) {
  fileInfo = null;
  if (!debug || !webCodecsSupported) return;
  const { describeFile } = await loadWebCodecs();
  const info = await describeFile(file);
  if (file === currentFile) fileInfo = info;
}

function renderStats() {
  const visible =
    debug && currentFile && !document.body.classList.contains('idle');
  statsPanel.hidden = !visible;
  if (!visible) return;

  const rows = [
    ['File', `${currentFile.name} (${formatBytes(currentFile.size)})`],
  ];
  if (fileInfo) rows.push(['Container', fileInfo.container]);
  rows.push(['Engine', player ? 'WebCodecs player' : 'Browser <video>']);
  if (player) {
    rows.push(['Video decoder', player.decoders.video]);
    rows.push(['Audio decoder', player.decoders.audio]);
  }

  const v = fileInfo?.video;
  rows.push([
    'Video',
    v
      ? `${v.codec} · ${v.width}×${v.height} · ${v.frameRate.toFixed(2)} fps · ${formatBitrate(v.bitrate)}${v.hdr ? ' · HDR' : ''}`
      : `${media.videoWidth}×${media.videoHeight}`,
  ]);
  const a = fileInfo?.audio;
  if (a) {
    rows.push([
      'Audio',
      `${a.codec} · ${a.channels} ch · ${(a.sampleRate / 1000).toFixed(1)} kHz · ${formatBitrate(a.bitrate)}`,
    ]);
  }
  if (fileInfo?.trackCount > 2)
    rows.push(['Tracks', String(fileInfo.trackCount)]);

  if (player) {
    const { framesDrawn, framesLate } = player.stats;
    rows.push(['Frames', `${framesDrawn} drawn · ${framesLate} late`]);
  } else if (video.getVideoPlaybackQuality) {
    const q = video.getVideoPlaybackQuality();
    rows.push([
      'Frames',
      `${q.totalVideoFrames} decoded · ${q.droppedVideoFrames} dropped`,
    ]);
  }
  rows.push([
    'Position',
    `${formatTime(media.currentTime)} / ${formatTime(media.duration || 0)}${media.paused ? ' (paused)' : ''}`,
  ]);
  rows.push([
    'Output',
    `${innerWidth}×${innerHeight} @${devicePixelRatio}x · ${video.style.objectFit} · volume ${Math.round(video.volume * 100)}%${video.muted ? ' (muted)' : ''}`,
  ]);

  statsList.replaceChildren(
    ...rows.flatMap(([term, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}
setInterval(renderStats, 500);

function toggleDebug() {
  debug = !debug;
  localStorage.setItem(DEBUG_KEY, debug ? '1' : '0');
  if (debug && currentFile) loadFileInfo(currentFile);
  renderStats();
  showMessage(`Debug info ${debug ? 'on' : 'off'}`, {
    tone: 'info',
    timeout: 2000,
  });
}

// --- Keyboard and media keys ---------------------------------------------------

// Seeks and shows the new position. Also used by the media keys.
const seekBy = seconds => {
  const time = clamp(media.currentTime + seconds, 0, media.duration || 0);
  media.currentTime = time;
  flash(
    seconds < 0 ? 'seek-backward' : 'seek-forward',
    `${formatTime(time)} / ${formatTime(media.duration || 0)}`,
    media.duration ? time / media.duration : null,
  );
};

// Changes the volume and shows the new level. Rounded, so repeated steps
// don't drift (0.1 + 0.05 + ...).
const changeVolume = step => {
  video.muted = false;
  video.volume = clamp(Math.round((video.volume + step) * 100) / 100, 0, 1);
  flash(
    video.volume === 0
      ? 'volume-muted'
      : video.volume < 0.5
        ? 'volume-low'
        : 'volume-high',
    `${Math.round(video.volume * 100)}%`,
    video.volume,
  );
};

// Volume is remembered between videos and visits. The element keeps it
// across files; storage keeps it across visits.
const VOLUME_KEY = 'volume';
const MUTED_KEY = 'muted';
{
  const volume = Number.parseFloat(localStorage.getItem(VOLUME_KEY));
  if (Number.isFinite(volume)) video.volume = clamp(volume, 0, 1);
  video.muted = localStorage.getItem(MUTED_KEY) === 'true';
}
// How the video fills the window: Z cycles through these, and the choice is
// remembered. Applies to the WebCodecs stream and picture-in-picture too,
// since they show in the same element.
const FIT_KEY = 'object-fit';
const FIT_MODES = [
  { fit: 'cover', icon: 'fit-cover', label: 'Fill window (crop)' },
  { fit: 'contain', icon: 'fit-contain', label: 'Fit (black bars)' },
  { fit: 'fill', icon: 'fit-fill', label: 'Stretch' },
];
const setFit = mode => {
  video.style.objectFit = mode.fit;
  localStorage.setItem(FIT_KEY, mode.fit);
};
const cycleFit = () => {
  const current = FIT_MODES.findIndex(m => m.fit === video.style.objectFit);
  const mode = FIT_MODES[(current + 1) % FIT_MODES.length];
  setFit(mode);
  flash(mode.icon, mode.label);
};
setFit(
  FIT_MODES.find(m => m.fit === localStorage.getItem(FIT_KEY)) ?? FIT_MODES[0],
);

video.addEventListener('volumechange', () => {
  localStorage.setItem(VOLUME_KEY, String(video.volume));
  localStorage.setItem(MUTED_KEY, String(video.muted));
});

const pipOptions = {
  video,
  extras: [subtitleOverlay, controls, feedback],
  onKeydown,
  onPointerMove: revealControls,
};

const mediaSession = setupMediaSession(() => media, {
  seekBy,
  previous,
  next,
  enterPictureInPicture: () => report(enterPictureInPicture(pipOptions)),
});

// Each action returns the icon to flash, if any (or flashes itself).
const playerActions = {
  ArrowLeft() {
    seekBy(-SEEK_STEP);
  },
  ArrowRight() {
    seekBy(SEEK_STEP);
  },
  ArrowUp() {
    changeVolume(VOLUME_STEP);
  },
  ArrowDown() {
    changeVolume(-VOLUME_STEP);
  },
  ' '() {
    if (media.paused) {
      media.play().catch(() => {});
      return 'play';
    }
    media.pause();
    return 'pause';
  },
  N() {
    if (next() !== false) return 'skip-forward';
  },
  P() {
    if (previous() !== false) return 'skip-backward';
  },
  p() {
    if (!pictureInPictureSupported)
      showWarning("This browser doesn't support picture-in-picture");
    else report(togglePictureInPicture(pipOptions));
  },
  z() {
    cycleFit();
  },
  c() {
    if (!video.textTracks.length) {
      showWarning('No subtitles: drop a .srt or .vtt file on the video');
      return;
    }
    subtitlesVisible = !subtitlesVisible;
    renderSubtitles();
    updateControls();
    return subtitlesVisible ? 'subtitles' : 'subtitles-off';
  },
};

// Shortcut overlay (?), a copy of the start screen's list.
const shortcutsOverlay = $('.shortcuts-overlay');
shortcutsOverlay.append($('.shortcuts dl').cloneNode(true));
const toggleShortcuts = (show = shortcutsOverlay.hidden) => {
  shortcutsOverlay.hidden = !show;
};

const appActions = {
  // Hidden: not in the shortcut list, it's for debugging.
  D() {
    toggleDebug();
  },
  '?'() {
    toggleShortcuts();
  },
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
  if (event.key === 'Escape' && !shortcutsOverlay.hidden) {
    toggleShortcuts(false);
    return;
  }
  if (event.target.closest?.('button, input, select, textarea')) return;
  const action =
    appActions[event.key] ?? (currentFile && playerActions[event.key]);
  if (!action) return;
  event.preventDefault();
  const iconName = action();
  if (iconName) flash(iconName);
}
window.addEventListener('keydown', onKeydown);

restoreAudioOutput(video);
updateVolumeControls();
renderRecent();
