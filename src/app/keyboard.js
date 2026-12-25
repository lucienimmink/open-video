// Keyboard shortcuts, and the overlay that lists them (?).
import { shortcutsOverlay, start } from './dom.js';
import { session } from './session.js';
import { flash, report } from './messages.js';
import { available } from './available.js';
import * as commands from './commands.js';
import { SEEK_STEP, VOLUME_STEP } from './commands.js';
import { inviteViewer } from './invitations.js';
import { next, previous } from './playback.js';
import { addFiles, openFiles, openFolder, openUrl } from './open-files.js';
import { isPlaylistOpen, togglePlaylist } from './playlist.js';
import { isSettingsOpen, toggleSettings } from './settings-panel.js';
import { toggleDebug } from './stats.js';
import { cycleUpscaling } from './upscaling.js';

// Shortcuts that need a video. An action may return an icon to flash.
const playerActions = {
  ArrowLeft: () => commands.seekBy(-SEEK_STEP),
  ArrowRight: () => commands.seekBy(SEEK_STEP),
  ArrowUp: () => commands.changeVolume(VOLUME_STEP),
  ArrowDown: () => commands.changeVolume(-VOLUME_STEP),
  ' ': commands.togglePlay,
  '[': () => commands.changeSpeed(-1),
  ']': () => commands.changeSpeed(1),
  // For keyboards where [ and ] need AltGr.
  '<': () => commands.changeSpeed(-1),
  '>': () => commands.changeSpeed(1),
  '=': () => commands.setSpeed(1),
  N: () => next() && 'skip-forward',
  P: () => previous() && 'skip-backward',
  p: commands.togglePictureInPicture,
  z: commands.cycleFit,
  u: () => report(cycleUpscaling()),
  c: commands.toggleSubtitles,
  l: () => togglePlaylist(),
  t: () => inviteViewer(),
  '+': () => report(addFiles()),
  1: () => commands.sizeToVideo(0.75),
  2: () => commands.sizeToVideo(1),
  3: () => commands.sizeToVideo(1.5),
  4: () => commands.sizeToVideo(2),
};

// The ones that also make sense for someone else's video.
const WATCHING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'p', 'z', 'u', 'c']);

const playerAction = key =>
  (session.file || (session.watching && WATCHING_KEYS.has(key))) &&
  playerActions[key];

// Shortcuts that always work.
const appActions = {
  D: toggleDebug, // not in the shortcut list: it's for debugging
  '?': () => toggleShortcuts(),
  o: () => report(openFiles()),
  O: () => report(openFolder()),
  w: () => report(openUrl()),
  f: commands.toggleFullscreen,
  s: commands.chooseScreen,
  a: commands.chooseAudioOutput,
};

// What a key needs, as named in ./available.js. Without it, the key does
// nothing and says nothing.
const KEY_NEEDS = {
  ArrowLeft: 'seek',
  ArrowRight: 'seek',
  '[': 'speed',
  ']': 'speed',
  '<': 'speed',
  '>': 'speed',
  '=': 'speed',
  N: 'next',
  P: 'previous',
  p: 'pip',
  u: 'upscaling',
  c: 'subtitles',
  t: 'sharing',
  1: 'size',
  2: 'size',
  3: 'size',
  4: 'size',
  O: 'folder',
  f: 'fullscreen',
  s: 'screens',
  a: 'audioOutput',
};

const canUse = key => !KEY_NEEDS[key] || available[KEY_NEEDS[key]]();

// Leaves out what can't be done now.
function updateList(list) {
  for (const keys of list.querySelectorAll('[data-when]')) {
    const hidden = !available[keys.dataset.when]();
    keys.hidden = hidden;
    keys.nextElementSibling.hidden = hidden; // what they do
  }
}

export const toggleShortcuts = (show = shortcutsOverlay.hidden) => {
  if (show) updateList(shortcutsOverlay);
  shortcutsOverlay.hidden = !show;
};

// Keys on a focused control are for that control.
const inFormControl = target =>
  Boolean(target.closest?.('button, input, select, textarea'));

export function handleKeydown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && !shortcutsOverlay.hidden) {
    toggleShortcuts(false);
    return;
  }
  if (event.key === 'Escape' && isSettingsOpen()) {
    toggleSettings(false);
    return;
  }
  if (event.key === 'Escape' && isPlaylistOpen()) {
    togglePlaylist(false);
    return;
  }
  if (inFormControl(event.target)) return;
  const action = appActions[event.key] ?? playerAction(event.key);
  if (!action || !canUse(event.key)) return;
  event.preventDefault();
  const iconName = action();
  if (typeof iconName === 'string') flash(iconName);
}

export function setupKeyboard() {
  // The overlay shows a copy of the start screen's list.
  shortcutsOverlay.append(start.shortcuts.cloneNode(true));
  updateList(start.shortcuts);
  start.shortcuts
    .closest('details')
    .addEventListener('toggle', () => updateList(start.shortcuts));
  window.addEventListener('keydown', handleKeydown);
}
