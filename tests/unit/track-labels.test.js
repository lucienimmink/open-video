import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  audioTrackLabel,
  languageName,
  languageOf,
  subtitleFileLabel,
  videoTrackLabel,
} from '../../src/lib/track-labels.js';

test('languageOf gives the short code, or null', () => {
  assert.equal(languageOf('eng'), 'en');
  assert.equal(languageOf('dut'), 'nl');
  assert.equal(languageOf('en-US'), 'en');
  assert.equal(languageOf('und'), null);
  assert.equal(languageOf('xyz'), null);
  assert.equal(languageOf(''), null);
  assert.equal(languageOf(undefined), null);
});

test('languageName', () => {
  assert.equal(languageName('nld'), 'Dutch');
  assert.equal(languageName('pt-BR'), 'Brazilian Portuguese');
  assert.equal(languageName('und'), null);
});

test('audioTrackLabel', () => {
  assert.equal(
    audioTrackLabel({ language: 'eng', codec: 'ac3', channels: 6, number: 1 }),
    'English · AC-3 5.1',
  );
  assert.equal(
    audioTrackLabel({
      name: "Director's commentary",
      language: 'eng',
      codec: 'aac',
      channels: 2,
      disposition: { commentary: true },
      number: 2,
    }),
    "Director's commentary · Commentary · AAC Stereo",
  );
  assert.equal(
    audioTrackLabel({ language: 'und', codec: 'opus', channels: 1, number: 3 }),
    'Track 3 · Opus Mono',
  );
});

test('videoTrackLabel', () => {
  assert.equal(
    videoTrackLabel({ codec: 'hevc', width: 3840, height: 2160, number: 1 }),
    'Track 1 · H.265 · 3840×2160',
  );
});

test('subtitleFileLabel reads the language from the name', () => {
  assert.deepEqual(subtitleFileLabel('Movie.nl.srt', 'Movie.mp4'), {
    label: 'Dutch',
    language: 'nl',
  });
  assert.deepEqual(subtitleFileLabel('Movie.eng.forced.srt', 'Movie.mkv'), {
    label: 'English · Forced',
    language: 'en',
  });
  assert.deepEqual(subtitleFileLabel('Movie.en.sdh.vtt', 'Movie.mkv'), {
    label: 'English · SDH',
    language: 'en',
  });
  assert.deepEqual(subtitleFileLabel('Movie.srt', 'Movie.mp4'), {
    label: 'Subtitles',
    language: null,
  });
  assert.deepEqual(subtitleFileLabel('Movie.Fan edit.srt', 'Movie.mp4'), {
    label: 'Fan edit',
    language: null,
  });
  // Not named after the video: the name as it is.
  assert.deepEqual(subtitleFileLabel('other.srt', 'Movie.mp4'), {
    label: 'other',
    language: null,
  });
});
