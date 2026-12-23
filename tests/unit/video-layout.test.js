import { test } from 'node:test';
import assert from 'node:assert/strict';
import { videoLayout } from '../../src/lib/video-layout.js';

// A 16:9 video in a square window.
const square = {
  videoWidth: 320,
  videoHeight: 180,
  boxWidth: 640,
  boxHeight: 640,
};

test('contain: the whole video, with bars', () => {
  assert.deepEqual(videoLayout({ ...square, fit: 'contain' }), {
    width: 640,
    height: 640,
    scale: 2,
    rect: { x: 0, y: 140, width: 640, height: 360 },
  });
});

test('cover: fills the window, cropping evenly on both sides', () => {
  const { rect } = videoLayout({ ...square, fit: 'cover' });
  assert.deepEqual(rect, { x: -249, y: 0, width: 1138, height: 640 });
});

test('fill: stretched to the window', () => {
  const { rect, scale } = videoLayout({ ...square, fit: 'fill' });
  assert.deepEqual(rect, { x: 0, y: 0, width: 640, height: 640 });
  assert.equal(scale, 640 / 180);
});

test('counts screen pixels, not CSS pixels', () => {
  const layout = videoLayout({
    ...square,
    boxWidth: 320,
    boxHeight: 180,
    pixelRatio: 2,
  });
  assert.equal(layout.width, 640);
  assert.equal(layout.scale, 2);
});

test('nothing to lay out without a video or a window', () => {
  assert.equal(videoLayout({ ...square, videoWidth: 0 }), null);
  assert.equal(videoLayout({ ...square, boxHeight: 0 }), null);
});
