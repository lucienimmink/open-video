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

// What people call the codecs, by the start of their technical names.
const CODEC_NAMES = {
  avc: 'H.264',
  hvc1: 'H.265 / HEVC',
  hev1: 'H.265 / HEVC',
  hevc: 'H.265 / HEVC',
  vp8: 'VP8',
  vp09: 'VP9',
  vp9: 'VP9',
  av01: 'AV1',
  av1: 'AV1',
  'mp4a.40': 'AAC',
  aac: 'AAC',
  mp3: 'MP3',
  'ac-3': 'Dolby Digital',
  ac3: 'Dolby Digital',
  'ec-3': 'Dolby Digital Plus',
  eac3: 'Dolby Digital Plus',
  opus: 'Opus',
  vorbis: 'Vorbis',
  flac: 'FLAC',
};

// "avc1.64001f" → "H.264 (avc1.64001f)". Just the name when the technical one
// says the same, and just the technical one when it has no other name.
export function formatCodec(codec) {
  if (!codec) return 'Unknown';
  const start = Object.keys(CODEC_NAMES).find(key => codec.startsWith(key));
  if (!start) return codec;
  const name = CODEC_NAMES[start];
  return name.toLowerCase() === codec.toLowerCase()
    ? name
    : `${name} (${codec})`;
}

export const formatPercent = fraction => `${Math.round(fraction * 100)}%`;

// 1 → "1×", 0.25 → "0.25×".
export const formatSpeed = speed => `${speed}×`;
