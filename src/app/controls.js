// The control bar, the same for the <video> element and WebCodecs.
import { controls, video } from './dom.js';
import { session } from './session.js';
import * as commands from './commands.js';
import { inviteViewer, leave } from './invitations.js';
import { next, previous } from './playback.js';
import { liftSubtitles } from './subtitle-overlay.js';
import { icon, volumeIcon } from '../lib/icons.js';
import { clamp, formatTime } from '../lib/format.js';
import { pictureInPictureSupported } from '../lib/pip.js';

const HIDE_DELAY = 2500;
// A live stream with fewer seconds than this ready may stop soon.
const LOW_BUFFER = 2;
// The width of a slider's thumb, as in index.css.
const THUMB_SIZE = 20;

let draggingSeekBar = false;
// Where the mouse is over the seek bar, or null.
let hoverX = null;
let hideTimer = null;

function setIcon(button, name) {
  if (button.dataset.icon === name) return;
  button.dataset.icon = name;
  button.replaceChildren(icon(name));
}

function setLabel(button, label) {
  button.ariaLabel = label;
  button.title = label;
}

const setProgress = (input, fraction) =>
  input.style.setProperty('--progress', String(clamp(fraction || 0, 0, 1)));

// --- Rendering -------------------------------------------------------------

function updateControls() {
  if (!session.file) return;
  updatePlayButton();
  updatePlaylistButtons();
  updateTimeline();
  updateToggles();
  controls.root.classList.toggle('paused', session.media.paused);
  updateSubtitlePosition();
}

// What someone else plays: its name and how far it is.
function updateRemote() {
  const { remote } = session;
  controls.watching.textContent = remote?.title ?? '';
  controls.watchingTime.textContent = remote ? remoteTime(remote) : '';
  updateToggles();
}

function remoteTime({ title, paused, time, duration }) {
  if (!title) return 'Waiting for the next video';
  const position =
    duration === null
      ? 'Live'
      : `${formatTime(time)} / ${formatTime(duration)}`;
  return paused ? `Paused · ${position}` : position;
}

function updatePlayButton() {
  const { paused } = session.media;
  setIcon(controls.play, paused ? 'play' : 'pause');
  setLabel(controls.play, paused ? 'Play (Space)' : 'Pause (Space)');
}

function updatePlaylistButtons() {
  controls.previous.hidden = controls.next.hidden = session.playlist.length < 2;
  controls.previous.disabled = !session.hasPrevious;
  controls.next.disabled = !session.hasNext;
}

function updateTimeline() {
  const { media } = session;
  const { seek } = controls;
  const live = session.isLive;
  controls.root.classList.toggle('live', live);
  seek.disabled = live;
  const duration = Number.isFinite(media.duration) ? media.duration : 0;
  seek.max = String(duration || 1);
  if (!draggingSeekBar) seek.value = String(live ? 0 : media.currentTime);
  setProgress(seek, duration && seek.valueAsNumber / duration);
  controls.elapsed.textContent = formatTime(
    draggingSeekBar ? seek.valueAsNumber : media.currentTime,
  );
  controls.duration.textContent = live ? 'Live' : formatTime(duration);
  updateSeekTime();
  updateBuffer();
}

// The time shows above the thumb while dragging, or above the pointer.
function updateSeekTime() {
  const { seek, seekTime } = controls;
  const known = Number.isFinite(session.media.duration) && !session.isLive;
  seekTime.hidden = !known || (!draggingSeekBar && hoverX === null);
  if (seekTime.hidden) return;
  // The thumb stays within the bar, so its centre travels less than the width.
  const travel = seek.offsetWidth - THUMB_SIZE;
  const max = Number(seek.max);
  const fraction = draggingSeekBar
    ? seek.valueAsNumber / max
    : clamp(
        (hoverX - seek.getBoundingClientRect().left - THUMB_SIZE / 2) / travel,
        0,
        1,
      );
  seekTime.textContent = formatTime(
    draggingSeekBar ? seek.valueAsNumber : fraction * max,
  );
  seekTime.style.left = `${seek.offsetLeft + THUMB_SIZE / 2 + fraction * travel}px`;
}

// Live streams show how much is ready to play in place of the position.
function updateBuffer() {
  const { buffer } = session;
  controls.buffer.hidden = !buffer;
  if (!buffer) return;
  const seconds = Math.floor(buffer.ahead);
  setProgress(controls.buffer, buffer.ahead / buffer.full);
  controls.buffer.classList.toggle('low', buffer.ahead < LOW_BUFFER);
  controls.bufferLabel.textContent = `${seconds} s buffered`;
}

function updateToggles() {
  const { subtitles, pip, fullscreen } = controls;
  subtitles.hidden = !session.hasSubtitles;
  subtitles.classList.toggle('checked', session.subtitlesVisible);
  subtitles.ariaPressed = String(session.subtitlesVisible);
  pip.hidden = !pictureInPictureSupported;
  const isFullscreen = Boolean(document.fullscreenElement);
  setIcon(fullscreen, isFullscreen ? 'leave-fullscreen' : 'fullscreen');
  setLabel(
    fullscreen,
    isFullscreen ? 'Leave fullscreen (F)' : 'Fullscreen (F)',
  );
}

function updateVolumeControls() {
  const level = video.muted ? 0 : video.volume;
  setIcon(controls.mute, volumeIcon(level));
  setLabel(controls.mute, video.muted ? 'Unmute' : 'Mute');
  controls.volume.value = String(level);
  setProgress(controls.volume, level);
}

const updateSubtitlePosition = () =>
  liftSubtitles(
    controls.root.classList.contains('revealed') || session.media.paused,
  );

// Controls show while the pointer moves, and hide (with the cursor) after a
// moment of stillness, unless they have focus or the settings are open.
export function revealControls() {
  setRevealed(true);
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    const { activeElement } = controls.root.ownerDocument;
    if (controls.root.contains(activeElement)) return;
    // Closing the settings panel starts the wait again.
    if (controls.settings.ariaExpanded === 'true') return;
    setRevealed(false);
  }, HIDE_DELAY);
}

function setRevealed(revealed) {
  controls.root.classList.toggle('revealed', revealed);
  document.body.classList.toggle('pointer-active', revealed);
  updateSubtitlePosition();
}

// --- Input -------------------------------------------------------------------

// Buttons drop focus after a click, so the keyboard shortcuts keep working.
function onClick(button, handler) {
  button.addEventListener('click', () => {
    handler();
    button.blur();
  });
}

function setupButtons() {
  // Icons that don't change with state.
  setIcon(controls.previous, 'skip-backward');
  setIcon(controls.next, 'skip-forward');
  setIcon(controls.subtitles, 'subtitles');
  setIcon(controls.pip, 'picture-in-picture');
  setIcon(controls.together, 'together');
  setIcon(controls.leave, 'close');

  onClick(controls.play, commands.togglePlay);
  onClick(controls.previous, previous);
  onClick(controls.next, next);
  onClick(controls.mute, commands.toggleMute);
  onClick(controls.subtitles, commands.toggleSubtitles);
  onClick(controls.pip, commands.togglePictureInPicture);
  onClick(controls.together, inviteViewer);
  onClick(controls.leave, leave);
  onClick(controls.fullscreen, commands.toggleFullscreen);
}

function setupSliders() {
  const { seek, volume } = controls;
  seek.addEventListener('input', () => {
    draggingSeekBar = true;
    updateControls();
  });
  const endDrag = () => {
    draggingSeekBar = false;
    session.media.currentTime = seek.valueAsNumber;
    updateSeekTime();
    seek.blur();
  };
  seek.addEventListener('change', endDrag);
  // There is no change event when the thumb is let go where it was. The
  // pointer may be anywhere by then; change, if any, comes right after.
  seek.addEventListener('pointerdown', () => {
    const released = () =>
      setTimeout(() => {
        if (draggingSeekBar) endDrag();
      });
    seek.ownerDocument.addEventListener('pointerup', released, { once: true });
  });
  seek.addEventListener('pointermove', event => {
    // A finger only drags.
    if (event.pointerType === 'touch') return;
    hoverX = event.clientX;
    updateSeekTime();
  });
  seek.addEventListener('pointerleave', () => {
    hoverX = null;
    updateSeekTime();
  });
  volume.addEventListener('input', () => {
    video.muted = false;
    video.volume = volume.valueAsNumber;
  });
  volume.addEventListener('change', () => volume.blur());
}

export function setupControls() {
  setupButtons();
  setupSliders();
  session.on(
    'loadedmetadata durationchange play pause timeupdate seeked subtitleschange playlistchange',
    updateControls,
  );
  session.on('remotechange', updateRemote);
  // Also used without a file, when watching along.
  session.on('subtitleschange', updateToggles);
  document.addEventListener('fullscreenchange', updateToggles);
  updateToggles();
  video.addEventListener('volumechange', updateVolumeControls);
  window.addEventListener('pointermove', revealControls);
  updateVolumeControls();
}
