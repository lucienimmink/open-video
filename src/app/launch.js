// How the installed app is launched: with files from the OS (file handlers)
// from its shortcut menu (manifest shortcuts, /?action=<name>), with an
// invitation to watch along (/#watch=<secret>, see ../lib/invite.js), or with
// a video to open (/#url=<address>, see ../lib/streams.js). With
// launch_handler focus-existing, a launch into a running app arrives here
// instead of reloading the page.
import { session } from './session.js';
import { flash, report, showWarning } from './messages.js';
import { video } from './dom.js';
import { togglePlay, toggleMute } from './commands.js';
import { next, playSources, previous } from './playback.js';
import { watchAlong } from './invitations.js';
import { openLink } from './open-files.js';
import { volumeIcon } from '../lib/icons.js';
import { secretOf } from '../lib/invite.js';
import { ACTION_PARAM } from '../shared/app-shortcuts.js';

// Actions that need a video. An action may return an icon to flash. The names
// come from the address, so names that every object has must not be found here.
const playerActions = {
  __proto__: null,
  previous: () => previous() && 'skip-backward',
  'play-pause': togglePlay,
  next: () => next() && 'skip-forward',
};

const appActions = {
  __proto__: null,
  mute: () => {
    toggleMute();
    return volumeIcon(video.muted ? 0 : video.volume);
  },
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

function openFragment(url) {
  const secret = secretOf(url);
  if (secret) watchAlong(secret);
  else if (new URL(url).hash.startsWith('#url=')) report(openLink(url));
}

export function setupLaunch() {
  // A cold start: the page was loaded at the shortcut's URL.
  const initialURL = location.href;
  const initialAction = actionOf(initialURL);
  if (initialAction) {
    history.replaceState(null, '', '/');
    runAction(initialAction);
  }
  openFragment(initialURL);
  window.addEventListener('hashchange', () => openFragment(location.href));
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
      openFragment(targetURL);
    }
  });
}
