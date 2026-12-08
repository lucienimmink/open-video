// Settings remembered between visits, in localStorage.

const KEYS = {
  volume: 'volume',
  muted: 'muted',
  fit: 'object-fit',
  debug: 'debug',
};

// How the video fills the window, in the order Z cycles through them.
export const FIT_MODES = [
  { fit: 'cover', icon: 'fit-cover', label: 'Fill window (crop)' },
  { fit: 'contain', icon: 'fit-contain', label: 'Fit (black bars)' },
  { fit: 'fill', icon: 'fit-fill', label: 'Stretch' },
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

// ?debug in the URL turns debug info on and ?debug=0 turns it off; either
// way the choice is remembered.
export function loadDebug() {
  const value = new URLSearchParams(location.search).get('debug');
  if (value !== null) saveDebug(value !== '0');
  return localStorage.getItem(KEYS.debug) === '1';
}

export const saveDebug = on => localStorage.setItem(KEYS.debug, on ? '1' : '0');
