// The menu for a right-click on the video (or the Menu key, Shift+F10):
// the player's actions, with their keyboard shortcuts. Styled after
// libadwaita's popover menus; built each time it opens, so it shows the
// current state and only what can be done now.
import { video } from './dom.js';
import { session } from './session.js';
import { flash, report } from './messages.js';
import * as commands from './commands.js';
import { available } from './available.js';
import { inviteViewer } from './invitations.js';
import { next, previous } from './playback.js';
import { addFiles, openFiles, openUrl, openFolder } from './open-files.js';
import { isPlaylistOpen, togglePlaylist } from './playlist.js';
import { toggleShortcuts } from './keyboard.js';
import { getVideoScale } from './page.js';
import { getUpscaling, setUpscaling } from './upscaling.js';
import {
  makeSubtitles,
  saveSubtitles,
  stopMaking,
} from './speech-subtitles.js';
import {
  FIT_MODES,
  SPEEDS,
  SUBTITLE_SIZES,
  UPSCALING_MODES,
} from './preferences.js';
import { formatPercent, formatSpeed } from '../lib/format.js';
import { icon } from '../lib/icons.js';

const SCALES = [0.75, 1, 1.5, 2];
// Where the browser's own menu stays: on the controls and panels, which
// have text and buttons of their own.
const OWN_MENU =
  '.controls, .playlist-panel, .shortcuts-overlay, .stats, .banner';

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

// aria-keyshortcuts takes key names joined by "+": the labels already are,
// except the + key itself, which is spelled out.
const toAriaKeys = accel => (accel === '+' ? 'Plus' : accel);

function item(label, action, { accel, checked } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'menu-item';
  button.setAttribute(
    'role',
    checked === undefined ? 'menuitem' : 'menuitemcheckbox',
  );
  if (checked !== undefined) button.ariaChecked = String(checked);
  // Named by the label alone; the shortcut is announced as one.
  button.ariaLabel = label;
  const text = document.createElement('span');
  text.className = 'menu-label';
  text.textContent = label;
  const check = document.createElement('span');
  check.className = 'menu-check';
  if (checked) check.append(icon('check'));
  button.append(check, text);
  if (accel) {
    const keys = document.createElement('span');
    keys.className = 'menu-accel';
    keys.textContent = accel;
    keys.ariaHidden = 'true';
    button.append(keys);
    button.setAttribute('aria-keyshortcuts', toAriaKeys(accel));
  }
  button.addEventListener('click', () => run(action));
  return button;
}

// A row of small toggle buttons, like libadwaita's inline menu buttons.
function choiceRow(label, accel, choices) {
  const row = document.createElement('div');
  row.className = 'menu-row';
  row.setAttribute('role', 'group');
  row.ariaLabel = label;
  const text = document.createElement('span');
  text.className = 'menu-label';
  text.textContent = label;
  const buttons = document.createElement('span');
  buttons.className = 'menu-choices';
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-choice';
    button.setAttribute('role', 'menuitemradio');
    button.ariaChecked = String(choice.checked);
    button.ariaLabel = choice.label;
    button.title = choice.label;
    if (choice.icon) button.append(icon(choice.icon));
    else button.textContent = choice.text;
    button.addEventListener('click', () => run(choice.action));
    buttons.append(button);
  }
  const keys = document.createElement('span');
  keys.className = 'menu-accel';
  keys.textContent = accel;
  row.append(text, buttons, keys);
  return row;
}

// A value with buttons to lower and raise it, like a spin button. The menu
// stays open, so the value can be stepped more than once; clicking the value
// resets it.
function stepperRow(label, accel, { value, reset, lower, raise }) {
  const row = document.createElement('div');
  row.className = 'menu-row';
  row.setAttribute('role', 'group');
  row.ariaLabel = label;
  const text = document.createElement('span');
  text.className = 'menu-label';
  text.textContent = label;
  const buttons = document.createElement('span');
  buttons.className = 'menu-choices';
  for (const step of [lower, reset, raise]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-choice';
    button.setAttribute('role', 'menuitem');
    button.dataset.step = `${label}:${step.label}`;
    button.ariaLabel = step.label;
    button.title = step.label;
    button.disabled = Boolean(step.disabled);
    button.textContent = step.text;
    button.addEventListener('click', () => {
      step.action();
      rebuild(button.dataset.step);
    });
    buttons.append(button);
  }
  buttons.children[1].classList.add('menu-value');
  buttons.children[1].ariaLabel = `${reset.label} (now ${value})`;
  row.append(text, buttons);
  if (accel) {
    const keys = document.createElement('span');
    keys.className = 'menu-accel';
    keys.textContent = accel;
    row.append(keys);
  }
  return row;
}

// Builds the menu again where it is, keeping the focus on the same button
// (or on the menu, if that button is now disabled).
function rebuild(focusStep) {
  build();
  const button = menu.querySelector(`[data-step="${focusStep}"]`);
  if (button && !button.disabled) button.focus({ preventScroll: true });
  else menu.focus({ preventScroll: true });
}

const section = (...items) => {
  const group = document.createElement('div');
  group.className = 'menu-section';
  group.setAttribute('role', 'group');
  group.append(...items.filter(Boolean));
  return group;
};

function build() {
  const { media } = session;
  const fullscreen = Boolean(document.fullscreenElement);
  const scale = getVideoScale();
  const { subtitleStyle } = commands;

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
        available.speed() &&
          stepperRow('Speed', '[ ]', {
            value: formatSpeed(session.speed),
            lower: {
              label: 'Slower',
              text: '−',
              disabled: session.speed <= SPEEDS[0],
              action: () => commands.changeSpeed(-1),
            },
            reset: {
              label: 'Normal speed',
              text: formatSpeed(session.speed),
              action: () => commands.setSpeed(1),
            },
            raise: {
              label: 'Faster',
              text: '+',
              disabled: session.speed >= SPEEDS.at(-1),
              action: () => commands.changeSpeed(1),
            },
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
      section(
        choiceRow(
          'Fit',
          'Z',
          FIT_MODES.map(mode => ({
            label: mode.label,
            icon: mode.icon,
            checked: video.style.objectFit === mode.fit,
            action: () => commands.setFit(mode.fit),
          })),
        ),
        available.size() &&
          choiceRow(
            'Size',
            '1–4',
            SCALES.map(value => ({
              label: `Window size ${value * 100}%`,
              text: `${value * 100}%`,
              checked: scale === value,
              action: () => commands.sizeToVideo(value),
            })),
          ),
        available.upscaling() &&
          choiceRow(
            'Upscaling',
            'U',
            UPSCALING_MODES.map(({ mode, text, label }) => ({
              label,
              text,
              checked: getUpscaling() === mode,
              action: () => report(setUpscaling(mode)),
            })),
          ),
      ),
      (available.subtitles() ||
        available.makeSubtitles() ||
        available.stopMakingSubtitles()) &&
        section(
          available.subtitles() &&
            item('Subtitles', commands.toggleSubtitles, {
              accel: 'C',
              checked: session.subtitlesVisible,
            }),
          available.subtitles() &&
            stepperRow('Subtitle Size', '', {
              value: formatPercent(subtitleStyle.size),
              lower: {
                label: 'Smaller subtitles',
                text: '−',
                disabled: subtitleStyle.size <= SUBTITLE_SIZES[0],
                action: () => commands.changeSubtitleSize(-1),
              },
              reset: {
                label: 'Normal subtitle size',
                text: formatPercent(subtitleStyle.size),
                action: () => commands.setSubtitleSize(1),
              },
              raise: {
                label: 'Larger subtitles',
                text: '+',
                disabled: subtitleStyle.size >= SUBTITLE_SIZES.at(-1),
                action: () => commands.changeSubtitleSize(1),
              },
            }),
          available.subtitles() &&
            item('Subtitle Background', commands.toggleSubtitleBackground, {
              checked: subtitleStyle.background,
            }),
          available.makeSubtitles() &&
            item('Make Subtitles…', () => report(makeSubtitles())),
          available.stopMakingSubtitles() &&
            item('Stop Making Subtitles', stopMaking),
          available.saveSubtitles() && item('Save Subtitles', saveSubtitles),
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
        available.audioOutput() &&
          item('Audio Output…', commands.chooseAudioOutput, { accel: 'A' }),
      ),
      section(
        item('Open Video…', () => report(openFiles()), { accel: 'O' }),
        available.folder() &&
          item('Open Folder…', () => report(openFolder()), {
            accel: 'Shift+O',
          }),
        item('Open URL…', () => report(openUrl()), { accel: 'W' }),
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
  // A click anywhere else closes it, without acting on what's below (the
  // video would play or pause).
  let swallowClick = false;
  window.addEventListener(
    'pointerdown',
    event => {
      if (!isContextMenuOpen() || menu.contains(event.target)) return;
      event.stopPropagation();
      swallowClick = event.button === 0;
      close();
    },
    true,
  );
  window.addEventListener(
    'click',
    event => {
      if (!swallowClick) return;
      swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
  session.on('stop', close);
}
