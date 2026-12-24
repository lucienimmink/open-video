import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toSrt, wordsToCues } from '../../src/speech/cues.js';
import {
  FRAME,
  cutFrame,
  nextStart,
  speechParts,
  speechSeconds,
} from '../../src/speech/plan.js';
import { divide, groupSentences } from '../../src/speech/sentences.js';
import { RATE } from '../../src/speech/rate.js';

const FRAMES_PER_SECOND = RATE / FRAME;
// Chances of speech per frame, from [seconds, chance] pairs.
const frames = (...parts) =>
  parts.flatMap(([seconds, chance]) =>
    Array(Math.round(seconds * FRAMES_PER_SECOND)).fill(chance),
  );
// Words of half a second each, one after the other.
const say = (text, start = 0) =>
  text.split(' ').map((word, i) => ({
    text: ` ${word}`,
    start: start + i / 2,
    end: start + (i + 1) / 2,
  }));

test('starts where the video is watched, then does what was skipped', () => {
  assert.equal(nextStart([], 40, 100), 40);
  assert.equal(nextStart([[40, 65]], 41, 100), 65);
  // Watched to the end: back to the start.
  assert.equal(nextStart([[40, 100]], 50, 100), 0);
  assert.equal(
    nextStart(
      [
        [0, 25],
        [40, 100],
      ],
      50,
      100,
    ),
    25,
  );
  assert.equal(
    nextStart(
      [
        [0, 40],
        [40, 100],
      ],
      50,
      100,
    ),
    null,
  );
});

test('goes to a new position after a seek', () => {
  assert.equal(nextStart([[0, 25]], 70, 100), 70);
});

test('cuts in a pause, not in a word', () => {
  const cut = cutFrame(frames([20, 1], [1, 0], [9, 1])) / FRAMES_PER_SECOND;
  assert.ok(cut > 20 && cut < 21, `cut at ${cut}`);
  // Nobody pauses: all of it.
  assert.equal(cutFrame(frames([30, 1])), frames([30, 1]).length);
});

test('finds when someone speaks, joining short pauses', () => {
  const heard = frames([1, 0], [2, 1], [0.1, 0], [1, 1], [2, 0], [1, 1]);
  const parts = speechParts(heard, 10).map(({ start, end }) => [
    Math.round(start),
    Math.round(end),
  ]);
  assert.deepEqual(parts, [
    [11, 14],
    [16, 17],
  ]);
  assert.ok(Math.abs(speechSeconds(heard) - 4) < 0.1);
});

test('starts a new subtitle after a sentence and after a pause', () => {
  const words = [...say('It rains. Take cover'), ...say('now', 5)];
  const cues = wordsToCues(words, []);
  assert.deepEqual(
    cues.map(({ text }) => text),
    ['It rains.', 'Take cover', 'now'],
  );
});

test('subtitles are short, in order and do not overlap', () => {
  const cues = wordsToCues(say('word '.repeat(60).trim()), []);
  for (const [i, { start, end, text }] of cues.entries()) {
    assert.ok(text.length <= 84);
    assert.ok(end > start);
    if (i) assert.ok(start >= cues[i - 1].end - 0.001);
  }
});

test('times follow the detected speech', () => {
  const [cue] = wordsToCues(say('Hello there you', 11), [
    { start: 10.4, end: 12.2 },
  ]);
  assert.ok(Math.abs(cue.start - 10.25) < 0.01, `starts at ${cue.start}`);
  assert.equal(cue.end, 12.2);
});

test('writes .srt', () => {
  assert.equal(
    toSrt([
      { start: 1.5, end: 3, text: 'Hello' },
      { start: 3661.0004, end: 3662.25, text: 'Bye' },
    ]),
    '1\n00:00:01,500 --> 00:00:03,000\nHello\n\n2\n01:01:01,000 --> 01:01:02,250\nBye\n',
  );
});

const cue = (start, end, text) => ({ start, end, text });

test('puts the subtitles of a sentence together', () => {
  const groups = groupSentences([
    cue(0, 2, 'This is one'),
    cue(2, 4, 'long sentence.'),
    cue(4, 5, 'And this'),
    cue(9, 10, 'after a pause'),
  ]);
  assert.deepEqual(
    groups.map(group => group.length),
    [2, 1, 1],
  );
});

test('divides a translation over the time of the sentence', () => {
  const cues = [cue(0, 2, 'eins zwei drei'), cue(2, 4, 'vier fünf sechs.')];
  const parts = divide('one two three four five six.', cues, 'en');
  assert.deepEqual(parts, [
    cue(0, 2, 'one two three'),
    cue(2, 4, 'four five six.'),
  ]);
});

test('a short translation takes all of the time', () => {
  const cues = [cue(0, 2, 'eins zwei drei'), cue(2, 4, 'vier fünf sechs.')];
  const parts = divide('Yes.', cues, 'en');
  assert.equal(parts.map(({ text }) => text).join(' '), 'Yes.');
  assert.equal(parts.at(-1).end, 4);
});

test('divides languages without spaces between words', () => {
  const cues = [cue(0, 2, 'I am watching a'), cue(2, 4, 'film tonight.')];
  const text = '今夜は映画を見ています。';
  const parts = divide(text, cues, 'ja');
  assert.equal(parts.length, 2);
  assert.equal(parts.map(part => part.text).join(''), text);
});

test('stays long enough to read, but not into the next one', () => {
  const quick = (text, start) => ({
    text: ` ${text}`,
    start,
    end: start + 0.4,
  });
  const long = 'A sentence of about sixty characters, said much too quickly.';
  assert.ok(wordsToCues([quick(long, 1)], [])[0].end > 3.5);
  const [first, second] = wordsToCues([quick(long, 1), quick('Yes.', 3)], []);
  assert.ok(first.end > 2.5 && first.end <= second.start);
});
