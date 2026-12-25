// Mouse input on the video: click to play or pause, double-click for
// fullscreen, scroll to change the volume.
import { video } from './dom.js';
import { session } from './session.js';
import {
  VOLUME_STEP,
  changeVolume,
  toggleFullscreen,
  togglePlay,
} from './commands.js';

// Scroll distance for one volume step: one notch of a mouse wheel. Touchpads
// scroll in small amounts, which add up to steps.
const WHEEL_NOTCH = 100;

let scrolled = 0;

// Scrolling where it scrolls something else (the start screen, the shortcut
// overlay, the playlist, the settings, a dialog) or over the context menu is left alone; so
// is Ctrl+wheel, which zooms.
const isOverPlayer = event =>
  (session.file || session.watching) &&
  !event.ctrlKey &&
  !document.body.classList.contains('idle') &&
  !document.querySelector('dialog[open]') &&
  !event.target.closest?.(
    '.shortcuts-overlay, .stats, .playlist-panel, .settings-panel, .context-menu',
  );

export function handleWheel(event) {
  if (!isOverPlayer(event) || !event.deltaY) return;
  event.preventDefault();
  // Line and page modes (Firefox, some mice) report notches, not pixels.
  const delta =
    event.deltaMode === WheelEvent.DOM_DELTA_PIXEL
      ? event.deltaY
      : Math.sign(event.deltaY) * WHEEL_NOTCH;
  // Changing direction starts over, so the first notch back counts.
  if (Math.sign(delta) !== Math.sign(scrolled)) scrolled = 0;
  scrolled += delta;
  const steps = Math.trunc(scrolled / WHEEL_NOTCH);
  if (!steps) return;
  scrolled -= steps * WHEEL_NOTCH;
  // Scrolling up (negative delta) turns the volume up.
  changeVolume(-steps * VOLUME_STEP);
}

export function setupMouse() {
  video.addEventListener('click', () => {
    if (session.file) togglePlay();
  });
  video.addEventListener('dblclick', toggleFullscreen);
  window.addEventListener('wheel', handleWheel, { passive: false });
}
