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
  loadDebug,
  loadFitMode,
  loadVolume,
  saveDebug,
  saveFitMode,
  saveVolume,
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
