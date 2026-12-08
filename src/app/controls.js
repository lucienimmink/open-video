// The control bar, the same for the <video> element and WebCodecs.
import { controls, video } from './dom.js';
import { session } from './session.js';
import * as commands from './commands.js';
import { next, previous } from './playback.js';
import { liftSubtitles } from './subtitle-overlay.js';
import { icon, volumeIcon } from '../lib/icons.js';
import { clamp, formatTime } from '../lib/format.js';
import { pictureInPictureSupported } from '../lib/pip.js';

const HIDE_DELAY = 2500;

let draggingSeekBar = false;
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
  const duration = Number.isFinite(media.duration) ? media.duration : 0;
  seek.max = String(duration || 1);
  if (!draggingSeekBar) seek.value = String(media.currentTime);
  setProgress(seek, duration && seek.valueAsNumber / duration);
  controls.elapsed.textContent = formatTime(
    draggingSeekBar ? seek.valueAsNumber : media.currentTime,
  );
  controls.duration.textContent = formatTime(duration);
}

function updateToggles() {
  const { subtitles, pip, fullscreen } = controls;
  subtitles.hidden = !video.textTracks.length;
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
// moment of stillness, unless they have focus.
export function revealControls() {
  setRevealed(true);
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    const { activeElement } = controls.root.ownerDocument;
    if (!controls.root.contains(activeElement)) setRevealed(false);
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

  onClick(controls.play, commands.togglePlay);
  onClick(controls.previous, previous);
  onClick(controls.next, next);
  onClick(controls.mute, commands.toggleMute);
  onClick(controls.subtitles, commands.toggleSubtitles);
  onClick(controls.pip, commands.togglePictureInPicture);
  onClick(controls.fullscreen, commands.toggleFullscreen);
}

function setupSliders() {
  const { seek, volume } = controls;
  seek.addEventListener('input', () => {
    draggingSeekBar = true;
    updateControls();
  });
  seek.addEventListener('change', () => {
    draggingSeekBar = false;
    session.media.currentTime = seek.valueAsNumber;
    seek.blur();
  });
  volume.addEventListener('input', () => {
    video.muted = false;
    video.volume = volume.valueAsNumber;
  });
  volume.addEventListener('change', () => volume.blur());
}

// Click the video to play or pause; double-click for fullscreen.
function setupVideoClicks() {
  video.addEventListener('click', () => {
    if (session.file) commands.togglePlay();
  });
  video.addEventListener('dblclick', commands.toggleFullscreen);
}

export function setupControls() {
  setupButtons();
  setupSliders();
  setupVideoClicks();
  session.on(
    'loadedmetadata durationchange play pause timeupdate seeked subtitleschange',
    updateControls,
  );
  document.addEventListener('fullscreenchange', updateControls);
  video.addEventListener('volumechange', updateVolumeControls);
  window.addEventListener('pointermove', revealControls);
  updateVolumeControls();
}
