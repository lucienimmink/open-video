import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  formatBitrate,
  formatBytes,
  formatCodec,
  formatPercent,
  formatTime,
  formatMoment,
} from '../../src/lib/format.js';

test('clamp', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
});

test('formatTime', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(9.9), '0:09');
  assert.equal(formatTime(75), '1:15');
  assert.equal(formatTime(3599), '59:59');
  assert.equal(formatTime(3725), '1:02:05');
  assert.equal(formatTime(36000), '10:00:00');
});

test('formatBitrate', () => {
  assert.equal(formatBitrate(0), '–');
  assert.equal(formatBitrate(undefined), '–');
  assert.equal(formatBitrate(128_000), '128 kbit/s');
  assert.equal(formatBitrate(4_500_000), '4.50 Mbit/s');
});

test('formatBytes', () => {
  assert.equal(formatBytes(1_300_000), '1.3 MB');
  assert.equal(formatBytes(2_500_000_000), '2.50 GB');
});

test('formatCodec', () => {
  assert.equal(formatCodec('avc1.64001f'), 'H.264 (avc1.64001f)');
  assert.equal(formatCodec('ec-3'), 'Dolby Digital Plus (ec-3)');
  assert.equal(formatCodec('mp4a.40.2'), 'AAC (mp4a.40.2)');
  assert.equal(formatCodec('opus'), 'Opus');
  assert.equal(formatCodec('pcm-s16'), 'pcm-s16');
  assert.equal(formatCodec(null), 'Unknown');
});

test('formatPercent', () => {
  assert.equal(formatPercent(0), '0%');
  assert.equal(formatPercent(0.95), '95%');
  assert.equal(formatPercent(1), '100%');
});

test('formatMoment: in a time zone, which it names', () => {
  const date = new Date('2026-12-23T20:05:00Z');
  const inAmsterdam = formatMoment(date, 'en-GB', 'Europe/Amsterdam');
  assert.match(inAmsterdam, /^23 Dec 2026, 21:05 (CET|GMT\+1)$/);
  assert.match(formatMoment(date, 'en-GB', 'UTC'), /20:05 UTC$/);
});
