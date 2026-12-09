import { test } from 'node:test';
import assert from 'node:assert/strict';
import { volumeIcon } from '../../src/lib/icons.js';

test('volumeIcon', () => {
  assert.equal(volumeIcon(0), 'volume-muted');
  assert.equal(volumeIcon(0.01), 'volume-low');
  assert.equal(volumeIcon(0.49), 'volume-low');
  assert.equal(volumeIcon(0.5), 'volume-high');
  assert.equal(volumeIcon(1), 'volume-high');
});
