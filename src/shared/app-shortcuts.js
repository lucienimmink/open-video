// The installed app's shortcut menu (right-click on its icon). Each item
// launches the app at /?action=<name>; shared by the manifest and the page.
// Each has a PNG icon drawn from an app icon (see scripts/shortcut-icons.js).
export const ACTION_PARAM = 'action';

export const APP_SHORTCUTS = [
  {
    action: 'previous',
    icon: 'skip-backward',
    name: 'Previous video',
    short_name: 'Previous',
  },
  {
    action: 'play-pause',
    icon: 'play-pause',
    name: 'Play or pause',
    short_name: 'Play/pause',
  },
  {
    action: 'next',
    icon: 'skip-forward',
    name: 'Next video',
    short_name: 'Next',
  },
  {
    action: 'mute',
    icon: 'volume-muted',
    name: 'Mute or unmute',
    short_name: 'Mute',
  },
  {
    action: 'open-file',
    icon: 'document-open',
    name: 'Open file',
    short_name: 'Open file',
  },
  {
    action: 'open-folder',
    icon: 'folder-open',
    name: 'Open folder',
    short_name: 'Open folder',
  },
];

export const shortcutURL = action => `/?${ACTION_PARAM}=${action}`;

export const SHORTCUT_ICON_SIZE = 96;
export const shortcutIconPath = action => `shortcuts/${action}.png`;
