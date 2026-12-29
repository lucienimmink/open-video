// The settings panel, above its button in the control bar: how the video
// plays and looks, its subtitles and where the sound goes. Unlike the context
// menu it stays open, so settings can be tried out while watching. It shows
// the same rows, and only what can be changed now.
import { controls, settingsPanel as panel, video } from './dom.js';
import { session } from './session.js';
import { flash, report } from './messages.js';
import * as commands from './commands.js';
import { available } from './available.js';
import { revealControls } from './controls.js';
import { inviteViewer } from './invitations.js';
import {
  closeOnPressOutside,
  menuAccel,
  menuItem,
  menuSection,
} from './menu-item.js';
import { findSubtitlesNow } from './playback.js';
import {
  allowVideoFolder,
  addVideoFolder,
  removeVideoFolder,
  videoFolders,
} from './video-folders.js';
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

// --- Rows ------------------------------------------------------------------

// Runs a setting's action, which may return an icon to flash. After a click
// the panel takes the focus from the button, so the keyboard shortcuts keep
// working; from the keyboard, the focus stays.
function change(event, action) {
  const iconName = action();
  if (typeof iconName === 'string') flash(iconName);
  if (event.detail) panel.focus({ preventScroll: true });
  render();
}

// `id` finds the button again after the panel was rebuilt.
function setUp(button, id, action) {
  button.dataset.id = id;
  button.addEventListener('click', event => change(event, action));
  return button;
}

const toggle = (label, action, { accel, checked }) => {
  const button = setUp(
    menuItem(label, null, { accel, checked }),
    label,
    action,
  );
  button.ariaPressed = String(checked);
  return button;
};

const action = (label, run) => setUp(menuItem(label), label, run);

// Opens a dialog, which takes the place of the panel.
const opener = (label, open, options) =>
  menuItem(
    label,
    () => {
      toggleSettings(false);
      open();
    },
    options,
  );

function row(label, accel, buttons) {
  const element = document.createElement('div');
  element.className = 'menu-row';
  element.setAttribute('role', 'group');
  element.ariaLabel = label;
  const text = document.createElement('span');
  text.className = 'menu-label';
  text.textContent = label;
  const choices = document.createElement('span');
  choices.className = 'menu-choices';
  choices.append(...buttons);
  element.append(text, choices);
  if (accel) element.append(menuAccel(accel));
  return element;
}

function choiceButton(rowLabel, { label, text, iconName, action }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'menu-choice';
  button.ariaLabel = label;
  button.title = label;
  button.append(iconName ? icon(iconName) : text);
  return setUp(button, `${rowLabel}: ${label}`, action);
}

// A row of small toggle buttons, like libadwaita's inline menu buttons.
const choiceRow = (label, accel, choices) =>
  row(
    label,
    accel,
    choices.map(choice => {
      const button = choiceButton(label, choice);
      button.ariaPressed = String(choice.checked);
      return button;
    }),
  );

// A value with buttons to lower and raise it, like a spin button; clicking
// the value resets it.
function stepperRow(label, accel, { value, reset, lower, raise }) {
  const buttons = [
    choiceButton(label, { ...lower, text: '−' }),
    choiceButton(label, { ...reset, text: value }),
    choiceButton(label, { ...raise, text: '+' }),
  ];
  buttons[0].disabled = lower.disabled;
  buttons[1].classList.add('menu-value');
  buttons[1].ariaLabel = `${reset.label} (now ${value})`;
  buttons[2].disabled = raise.disabled;
  return row(label, accel, buttons);
}

// --- Contents --------------------------------------------------------------

const playbackSection = () =>
  menuSection(
    available.speed() &&
      stepperRow('Speed', '[ ]', {
        value: formatSpeed(session.speed),
        lower: {
          label: 'Slower',
          disabled: session.speed <= SPEEDS[0],
          action: () => commands.changeSpeed(-1),
        },
        reset: { label: 'Normal speed', action: () => commands.setSpeed(1) },
        raise: {
          label: 'Faster',
          disabled: session.speed >= SPEEDS.at(-1),
          action: () => commands.changeSpeed(1),
        },
      }),
    choiceRow(
      'Fit',
      'Z',
      FIT_MODES.map(mode => ({
        label: mode.label,
        iconName: mode.icon,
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
          checked: getVideoScale() === value,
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
  );

// The folders to find subtitles in, for videos opened by themselves.
const videoFolderRows = () => [
  opener('Find Subtitles in a Folder…', () =>
    report(addVideoFolder().then(findSubtitlesNow)),
  ),
  ...videoFolders().flatMap(folder => [
    folder.lapsed &&
      opener(`Allow Access to ${folder.handle.name}…`, () =>
        report(allowVideoFolder(folder).then(findSubtitlesNow)),
      ),
    action(`Stop Finding Subtitles in ${folder.handle.name}`, () => {
      report(removeVideoFolder(folder));
    }),
  ]),
];

function subtitlesSection() {
  const { size, background } = commands.subtitleStyle;
  const shown = available.subtitles();
  return menuSection(
    shown &&
      toggle('Subtitles', commands.toggleSubtitles, {
        accel: 'C',
        checked: session.subtitlesVisible,
      }),
    shown &&
      stepperRow('Subtitle Size', '', {
        value: formatPercent(size),
        lower: {
          label: 'Smaller subtitles',
          disabled: size <= SUBTITLE_SIZES[0],
          action: () => commands.changeSubtitleSize(-1),
        },
        reset: {
          label: 'Normal subtitle size',
          action: () => commands.setSubtitleSize(1),
        },
        raise: {
          label: 'Larger subtitles',
          disabled: size >= SUBTITLE_SIZES.at(-1),
          action: () => commands.changeSubtitleSize(1),
        },
      }),
    shown &&
      toggle('Subtitle Background', commands.toggleSubtitleBackground, {
        checked: background,
      }),
    available.makeSubtitles() &&
      opener('Make Subtitles…', () => report(makeSubtitles())),
    available.stopMakingSubtitles() &&
      action('Stop Making Subtitles', stopMaking),
    available.saveSubtitles() &&
      action('Save Subtitles', () => {
        report(saveSubtitles());
      }),
    ...(available.videoFolders() ? videoFolderRows() : []),
  );
}

function otherSection() {
  const together =
    available.sharing() &&
    opener('Watch Together…', inviteViewer, { accel: 'T' });
  // Where the control bar has no room for its button.
  if (together) together.classList.add('narrow-only');
  return menuSection(
    available.audioOutput() &&
      opener('Audio Output…', commands.chooseAudioOutput, { accel: 'A' }),
    together,
  );
}

// Rebuilds the panel, but only when something is different: events come often
// while a video plays, and a button replaced halfway through a click would
// miss it.
function render() {
  if (!isSettingsOpen()) return;
  const next = document.createElement('div');
  next.append(
    ...[playbackSection(), subtitlesSection(), otherSection()].filter(
      section => section.childElementCount,
    ),
  );
  if (next.innerHTML === panel.innerHTML) return;
  const { activeElement } = document;
  const hadFocus = panel.contains(activeElement);
  const { id } = activeElement.dataset;
  panel.replaceChildren(...next.children);
  if (!hadFocus) return;
  // To the same button, or the panel if that is gone or now disabled.
  const button = [...panel.querySelectorAll('button:enabled')].find(
    b => id && b.dataset.id === id,
  );
  (button ?? panel).focus({ preventScroll: true });
}

// --- Opening and closing ---------------------------------------------------

export const isSettingsOpen = () => !panel.hidden;

export function toggleSettings(show = panel.hidden) {
  if (show === isSettingsOpen()) return;
  if (!show && panel.contains(document.activeElement)) {
    // Back to where a keyboard user came from. Otherwise the focus goes, as
    // the keyboard shortcuts don't work on a button.
    const fromKeyboard =
      document.activeElement !== panel &&
      document.activeElement.matches(':focus-visible');
    if (fromKeyboard) controls.settings.focus();
    else document.activeElement.blur();
  }
  panel.hidden = !show;
  controls.settings.classList.toggle('checked', show);
  controls.settings.ariaExpanded = String(show);
  if (show) {
    render();
    panel.focus({ preventScroll: true });
  }
  // The control bar stays while the panel is open.
  revealControls();
}

export function setupSettingsPanel() {
  controls.settings.append(icon('settings'));
  controls.settings.addEventListener('click', () => toggleSettings());
  closeOnPressOutside({
    isOpen: isSettingsOpen,
    // The button closes it by itself.
    isInside: target =>
      panel.contains(target) || controls.settings.contains(target),
    passes: target =>
      Boolean(target.closest?.('.controls, .playlist-panel, .banner')),
    close: () => toggleSettings(false),
  });
  session.on(
    'loadedmetadata durationchange enginechange subtitleschange remotechange viewchange settingschange',
    render,
  );
  document.addEventListener('fullscreenchange', render);
  session.on('stop watchingchange', () => toggleSettings(false));
  // The button moves to the picture-in-picture window with the control bar,
  // but the panel can't.
  session.on('viewchange', () => {
    const moved = controls.settings.ownerDocument !== document;
    controls.settings.hidden = moved;
    if (moved) toggleSettings(false);
  });
}
