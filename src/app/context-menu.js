// The menu for a right-click on the video (or the Menu key, Shift+F10):
// the player's actions, with their keyboard shortcuts. What is adjusted while
// watching is in the settings panel (./settings-panel.js). Styled after
// libadwaita's popover menus; built each time it opens, so it shows the
// current state and only what can be done now.
import { session } from './session.js';
import { flash, report } from './messages.js';
import * as commands from './commands.js';
import { available } from './available.js';
import { showDetails } from './details.js';
import { inviteViewer } from './invitations.js';
import { next, previous } from './playback.js';
import { addFiles, openFiles, openUrl, openFolder } from './open-files.js';
import { isPlaylistOpen, togglePlaylist } from './playlist.js';
import { toggleShortcuts } from './keyboard.js';
import {
  closeOnPressOutside,
  menuItem,
  menuSection as section,
} from './menu-item.js';
import { toggleSettings } from './settings-panel.js';

// Where the browser's own menu stays: on the controls and panels, which
// have text and buttons of their own.
const OWN_MENU =
  '.controls, .settings-panel, .playlist-panel, .shortcuts-overlay, .stats, .banner, dialog';

const menu = document.createElement('div');
menu.className = 'context-menu';
menu.setAttribute('role', 'menu');
menu.ariaLabel = 'Player';
menu.tabIndex = -1;
menu.hidden = true;

// --- Items ---------------------------------------------------------------

// Runs an item's action: the menu closes first, so dialogs and pickers the
// action opens get the focus. An action may return an icon to flash.
function run(action) {
  close();
  const iconName = action();
  if (typeof iconName === 'string') flash(iconName);
}

function item(label, action, { accel, checked } = {}) {
  const button = menuItem(label, () => run(action), { accel, checked });
  button.setAttribute(
    'role',
    checked === undefined ? 'menuitem' : 'menuitemcheckbox',
  );
  if (checked !== undefined) button.ariaChecked = String(checked);
  return button;
}

function build() {
  const { media } = session;
  const fullscreen = Boolean(document.fullscreenElement);

  menu.replaceChildren(
    ...[
      section(
        item(media.paused ? 'Play' : 'Pause', commands.togglePlay, {
          accel: 'Space',
        }),
        available.previous() &&
          item('Previous Video', () => previous() && 'skip-backward', {
            accel: 'Shift+P',
          }),
        available.next() &&
          item('Next Video', () => next() && 'skip-forward', {
            accel: 'Shift+N',
          }),
      ),
      section(
        item(
          isPlaylistOpen() ? 'Hide Playlist' : 'Show Playlist',
          () => togglePlaylist(),
          { accel: 'L' },
        ),
        item('Add Videos…', () => report(addFiles()), { accel: '+' }),
        available.sharing() &&
          item('Watch Together…', inviteViewer, { accel: 'T' }),
      ),
      available.subtitles() &&
        section(
          item('Subtitles', commands.toggleSubtitles, {
            accel: 'C',
            checked: session.subtitlesVisible,
          }),
        ),
      section(
        available.pip() &&
          item('Picture-in-Picture', commands.togglePictureInPicture, {
            accel: 'P',
          }),
        available.fullscreen() &&
          item(
            fullscreen ? 'Leave Fullscreen' : 'Fullscreen',
            commands.toggleFullscreen,
            { accel: 'F' },
          ),
        available.screens() &&
          item('Fullscreen On…', commands.chooseScreen, { accel: 'S' }),
      ),
      section(
        item('Open Video…', () => report(openFiles()), { accel: 'O' }),
        available.folder() &&
          item('Open Folder…', () => report(openFolder()), {
            accel: 'Shift+O',
          }),
        item('Open URL…', () => report(openUrl()), { accel: 'W' }),
      ),
      section(
        item('Video Details…', showDetails),
        item('Settings…', () => toggleSettings(true)),
        item('Keyboard Shortcuts', () => toggleShortcuts(true), { accel: '?' }),
      ),
    ].filter(Boolean),
  );
}

// --- Opening and closing ---------------------------------------------------

export const isContextMenuOpen = () => !menu.hidden;

// Opens at the pointer, flipped and moved to stay inside the window.
function open(x, y, { fromKeyboard = false } = {}) {
  build();
  menu.hidden = false;
  const { width, height } = menu.getBoundingClientRect();
  const left = x + width > innerWidth ? Math.max(0, x - width) : x;
  const top = y + height > innerHeight ? Math.max(0, innerHeight - height) : y;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  if (fromKeyboard) focusItem(0);
  else menu.focus({ preventScroll: true });
}

function close() {
  if (menu.hidden) return;
  menu.hidden = true;
  // Focus left in the menu would take the keyboard shortcuts.
  if (menu.contains(document.activeElement)) document.activeElement.blur();
}

const enabledItems = () => [...menu.querySelectorAll('button:not(:disabled)')];

function focusItem(index) {
  const items = enabledItems();
  items.at(index % items.length)?.focus();
}

function onKeydown(event) {
  const items = enabledItems();
  const current = items.indexOf(document.activeElement);
  const moves = {
    ArrowDown: () => focusItem(current + 1),
    ArrowUp: () => focusItem(current < 0 ? -1 : current - 1),
    Home: () => focusItem(0),
    End: () => focusItem(-1),
    Escape: close,
    Tab: close,
  };
  // Keys stay in the menu, like in the system's menus.
  event.stopPropagation();
  if (moves[event.key]) {
    event.preventDefault();
    moves[event.key]();
  }
}

function onContextMenu(event) {
  if (!session.file || document.body.classList.contains('idle')) return;
  if (event.target.closest?.(OWN_MENU) || menu.contains(event.target)) return;
  event.preventDefault();
  // From the keyboard there is no pointer position: open in the middle.
  const fromKeyboard = event.button !== 2 || (!event.clientX && !event.clientY);
  if (fromKeyboard) open(innerWidth / 2, innerHeight / 2, { fromKeyboard });
  else open(event.clientX, event.clientY);
}

export function setupContextMenu() {
  document.body.append(menu);
  window.addEventListener('contextmenu', onContextMenu);
  menu.addEventListener('keydown', onKeydown);
  closeOnPressOutside({
    isOpen: isContextMenuOpen,
    isInside: target => menu.contains(target),
    close,
  });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
  session.on('stop', close);
}
