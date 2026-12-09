// How the installed app is launched: with files from the OS (file handlers)
// or from its shortcut menu (manifest shortcuts, /?action=<name>). With
// launch_handler focus-existing, a launch into a running app arrives here
// instead of reloading the page.
import { session } from './session.js';
import { flash, report, showInfo, showWarning } from './messages.js';
import { video } from './dom.js';
import { togglePlay, toggleMute } from './commands.js';
import { next, playSources, previous } from './playback.js';
import { openFiles, openFolder } from './open-files.js';
import { volumeIcon } from '../lib/icons.js';
import { ACTION_PARAM } from '../shared/app-shortcuts.js';

// Actions that need a video. An action may return an icon to flash.
const playerActions = {
  previous: () => previous() && 'skip-backward',
  'play-pause': togglePlay,
  next: () => next() && 'skip-forward',
};

// File pickers need a user gesture, which a launch doesn't give: without
// one, the next click opens the picker.
const withGesture = (label, pick) => () => {
  if (navigator.userActivation?.isActive ?? true) return report(pick());
  showInfo(`Click anywhere to ${label}`);
  window.addEventListener(
    'click',
    event => {
      event.preventDefault();
      event.stopPropagation();
      report(pick());
    },
    { capture: true, once: true },
  );
};

const appActions = {
  mute: () => {
    toggleMute();
    return volumeIcon(video.muted ? 0 : video.volume);
  },
  'open-file': withGesture('choose videos', openFiles),
  'open-folder': withGesture('choose a folder', openFolder),
};

export function runAction(name) {
  const action =
    appActions[name] ?? (session.file ? playerActions[name] : null);
  if (!action) {
    if (playerActions[name]) showWarning('Nothing is playing');
    return;
  }
  const iconName = action();
  if (typeof iconName === 'string') flash(iconName);
}

const actionOf = url => new URL(url).searchParams.get(ACTION_PARAM);

export function setupLaunch() {
  // A cold start: the page was loaded at the shortcut's URL.
  const initialURL = location.href;
  const initialAction = actionOf(initialURL);
  if (initialAction) {
    history.replaceState(null, '', '/');
    runAction(initialAction);
  }
  if (!('launchQueue' in window)) return;
  // The launch queue repeats the cold start's launch: skip that one.
  let first = true;
  window.launchQueue.setConsumer(({ files, targetURL }) => {
    const repeat = first && targetURL === initialURL;
    first = false;
    if (files?.length) playSources(files);
    else if (targetURL && !repeat) {
      const action = actionOf(targetURL);
      if (action) runAction(action);
    }
  });
}
