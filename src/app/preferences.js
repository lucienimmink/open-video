// Settings remembered between visits, in localStorage.

const KEYS = {
  volume: 'volume',
  muted: 'muted',
  fit: 'object-fit',
  debug: 'debug',
  upscaling: 'upscaling',
  subtitleSize: 'subtitle-size',
  subtitleBackground: 'subtitle-background',
  spokenLanguage: 'spoken-language',
  translateTo: 'translate-to',
  directOnly: 'direct-only',
};

// Playback speeds, in the order [ and ] step through them.
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// Subtitle sizes, relative to the default.
export const SUBTITLE_SIZES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// How the video fills the window, in the order Z cycles through them.
export const FIT_MODES = [
  { fit: 'cover', icon: 'fit-cover', label: 'Fill window (crop)' },
  { fit: 'contain', icon: 'fit-contain', label: 'Fit (black bars)' },
  { fit: 'fill', icon: 'fit-fill', label: 'Stretch' },
];

// How an enlarged video is scaled; the first is the default.
export const UPSCALING_MODES = [
  {
    mode: 'standard',
    text: 'Standard',
    label: 'Standard upscaling (browser or GPU driver)',
  },
  {
    mode: 'enhanced',
    text: 'Enhanced',
    label: 'Enhanced upscaling (sharper)',
  },
  {
    mode: 'neural',
    text: 'Neural',
    label: 'Neural upscaling (sharpest, needs a faster GPU)',
  },
];

export function loadVolume() {
  const volume = Number.parseFloat(localStorage.getItem(KEYS.volume));
  return {
    volume: Number.isFinite(volume) ? volume : null,
    muted: localStorage.getItem(KEYS.muted) === 'true',
  };
}

export function saveVolume({ volume, muted }) {
  localStorage.setItem(KEYS.volume, String(volume));
  localStorage.setItem(KEYS.muted, String(muted));
}

export const loadFitMode = () =>
  FIT_MODES.find(mode => mode.fit === localStorage.getItem(KEYS.fit)) ??
  FIT_MODES[0];

export const saveFitMode = mode => localStorage.setItem(KEYS.fit, mode.fit);

export const loadUpscaling = () =>
  (
    UPSCALING_MODES.find(
      ({ mode }) => mode === localStorage.getItem(KEYS.upscaling),
    ) ?? UPSCALING_MODES[0]
  ).mode;

export const saveUpscaling = mode => localStorage.setItem(KEYS.upscaling, mode);

// ?debug in the URL turns debug info on and ?debug=0 turns it off; either
// way the choice is remembered.
export function loadDebug() {
  const value = new URLSearchParams(location.search).get('debug');
  if (value !== null) saveDebug(value !== '0');
  return localStorage.getItem(KEYS.debug) === '1';
}

export const saveDebug = on => localStorage.setItem(KEYS.debug, on ? '1' : '0');

// How subtitles look: their size (one of SUBTITLE_SIZES) and whether they
// have a dark background behind them.
export function loadSubtitleStyle() {
  const size = Number.parseFloat(localStorage.getItem(KEYS.subtitleSize));
  return {
    size: SUBTITLE_SIZES.includes(size) ? size : 1,
    background: localStorage.getItem(KEYS.subtitleBackground) === '1',
  };
}

export function saveSubtitleStyle({ size, background }) {
  localStorage.setItem(KEYS.subtitleSize, String(size));
  localStorage.setItem(KEYS.subtitleBackground, background ? '1' : '0');
}

// The language spoken in videos to make subtitles for, or '' to detect it.
export const loadSpokenLanguage = () =>
  localStorage.getItem(KEYS.spokenLanguage) ?? '';

export const saveSpokenLanguage = language =>
  localStorage.setItem(KEYS.spokenLanguage, language);

// The language to translate made subtitles to, or '' to leave them as spoken.
export const loadTranslateTo = () =>
  localStorage.getItem(KEYS.translateTo) ?? '';

export const saveTranslateTo = language =>
  localStorage.setItem(KEYS.translateTo, language);

// Whether to share without the relay server, and not ask to sign in for it.
export const loadDirectOnly = () =>
  localStorage.getItem(KEYS.directOnly) === '1';

export const saveDirectOnly = on =>
  localStorage.setItem(KEYS.directOnly, on ? '1' : '0');

// The next value in `steps` from `value`, `direction` (+1 or -1) steps away,
// stopping at the ends. Values between two steps go to the nearer side.
export function stepFrom(steps, value, direction) {
  const index =
    direction > 0
      ? steps.findIndex(step => step > value)
      : steps.findLastIndex(step => step < value);
  return index < 0 ? value : steps[index];
}
