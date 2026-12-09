import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCEPT,
  ACCEPT_WITH_SUBTITLES,
  extensionOf,
  isSubtitle,
  isVideo,
} from '../../src/shared/video-types.js';

test('extensionOf', () => {
  assert.equal(extensionOf('movie.MP4'), '.mp4');
  assert.equal(extensionOf('my.holiday.mkv'), '.mkv');
  assert.equal(extensionOf('README'), '');
});

test('isVideo', () => {
  for (const name of ['a.mp4', 'a.webm', 'a.mkv', 'a.MOV', 'a.ts', 'a.m2ts'])
    assert.ok(isVideo(name), name);
  for (const name of ['a.srt', 'a.vtt', 'a.txt', 'a'])
    assert.ok(!isVideo(name), name);
});

test('isSubtitle', () => {
  assert.ok(isSubtitle('a.srt'));
  assert.ok(isSubtitle('a.VTT'));
  assert.ok(!isSubtitle('a.mp4'));
});

test('accept lists hold MIME types and extensions', () => {
  assert.ok(ACCEPT.includes('video/mp4'));
  assert.ok(ACCEPT.includes('.mkv'));
  assert.ok(!ACCEPT.includes('.srt'));
  assert.ok(ACCEPT_WITH_SUBTITLES.includes('.srt'));
  assert.ok(ACCEPT_WITH_SUBTITLES.includes('text/vtt'));
});
