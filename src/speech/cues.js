// Turns timed words into subtitles that are comfortable to read.
const MAX_GAP = 0.7;
const MAX_LENGTH = 6;
const MIN_LENGTH = 1;
// Characters per second that are comfortable to read.
const READING_SPEED = 20;
const MAX_SHIFT = 1.5;
// Detection needs a moment of speech; subtitles may come a little early.
const LEAD = 0.15;
const WIDE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;

// Chinese, Japanese and Korean characters are twice as wide.
export const width = text => text.length + (text.match(WIDE)?.length ?? 0);

// Whisper's times are up to a second off around pauses. The speech detection
// knows better when someone starts and stops.
function alignToSpeech(cues, speech) {
  cues.forEach((cue, i) => {
    const before = cues[i - 1]?.end ?? -Infinity;
    const part =
      speech.find(p => cue.start >= p.start && cue.start < p.end) ??
      speech.find(p => p.start > cue.start);
    if (
      part &&
      part.start >= before &&
      Math.abs(part.start - cue.start) < MAX_SHIFT &&
      part.start < cue.end
    )
      cue.start = part.start;
    const last = speech.findLast(p => p.start < cue.end);
    if (last && last.end < cue.end && last.end > cue.start) cue.end = last.end;
  });
}

export function wordsToCues(words, speech) {
  const cues = [];
  let cue = null;
  for (const word of words) {
    const full =
      cue &&
      (word.start - cue.end > MAX_GAP ||
        word.end - cue.start > MAX_LENGTH ||
        width(cue.text + word.text) > 84 ||
        /[.?!。？！…]["'”’»)]?$/.test(cue.text) ||
        (width(cue.text) > 50 && /[,;:、，]$/.test(cue.text)));
    if (!cue || full) cues.push((cue = { ...word }));
    else {
      cue.text += word.text;
      cue.end = word.end;
    }
  }
  alignToSpeech(cues, speech);
  return cues
    .map(({ start, end, text }, i) => ({
      start: Math.max(start - LEAD, cues[i - 1]?.end ?? 0, 0),
      // Long enough to read, but not into the next one.
      end: Math.max(
        end,
        Math.min(
          start + Math.max(MIN_LENGTH, width(text) / READING_SPEED),
          cues[i + 1] ? cues[i + 1].start - LEAD : Infinity,
        ),
      ),
      text: text.trim(),
    }))
    .filter(({ text }) => text);
}

const time = seconds => {
  const ms = Math.round(seconds * 1000);
  const pad = (n, size = 2) => String(Math.floor(n)).padStart(size, '0');
  return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};
export const toSrt = cues =>
  cues
    .map(
      ({ start, end, text }, i) =>
        `${i + 1}\n${time(start)} --> ${time(end)}\n${text}\n`,
    )
    .join('\n');
