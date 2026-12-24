// A sentence is often spread over several subtitles, but translates best as
// a whole. So sentences are put together first, and their translation is
// then divided over the time they took.
import { width } from './cues.js';

const ENDS = /[.?!。？！…]["'”’»)]?$/;
// Without punctuation, a pause this long also ends a sentence.
const MAX_GAP = 2;
const MAX_CUES = 6;

// Groups subtitles, in order, by sentence.
export function groupSentences(cues) {
  const groups = [];
  cues.forEach((cue, i) => {
    const before = cues[i - 1];
    const goesOn =
      before &&
      !ENDS.test(before.text) &&
      cue.start - before.end < MAX_GAP &&
      groups.at(-1).length < MAX_CUES;
    if (goesOn) groups.at(-1).push(cue);
    else groups.push([cue]);
  });
  return groups;
}

// Divides a translation over the subtitles it is of, each getting about the
// same share of the text as it had. Languages without spaces are divided
// between words too.
export function divide(text, cues, language) {
  const words = [
    ...new Intl.Segmenter(language, { granularity: 'word' }).segment(text),
  ];
  const total = cues.reduce((sum, cue) => sum + width(cue.text), 0);
  const parts = cues.map(cue => ({ ...cue, text: '' }));
  let index = 0;
  let before = 0; // the text of the subtitles before this one
  let written = 0;
  for (const { segment, isWordLike } of words) {
    // Punctuation and spaces stay with the word before them.
    if (isWordLike) {
      const middle = (written + width(segment) / 2) / width(text);
      while (
        index < parts.length - 1 &&
        middle > (before + width(cues[index].text)) / total
      ) {
        before += width(cues[index].text);
        index++;
      }
    }
    parts[index].text += segment;
    written += width(segment);
  }
  // A subtitle left without text gives its time to the one before, or after.
  const result = [];
  const { start } = cues[0];
  for (const part of parts) {
    const trimmed = { ...part, text: part.text.trim() };
    if (trimmed.text) result.push(trimmed);
    else if (result.length) result.at(-1).end = part.end;
  }
  if (result.length) result[0].start = start;
  return result;
}
