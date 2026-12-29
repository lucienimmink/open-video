// Finds the subtitle file that goes with a video, by its name:
// "Film.srt", "Film.nl.srt", "Film.en-GB.forced.srt" with "Film.mkv".
const LANGUAGE = /^[a-z]{2,3}([-_][a-z0-9]{2,8})*$/i;

const withoutExtension = name => name.replace(/\.[^.]+$/, '');
// Some systems store accented letters in another form than others.
const normalize = name => name.normalize('NFC').toLowerCase();

// The language without its region; "nld" and "dut" are "nl" too.
function languageOf(tag) {
  if (!LANGUAGE.test(tag)) return null;
  try {
    return new Intl.Locale(tag.replaceAll('_', '-')).language;
  } catch {
    return null;
  }
}

// The best of `subtitles` (anything with a name) for the video, if any fits:
// in the first of `languages`, then without a language, then in the user's
// other languages, then any. "Forced" ones only translate foreign parts, so
// they come after others that rank the same.
export function matchSubtitle(videoName, subtitles, languages = []) {
  const base = normalize(withoutExtension(videoName));
  const preferred = [...new Set(languages.map(languageOf))];
  const rank = name => {
    const rest = withoutExtension(normalize(name)).slice(base.length + 1);
    const tags = rest ? rest.split('.') : [];
    const forced = tags.includes('forced');
    const language = tags.map(languageOf).find(Boolean);
    const index = preferred.indexOf(language);
    let order = preferred.length + 2;
    if (!tags.some(tag => tag !== 'forced')) order = 1;
    else if (language && index >= 0) order = index === 0 ? 0 : index + 1;
    return order * 2 + (forced ? 1 : 0);
  };
  return subtitles
    .filter(({ name }) => normalize(name).startsWith(`${base}.`))
    .map(subtitle => ({ subtitle, rank: rank(subtitle.name) }))
    .sort((a, b) => a.rank - b.rank)[0]?.subtitle;
}
