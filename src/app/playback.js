// Playing files: the playlist, loading a file with the <video> element or
// the WebCodecs player, subtitle files and resume positions.
import { video } from './dom.js';
import { session } from './session.js';
import {
  flash,
  hideMessage,
  isShowing,
  showInfo,
  showMessage,
  showWarning,
} from './messages.js';
import { applySpeed } from './commands.js';
import { findSubtitle } from './video-folders.js';
import { isSubtitle, isVideo } from '../shared/video-types.js';
import { getPosition, rememberFile, savePosition } from '../lib/storage.js';
import { addSubtitles, clearSubtitles } from '../lib/subtitles.js';
import { matchSubtitle } from '../lib/subtitle-match.js';
import {
  checkDecoding,
  describePlaybackError,
  describeStreamError,
} from '../lib/capabilities.js';
import { formatTime } from '../lib/format.js';
import {
  isHls,
  isStream,
  releaseStream,
  resolveStream,
  streamProgress,
} from '../lib/streams.js';
import { moved, shuffled } from '../lib/playlist-order.js';
import { loadWebCodecs, webCodecsSupported } from '../webcodecs/index.js';

const MEDIA_EVENTS = [
  'loadedmetadata',
  'durationchange',
  'play',
  'pause',
  'timeupdate',
  'seeked',
  'ratechange',
  'ended',
  'error',
  'waiting',
  'playing',
];
const SAVE_INTERVAL = 5000;
// Resume where the video was left, unless that was near its start or end.
const RESUME_AFTER = 5;
const RESUME_BEFORE_END = 10;
// A stream that breaks is opened again, unless that was tried this recently.
const RECONNECT_INTERVAL = 60_000;
// Buffering shorter than this isn't worth a message.
const BUFFERING_DELAY = 500;
const PROGRESS_INTERVAL = 1000;
const collator = new Intl.Collator(undefined, { numeric: true });

let objectUrl = null;
let lastSaved = 0;
// Whether the current file was retried with software decoding: tried once.
let retriedInSoftware = false;
let lastRetry = 0;
// Whether the user was told that a video folder needs access again.
let toldAboutAccess = false;
// Aborts opening the current video, when another one is opened.
let opening = new AbortController();
let bufferingTimer = null;
// What the banner says while a stream is opening or buffering.
let statusText = null;
let progressTimer = null;

function toFile(source, signal) {
  if (isStream(source)) return resolveStream(source, signal);
  return source instanceof File ? source : source.getFile();
}
const handleOf = source => (source instanceof File ? null : source);

// --- Playlist ------------------------------------------------------------

// Turns handles or Files into playlist entries: videos, each with the
// subtitle file that goes with it, if any. `folder` is the directory handle
// that was opened to get them, kept so access to them can be asked for in one go after a
// restart.
function toEntries(sources, folder) {
  const subtitles = sources.filter(source => isSubtitle(source.name));
  return sources
    .filter(source => !isSubtitle(source.name))
    .map(source => ({
      source,
      subtitle: matchSubtitle(source.name, subtitles, navigator.languages),
      folder,
    }));
}

// Subtitles on their own are added to the video that is playing. Returns
// whether the sources were only subtitles.
function onlySubtitles(sources) {
  if (sources.some(source => !isSubtitle(source.name))) return false;
  if (sources.length && session.file) {
    loadSubtitles(sources[0]).then(ok => ok && flash('subtitles'));
  }
  return true;
}

// Plays a list of handles or Files: the videos become the playlist.
export function playSources(sources) {
  if (onlySubtitles(sources)) return;
  playEntries(toEntries(sources), 0);
}

// Adds videos to the end of the playlist; plays them if nothing is playing.
// Returns how many videos were added.
export function appendSources(sources) {
  if (onlySubtitles(sources)) return 0;
  return appendEntries(toEntries(sources));
}

function appendEntries(entries) {
  if (!session.file) {
    playEntries(entries, 0);
  } else {
    setPlaylist([...session.playlist, ...entries]);
  }
  return entries.length;
}

// Makes the entries the playlist and plays the one at `index`.
export function playEntries(entries, index) {
  setPlaylist(entries);
  playIndex(index);
}

// Changes the playlist, keeping the entry that plays (if it is still there).
function setPlaylist(entries) {
  const current = session.playlist[session.index];
  session.playlist = entries;
  session.index = entries.indexOf(current);
  session.emit('playlistchange');
}

export function moveEntry(from, to) {
  setPlaylist(moved(session.playlist, from, to));
}

// Shuffles the playlist, with the video that plays first.
export function shufflePlaylist() {
  setPlaylist(shuffled(session.playlist, session.playlist[session.index]));
}

// Removes an entry. Removing the one that plays goes on with the next one,
// or the previous one at the end of the list; removing the last one stops.
export function removeEntry(index) {
  const removingCurrent = index === session.index;
  setPlaylist(session.playlist.filter((_, i) => i !== index));
  if (!removingCurrent) return;
  if (!session.playlist.length) stopPlayback();
  else playIndex(Math.min(index, session.playlist.length - 1));
}

export const playEntry = index => playIndex(index);

// The videos in a folder and its subfolders, as playlist entries: first its
// own in name order, then those of each subfolder. Subtitles are matched
// within a folder, as names like "Episode 1" can repeat across folders.
// `root` is the folder that was opened; access to it covers its subfolders.
async function directoryEntries(directory, root = directory) {
  const files = [];
  const subfolders = [];
  for await (const entry of directory.values()) {
    if (entry.kind === 'directory') subfolders.push(entry);
    else if (isVideo(entry.name) || isSubtitle(entry.name)) files.push(entry);
  }
  const byName = (a, b) => collator.compare(a.name, b.name);
  const entries = toEntries(files.sort(byName), root);
  for (const subfolder of subfolders.sort(byName)) {
    try {
      entries.push(...(await directoryEntries(subfolder, root)));
    } catch {
      // A subfolder that can't be read doesn't keep the others from playing.
      showWarning(`Couldn't open the folder ${subfolder.name}`);
    }
  }
  return entries;
}

// Plays the videos in a folder and its subfolders, with their subtitles.
export async function playDirectory(directory, { append = false } = {}) {
  const entries = await directoryEntries(directory);
  if (!entries.length) {
    showMessage(`No videos found in ${directory.name}`);
    return;
  }
  if (append) return appendEntries(entries);
  playEntries(entries, 0);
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

async function playIndex(index) {
  const entry = session.playlist[index];
  if (!entry) return;
  session.index = index;
  session.emit('playlistchange');
  opening.abort();
  opening = new AbortController();
  const { signal } = opening;
  // Before loading, as the browser may only ask for access to the folder
  // shortly after a click.
  const nearby = entry.subtitle ? null : findNearby(entry);
  try {
    if (isStream(entry.source)) showStatus(`Opening ${entry.source.name}…`);
    const file = await toFile(entry.source, signal);
    if (signal.aborted) {
      releaseStream(file);
      return;
    }
    await load(file, handleOf(entry.source), signal);
  } catch (error) {
    if (signal.aborted) return;
    showMessage(`Couldn't open ${entry.source.name}: ${error.message}`);
    session.emit('stop');
    return;
  }
  if (entry.subtitle) loadSubtitles(entry.subtitle);
  else await loadNearby(nearby, signal);
}

// --- Subtitles -----------------------------------------------------------

// The subtitle file next to a video, if the app can look there: in the folder
// it was opened with, as subtitles can be saved after that, or in one of the
// video folders. Not being able to look there is no reason to complain.
async function findNearby({ source, folder }) {
  if (isStream(source) || source instanceof File) return undefined;
  return findSubtitle(source, folder).catch(() => undefined);
}

async function loadNearby(nearby, signal) {
  const { subtitle, blocked } = (await nearby) ?? {};
  // Subtitles that were added in the meantime stay.
  if (signal.aborted || !session.file || session.hasSubtitles) return;
  if (subtitle) await loadSubtitles(subtitle);
  if (blocked && !toldAboutAccess) {
    toldAboutAccess = true;
    showWarning(
      `To find subtitles, allow access to ${blocked} in the settings`,
    );
  }
}

// Looks again for the subtitles of the video that plays, after the user chose
// a video folder or allowed access to it.
export async function findSubtitlesNow() {
  const entry = session.playlist[session.index];
  if (entry && !session.hasSubtitles)
    await loadNearby(findNearby(entry), opening.signal);
}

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
  if (!session.hasSubtitles) return null;
  session.subtitlesVisible = !session.subtitlesVisible;
  session.emit('subtitleschange');
  return session.subtitlesVisible;
}

// --- Loading -------------------------------------------------------------

async function load(file, handle, signal) {
  saveCurrentPosition();
  stopWebCodecs();
  releaseStream(session.file);
  session.file = file;
  retriedInSoftware = false;
  clearSubtitles(video);
  hideMessage();
  clearStatus();
  if (isStream(file)) showStatus(`Opening ${file.name}…`);
  rememberFile(file, handle).catch(() => {});
  session.emit('load');

  let readable = false;
  if (webCodecsSupported) {
    const { needsWebCodecs } = await loadWebCodecs();
    const needed =
      (isStream(file) && isHls(file)) || (await needsWebCodecs(file, signal));
    if (needed && (await startWebCodecs(file, { signal }))) return;
    if (!session.isCurrent(file)) return;
    if (isStream(file)) {
      // It was tried already, no need to do so again if the element fails.
      retriedInSoftware = needed !== false;
      lastRetry = Date.now();
      readable = needed === false;
    }
  }
  if (!session.isCurrent(file)) return;
  // The upscaler can only read video from another site if it's requested
  // this way, and that only works for sites that allow it.
  if (readable) video.crossOrigin = 'anonymous';
  else video.removeAttribute('crossorigin');
  setObjectUrl(isStream(file) ? null : file);
  // The `autoplay` attribute starts playback.
  video.src = objectUrl ?? file.playUrl;
}

function setObjectUrl(file) {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = file && URL.createObjectURL(file);
}

// Plays `file` with WebCodecs, from `position` if given. Resolves false if
// it can't be played that way.
async function startWebCodecs(
  file,
  { preferSoftware = false, position, signal = opening.signal } = {},
) {
  const { WebCodecsPlayer } = await loadWebCodecs();
  const player = await WebCodecsPlayer.open(file, {
    preferSoftware,
    signal,
  });
  if (!player) return false;
  if (!session.isCurrent(file)) {
    player.destroy();
    return true;
  }
  session.media = player;
  applySpeed();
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

// Stops playing and goes back to the start screen.
function stopPlayback() {
  opening.abort();
  saveCurrentPosition();
  stopWebCodecs();
  releaseStream(session.file);
  clearStatus();
  session.file = null;
  session.index = -1;
  setObjectUrl(null);
  video.removeAttribute('src');
  video.load();
  clearSubtitles(video);
  session.emit('playlistchange');
  session.emit('stop');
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
      // Someone else's video, when watching along, isn't in the session.
      if (session.file && event.target === session.media) session.emit(type);
    });
  }
}

async function onLoadedMetadata() {
  const file = session.file;
  clearStatus();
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
  const message = isStream(file)
    ? await describeStreamError(file)
    : await describePlaybackError(file, video);
  if (!session.isCurrent(file)) return;
  if (isStream(file)) {
    stopWebCodecs();
    releaseStream(file);
  }
  clearStatus();
  showMessage(message);
  session.emit('stop');
}

// When the element can't play a file, WebCodecs may. When the browser's own
// decoder fails (Chromium can claim HEVC support it lacks), HEVC is decoded
// in software, once, from where it failed. Resolves whether it plays again.
async function retryWithWebCodecs(file) {
  // Unlike a file, a stream can break again much later.
  const again = isStream(file) && Date.now() - lastRetry > RECONNECT_INTERVAL;
  if (retriedInSoftware && !again) return false;
  retriedInSoftware = true;
  lastRetry = Date.now();
  const position = session.media.currentTime;
  stopWebCodecs();
  if (isStream(file)) {
    showStatus(`Opening ${file.name}…`);
    try {
      // An AceStream session may be gone: this starts another one.
      Object.assign(file, await resolveStream(file, opening.signal));
    } catch {
      return false;
    }
    if (!session.isCurrent(file)) {
      releaseStream(file);
      return true;
    }
  }
  return startWebCodecs(file, { preferSoftware: true, position });
}

function onEnded() {
  saveCurrentPosition();
  next();
}

// --- Stream status -------------------------------------------------------

// Shows `text`, followed by how the download goes if that is known.
function showStatus(text) {
  clearTimeout(progressTimer);
  statusText = text;
  showInfo(text);
  if (session.file?.statUrl) updateProgress(text, session.file);
}

async function updateProgress(text, file) {
  const shown = statusText;
  const progress = await streamProgress(file);
  // Not over another message, or after this one was closed.
  if (statusText !== shown || !isShowing(shown) || !session.isCurrent(file))
    return;
  statusText = progress ? `${text} ${progress}` : text;
  if (statusText !== shown) showInfo(statusText);
  progressTimer = setTimeout(updateProgress, PROGRESS_INTERVAL, text, file);
}

function clearStatus() {
  clearTimeout(bufferingTimer);
  clearTimeout(progressTimer);
  if (statusText !== null && isShowing(statusText)) hideMessage();
  statusText = null;
}

function onWaiting() {
  if (!isStream(session.file)) return;
  clearTimeout(bufferingTimer);
  bufferingTimer = setTimeout(() => showStatus('Buffering…'), BUFFERING_DELAY);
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
  session.on('stopplayback', () => session.file && stopPlayback());
  session.on('waiting', onWaiting);
  session.on('playing pause ended', clearStatus);
  window.addEventListener('pagehide', event => {
    saveCurrentPosition();
    if (!event.persisted) releaseStream(session.file);
  });
}
