// Playing files: the playlist, loading a file with the <video> element or
// the WebCodecs player, subtitle files and resume positions.
import { video } from './dom.js';
import { session } from './session.js';
import { flash, hideMessage, showMessage, showWarning } from './messages.js';
import { isSubtitle, isVideo } from '../shared/video-types.js';
import { getPosition, rememberFile, savePosition } from '../lib/storage.js';
import { addSubtitles, clearSubtitles } from '../lib/subtitles.js';
import { checkDecoding, describePlaybackError } from '../lib/capabilities.js';
import { formatTime } from '../lib/format.js';
import { loadWebCodecs, webCodecsSupported } from '../webcodecs/index.js';

const MEDIA_EVENTS = [
  'loadedmetadata',
  'durationchange',
  'play',
  'pause',
  'timeupdate',
  'seeked',
  'ended',
  'error',
];
const SAVE_INTERVAL = 5000;
// Resume where the video was left, unless that was near its start or end.
const RESUME_AFTER = 5;
const RESUME_BEFORE_END = 10;
const collator = new Intl.Collator(undefined, { numeric: true });

let objectUrl = null;
let lastSaved = 0;
// Whether the current file was retried with software decoding: tried once.
let retriedInSoftware = false;

const toFile = source => (source instanceof File ? source : source.getFile());
const handleOf = source => (source instanceof File ? null : source);

// --- Playlist ------------------------------------------------------------

// Plays a list of handles or Files: videos become the playlist, subtitle
// files are paired with the video of the same name. Subtitles on their own
// are added to the video that is playing.
export function playSources(sources) {
  const subtitles = sources.filter(source => isSubtitle(source.name));
  const videos = sources.filter(source => !isSubtitle(source.name));
  if (!videos.length) {
    if (subtitles.length && session.file) {
      loadSubtitles(subtitles[0]).then(ok => ok && flash('subtitles'));
    }
    return;
  }
  session.playlist = videos.map(source => ({
    source,
    subtitle: matchSubtitle(source, subtitles),
  }));
  playIndex(0);
}

// Plays the videos in a folder, in name order, with their subtitles.
export async function playDirectory(directory) {
  const entries = [];
  for await (const entry of directory.values()) {
    if (entry.kind !== 'file') continue;
    if (isVideo(entry.name) || isSubtitle(entry.name)) entries.push(entry);
  }
  if (!entries.some(entry => isVideo(entry.name))) {
    showMessage(`No videos found in ${directory.name}`);
    return;
  }
  playSources(entries.sort((a, b) => collator.compare(a.name, b.name)));
}

// Both return whether there was a video to go to.
export function previous() {
  if (!session.hasPrevious) return false;
  playIndex(session.index - 1);
  return true;
}

export function next() {
  if (!session.hasNext) return false;
  playIndex(session.index + 1);
  return true;
}

function matchSubtitle(videoSource, subtitles) {
  const base = videoSource.name.replace(/\.[^.]+$/, '');
  return subtitles.find(sub => sub.name.startsWith(`${base}.`));
}

async function playIndex(index) {
  const entry = session.playlist[index];
  if (!entry) return;
  session.index = index;
  try {
    await load(await toFile(entry.source), handleOf(entry.source));
  } catch (error) {
    showMessage(`Couldn't open ${entry.source.name}: ${error.message}`);
    session.emit('stop');
    return;
  }
  if (entry.subtitle) loadSubtitles(entry.subtitle);
}

// --- Subtitles -----------------------------------------------------------

async function loadSubtitles(source) {
  try {
    await addSubtitles(video, await toFile(source));
  } catch {
    showWarning(`Couldn't load subtitles from ${source.name}`);
    return false;
  }
  session.subtitlesVisible = true;
  session.emit('subtitleschange');
  return true;
}

// Returns whether subtitles show now, or null if the video has none.
export function toggleSubtitles() {
  if (!video.textTracks.length) return null;
  session.subtitlesVisible = !session.subtitlesVisible;
  session.emit('subtitleschange');
  return session.subtitlesVisible;
}

// --- Loading -------------------------------------------------------------

async function load(file, handle) {
  saveCurrentPosition();
  stopWebCodecs();
  session.file = file;
  retriedInSoftware = false;
  clearSubtitles(video);
  hideMessage();
  rememberFile(file, handle).catch(() => {});
  session.emit('load');

  if (webCodecsSupported) {
    const { needsWebCodecs } = await loadWebCodecs();
    if ((await needsWebCodecs(file)) && (await startWebCodecs(file))) return;
  }
  if (!session.isCurrent(file)) return;
  setObjectUrl(file);
  video.src = objectUrl; // the `autoplay` attribute starts playback
}

function setObjectUrl(file) {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = file && URL.createObjectURL(file);
}

// Plays `file` with WebCodecs, from `position` if given. Resolves false if
// it can't be played that way.
async function startWebCodecs(file, { preferSoftware = false, position } = {}) {
  const { WebCodecsPlayer } = await loadWebCodecs();
  const player = await WebCodecsPlayer.open(file, { preferSoftware });
  if (!player) return false;
  if (!session.isCurrent(file)) {
    player.destroy();
    return true;
  }
  session.media = player;
  forwardMediaEvents(player);
  setObjectUrl(null);
  video.removeAttribute('src');
  // The player draws into a stream the element shows, so fullscreen,
  // picture-in-picture, volume and audio output work as usual.
  video.srcObject = player.stream;
  session.emit('enginechange');
  video.play().catch(() => {});
  await player.load();
  if (position) player.currentTime = position;
  await player.play();
  return true;
}

function stopWebCodecs() {
  if (!session.usesWebCodecs) return;
  session.media.destroy();
  session.media = video;
  video.srcObject = null;
  session.emit('enginechange');
}

// --- Media events --------------------------------------------------------

// Passes on the events of what is playing. With WebCodecs, the element's own
// events are about its stream and are ignored.
function forwardMediaEvents(target) {
  for (const type of MEDIA_EVENTS) {
    target.addEventListener(type, event => {
      if (event.target === session.media) session.emit(type);
    });
  }
}

async function onLoadedMetadata() {
  const file = session.file;
  await resumePosition(file);
  if (session.isCurrent(file)) await warnIfNotSmooth(file);
}

async function resumePosition(file) {
  const position = await getPosition(file).catch(() => 0);
  const { media } = session;
  if (!session.isCurrent(file)) return;
  if (
    position > RESUME_AFTER &&
    position < media.duration - RESUME_BEFORE_END
  ) {
    media.currentTime = position;
    flash('resume', `Resumed at ${formatTime(position)}`);
  }
}

async function warnIfNotSmooth(file) {
  const { videoWidth: width, videoHeight: height, duration } = session.media;
  const result = await checkDecoding(file, { width, height, duration });
  if (session.isCurrent(file) && result?.supported && !result.smooth) {
    showWarning(
      `${result.codec} at ${width}×${height} may not play smoothly on this device`,
    );
  }
}

async function onError() {
  const file = session.file;
  if (!file) return;
  if (webCodecsSupported && (await retryWithWebCodecs(file))) return;
  const message = await describePlaybackError(file, video);
  if (!session.isCurrent(file)) return;
  showMessage(message);
  session.emit('stop');
}

// When the element can't play a file, WebCodecs may. When the browser's own
// decoder fails (Chromium can claim HEVC support it lacks), HEVC is decoded
// in software, once, from where it failed. Resolves whether it plays again.
async function retryWithWebCodecs(file) {
  if (retriedInSoftware) return false;
  retriedInSoftware = true;
  const position = session.media.currentTime;
  stopWebCodecs();
  return startWebCodecs(file, { preferSoftware: true, position });
}

function onEnded() {
  saveCurrentPosition();
  next();
}

// --- Resume positions ----------------------------------------------------

function saveCurrentPosition() {
  const { file, media } = session;
  if (!file || !Number.isFinite(media.duration)) return;
  const position = media.ended ? 0 : media.currentTime;
  savePosition(file, position, media.duration).catch(() => {});
}

function savePeriodically() {
  if (Date.now() - lastSaved < SAVE_INTERVAL) return;
  lastSaved = Date.now();
  saveCurrentPosition();
}

export function setupPlayback() {
  forwardMediaEvents(video);
  session.on('loadedmetadata', onLoadedMetadata);
  session.on('timeupdate', savePeriodically);
  session.on('pause', saveCurrentPosition);
  session.on('ended', onEnded);
  session.on('error', onError);
  window.addEventListener('pagehide', saveCurrentPosition);
}
