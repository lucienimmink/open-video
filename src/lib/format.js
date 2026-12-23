// Small formatting helpers for labels, the on-screen display and the stats.

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// 75 → "1:15", 3725 → "1:02:05".
export function formatTime(seconds) {
  const s = Math.floor(seconds % 60);
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// A moment in the local time zone, which is named, so people in different
// ones can compare: "23 Dec 2026, 21:05 CET".
export const formatMoment = (date, locale, timeZone) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  }).format(date);

export function formatBitrate(bitsPerSecond) {
  if (!bitsPerSecond) return '–';
  return bitsPerSecond >= 1e6
    ? `${(bitsPerSecond / 1e6).toFixed(2)} Mbit/s`
    : `${Math.round(bitsPerSecond / 1e3)} kbit/s`;
}

export const formatBytes = bytes =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(2)} GB`
    : `${(bytes / 1e6).toFixed(1)} MB`;

export const formatPercent = fraction => `${Math.round(fraction * 100)}%`;

// 1 → "1×", 0.25 → "0.25×".
export const formatSpeed = speed => `${speed}×`;
