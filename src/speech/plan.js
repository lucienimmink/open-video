// Which part of the sound to do next, and where to cut it. Speech detection
// gives the chance of speech for every frame of FRAME samples.
import { RATE } from './rate.js';

export const FRAME = 512;
export const SPEECH = 0.5;
// Whisper hears this many seconds at a time.
export const WINDOW = 30;
// A window is cut in a pause after at least this much.
const MIN_WINDOW = 15;

// From where the video is being watched to its end, then what was skipped
// before that. `done` has the finished parts, in order. Null when all is done.
export function nextStart(done, position, duration) {
  const firstGap = time => {
    for (const [start, end] of done)
      if (time >= start - 0.05 && time < end) time = end;
    return time;
  };
  const left = start => start < duration - 0.1;
  return [firstGap(position), firstGap(0)].find(left) ?? null;
}

// Cuts in the longest pause near the end, so no word is cut in half.
export function cutFrame(frames) {
  let best = frames.length;
  let longest = 0;
  let pause = 0;
  for (
    let i = Math.floor((MIN_WINDOW * RATE) / FRAME);
    i < frames.length;
    i++
  ) {
    pause = frames[i] < SPEECH ? pause + 1 : 0;
    // Half a second is long enough; of equal pauses the last one wins.
    const length = Math.min(pause, 16);
    if (length && length >= longest) {
      longest = length;
      best = i - Math.floor(length / 2);
    }
  }
  return best;
}

export const speechSeconds = frames =>
  (frames.filter(chance => chance > SPEECH).length * FRAME) / RATE;

// When someone speaks, in seconds, for frames that start at `offset`.
export function speechParts(frames, offset) {
  const parts = [];
  frames.forEach((chance, i) => {
    if (chance < SPEECH) return;
    const start = offset + (i * FRAME) / RATE;
    const end = start + FRAME / RATE;
    const last = parts.at(-1);
    if (last && start - last.end < 0.25) last.end = end;
    else parts.push({ start, end });
  });
  return parts;
}
