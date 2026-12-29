import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchSubtitle } from '../../src/lib/subtitle-match.js';

const match = (video, names, languages = ['nl-NL', 'nl', 'en']) =>
  matchSubtitle(
    video,
    names.map(name => ({ name })),
    languages,
  )?.name;

test('matches the name, with or without a language', () => {
  assert.equal(match('Film.mkv', ['Other.srt', 'Film.srt']), 'Film.srt');
  assert.equal(match('Film.mkv', ['Film.fr.srt']), 'Film.fr.srt');
  assert.equal(match('Film.mkv', ['Film 2.srt', 'Films.nl.srt']), undefined);
  assert.equal(match('A.B.2024.mkv', ['A.B.2024.nl.vtt']), 'A.B.2024.nl.vtt');
});

test('ignores case and the form of accents', () => {
  assert.equal(match('Film.MKV', ['film.NL.srt']), 'film.NL.srt');
  assert.equal(match('Caf\u00e9.mp4', ['Cafe\u0301.srt']), 'Cafe\u0301.srt');
});

test('prefers the first language, then none, then the others', () => {
  const names = ['Film.de.srt', 'Film.en.srt', 'Film.srt', 'Film.nl.srt'];
  assert.equal(match('Film.mkv', names), 'Film.nl.srt');
  assert.equal(match('Film.mkv', names.slice(0, 3)), 'Film.srt');
  assert.equal(match('Film.mkv', names.slice(0, 2)), 'Film.en.srt');
  assert.equal(match('Film.mkv', names, []), 'Film.srt');
});

test('knows regions and three-letter codes, and puts forced ones last', () => {
  assert.equal(match('F.mkv', ['F.srt', 'F.dut.srt']), 'F.dut.srt');
  assert.equal(match('F.mkv', ['F.srt', 'F.nl_BE.srt']), 'F.nl_BE.srt');
  assert.equal(match('F.mkv', ['F.nl.forced.srt', 'F.nl.srt']), 'F.nl.srt');
});
