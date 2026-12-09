import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moved, shuffled } from '../../src/lib/playlist-order.js';

test('moved moves an item down or up', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moved(list, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moved(list, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moved(list, 1, 1), list);
  assert.deepEqual(list, ['a', 'b', 'c', 'd'], 'leaves the list alone');
});

test('shuffled keeps every item, with the given one first', () => {
  const list = ['a', 'b', 'c', 'd', 'e'];
  for (let run = 0; run < 20; run++) {
    const result = shuffled(list, 'c');
    assert.equal(result[0], 'c');
    assert.deepEqual([...result].sort(), list);
  }
});

test('shuffled uses the random source', () => {
  // Always picking index 0 rotates the rest by one.
  assert.deepEqual(
    shuffled(['a', 'b', 'c', 'd'], 'a', () => 0),
    ['a', 'c', 'd', 'b'],
  );
  assert.deepEqual(
    shuffled(['a', 'b'], 'x', () => 0),
    ['b', 'a'],
  );
});
