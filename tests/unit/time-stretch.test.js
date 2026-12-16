import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TimeStretcher } from '../../src/webcodecs/time-stretch.js';

const SAMPLE_RATE = 48000;

const sine = (frequency, seconds) =>
  Float32Array.from(
    { length: Math.round(seconds * SAMPLE_RATE) },
    (_, n) => 0.5 * Math.sin((2 * Math.PI * frequency * n) / SAMPLE_RATE),
  );

// Pushes the input in chunks of decoder-like sizes, as the player does.
function stretch(input, rate, chunk = 1152) {
  const stretcher = new TimeStretcher(2, SAMPLE_RATE, rate);
  const output = [];
  for (let i = 0; i < input.length; i += chunk) {
    const part = input.subarray(i, i + chunk);
    const [left, right] = stretcher.push([part, part]);
    assert.equal(left.length, right.length);
    output.push(...left);
  }
  return Float32Array.from(output);
}

// Frequency from upward zero crossings, away from the edges.
function frequency(samples) {
  const middle = samples.subarray(
    Math.floor(samples.length * 0.2),
    Math.floor(samples.length * 0.8),
  );
  let crossings = 0;
  for (let i = 1; i < middle.length; i++)
    if (middle[i - 1] < 0 && middle[i] >= 0) crossings++;
  return (crossings * SAMPLE_RATE) / middle.length;
}

test('rate 1 passes audio through unchanged', () => {
  const input = sine(440, 0.5);
  const stretcher = new TimeStretcher(1, SAMPLE_RATE, 1);
  assert.equal(stretcher.push([input])[0], input);
});

for (const rate of [0.25, 0.5, 1.5, 2, 3]) {
  test(`rate ${rate}: duration changes, pitch doesn't`, () => {
    const input = sine(440, 2);
    const output = stretch(input, rate);
    // A frame or so of input (about 50 ms) is held back for the next push.
    const expected = input.length / rate;
    assert.ok(
      Math.abs(output.length - expected) < (0.06 * SAMPLE_RATE) / rate,
      `${output.length} samples, expected about ${expected}`,
    );
    assert.ok(Math.abs(frequency(output) - 440) < 10, `${frequency(output)}`);
  });
}

test('no clicks: the output stays as loud as a steady input', () => {
  const output = stretch(sine(440, 2), 1.5);
  const middle = output.subarray(SAMPLE_RATE * 0.2, SAMPLE_RATE * 1);
  let peak = 0;
  for (const sample of middle) peak = Math.max(peak, Math.abs(sample));
  assert.ok(peak < 0.55 && peak > 0.45, `peak ${peak}`);
});
