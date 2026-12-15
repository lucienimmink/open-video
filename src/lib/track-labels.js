// Labels for audio, video and subtitle tracks, for menus and the on-screen
// display: "English · AC-3 5.1", "Dutch · Forced".

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });
const NO_LANGUAGE = new Set(['und', 'zxx', 'mul', 'mis']);

// The language's code in its shortest form ("eng", "en" and "en-US" give
// "en"), for matching tracks to a remembered choice; null if unknown.
export function languageOf(code) {
  if (!code || NO_LANGUAGE.has(code.toLowerCase())) return null;
  try {
    const canonical = Intl.getCanonicalLocales(code)[0];
    const language = canonical.split('-')[0];
    // Unknown codes come back as they went in.
    return languageNames.of(language) === language ? null : language;
  } catch {
    return null;
  }
}

// "en" → "English"; null for unknown or missing languages.
export function languageName(code) {
  const language = languageOf(code);
  if (!language) return null;
  try {
    return languageNames.of(Intl.getCanonicalLocales(code)[0]);
  } catch {
    return languageNames.of(language);
  }
}

const CODECS = {
  aac: 'AAC',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  opus: 'Opus',
  vorbis: 'Vorbis',
  mp3: 'MP3',
  flac: 'FLAC',
  alac: 'ALAC',
  avc: 'H.264',
  hevc: 'H.265',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
};

export const codecName = codec =>
  CODECS[codec] ?? (codec?.startsWith('pcm') ? 'PCM' : (codec ?? ''));

export const channelsName = channels =>
  ({ 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' })[channels] ??
  (channels ? `${channels} channels` : '');

// What sets the track apart, from its disposition.
const roles = disposition =>
  [
    disposition?.commentary && 'Commentary',
    disposition?.hearingImpaired && 'SDH',
    disposition?.visuallyImpaired && 'Audio description',
    disposition?.forced && 'Forced',
  ].filter(Boolean);

const join = parts => parts.filter(Boolean).join(' · ');

// An audio track: { name, language, codec, channels, disposition, number }.
export function audioTrackLabel(track) {
  const title =
    track.name || languageName(track.language) || `Track ${track.number}`;
  return join([
    title,
    ...roles(track.disposition),
    [codecName(track.codec), channelsName(track.channels)]
      .filter(Boolean)
      .join(' '),
  ]);
}

// A video track: { name, language, codec, width, height, number }.
export function videoTrackLabel(track) {
  const title = track.name || `Track ${track.number}`;
  const size =
    track.width && track.height ? `${track.width}×${track.height}` : '';
  return join([title, codecName(track.codec), size]);
}

// A subtitle file, named after its video: "Movie.nl.srt" next to
// "Movie.mp4" is Dutch, "Movie.en.forced.srt" English · Forced, "Movie.srt"
// plain "Subtitles". Other names are shown as they are. Returns
// { label, language }.
export function subtitleFileLabel(subtitleName, videoName = '') {
  const withoutExtension = name => name.replace(/\.[^.]+$/, '');
  const base = withoutExtension(videoName);
  const name = withoutExtension(subtitleName);
  if (!base || !name.startsWith(base)) return { label: name, language: null };
  const parts = name.slice(base.length).split('.').filter(Boolean);
  let language = null;
  const words = parts.map(part => {
    const lower = part.toLowerCase();
    if (lower === 'forced') return 'Forced';
    if (lower === 'sdh' || lower === 'cc' || lower === 'hi') return 'SDH';
    const code = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(part)
      ? languageOf(part)
      : null;
    if (code) {
      language ??= code;
      return languageName(part);
    }
    return part;
  });
  return { label: join(words) || 'Subtitles', language };
}
