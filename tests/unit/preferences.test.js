import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

// The browser globals the module uses.
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
};
globalThis.location = { search: '' };

const {
  FIT_MODES,
  SPEEDS,
  loadDebug,
  loadFitMode,
  loadSubtitleStyle,
  loadUpscaling,
  loadVolume,
  saveDebug,
  saveFitMode,
  saveSubtitleStyle,
  saveUpscaling,
  saveVolume,
  stepFrom,
} = await import('../../src/app/preferences.js');

beforeEach(() => {
  storage.clear();
  location.search = '';
});

test('volume: nothing stored', () => {
  assert.deepEqual(loadVolume(), { volume: null, muted: false });
});

test('volume: stored', () => {
  saveVolume({ volume: 0.35, muted: true });
  assert.deepEqual(loadVolume(), { volume: 0.35, muted: true });
});

test('fit: cover by default, then what was saved', () => {
  assert.equal(loadFitMode().fit, 'cover');
  saveFitMode(FIT_MODES[2]);
  assert.equal(loadFitMode(), FIT_MODES[2]);
});

test('fit: an unknown stored value falls back to cover', () => {
  storage.set('object-fit', 'scale-down');
  assert.equal(loadFitMode().fit, 'cover');
});

test('upscaling: standard by default, then what was saved', () => {
  assert.equal(loadUpscaling(), 'standard');
  saveUpscaling('enhanced');
  assert.equal(loadUpscaling(), 'enhanced');
  saveUpscaling('neural');
  assert.equal(loadUpscaling(), 'neural');
  storage.set('upscaling', 'unknown');
  assert.equal(loadUpscaling(), 'standard');
});

test('debug: off by default, remembered when saved', () => {
  assert.equal(loadDebug(), false);
  saveDebug(true);
  assert.equal(loadDebug(), true);
});

test('debug: ?debug turns it on and ?debug=0 off, remembered', () => {
  location.search = '?debug';
  assert.equal(loadDebug(), true);
  location.search = '';
  assert.equal(loadDebug(), true);
  location.search = '?debug=0';
  assert.equal(loadDebug(), false);
  location.search = '';
  assert.equal(loadDebug(), false);
});

test('stepFrom: next step either way, stopping at the ends', () => {
  assert.equal(stepFrom(SPEEDS, 1, 1), 1.25);
  assert.equal(stepFrom(SPEEDS, 1, -1), 0.75);
  assert.equal(stepFrom(SPEEDS, 3, 1), 3);
  assert.equal(stepFrom(SPEEDS, 0.25, -1), 0.25);
  assert.equal(stepFrom(SPEEDS, 1.1, 1), 1.25);
  assert.equal(stepFrom(SPEEDS, 1.1, -1), 1);
});

test('subtitle style: normal size, no background, then what was saved', () => {
  assert.deepEqual(loadSubtitleStyle(), { size: 1, background: false });
  saveSubtitleStyle({ size: 1.5, background: true });
  assert.deepEqual(loadSubtitleStyle(), { size: 1.5, background: true });
  localStorage.setItem('subtitle-size', '7');
  assert.equal(loadSubtitleStyle().size, 1);
});
