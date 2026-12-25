// How a video is enlarged when it shows bigger than it is.
//
// Standard leaves the <video> element alone. The browser scales it, or the
// graphics driver does (NVIDIA RTX Video Super Resolution and the like). A
// page can't detect or turn on driver upscaling, only stay out of its way.
//
// Enhanced draws each frame on a canvas over the element, with a sharper
// scaler (../lib/upscaler.js). Neural does too, but first doubles the frame
// with a neural network (../lib/neural/network.js). The element keeps playing below, so it shows
// again whenever the canvas has nothing to add.
import { upscaleCanvas as canvas, video } from './dom.js';
import { session } from './session.js';
import { flash, report, showWarning } from './messages.js';
import {
  UPSCALING_MODES,
  loadUpscaling,
  saveUpscaling,
} from './preferences.js';
import { isStream } from '../lib/streams.js';
import { videoLayout } from '../lib/video-layout.js';
import weightsUrl from '../lib/neural/cnn-s.bin?url';

// Below this, enlarging is not visible.
const MIN_SCALE = 1.01;
// The GPU can't keep up when it is still busy with the previous frame for
// more than half of this many frames.
const CHECK_FRAMES = 60;

// Larger videos would need too much time, and over 300 MB of textures.
const MAX_NEURAL_PIXELS = 1920 * 1088;

export const upscalingSupported =
  'requestVideoFrameCallback' in HTMLVideoElement.prototype;

let mode = loadUpscaling();
// What was asked for last: `mode` falls back when that doesn't work here.
let requested = mode;
let upscaler = null;
let frameRequest = 0;
let resizeObserver = null;
let framesChecked = 0;
let framesBusy = 0;
// Whether the video is HDR; null until its first frame is there.
let hdr = null;
// Why the canvas isn't used, or null while it is. For the debug info.
let idleReason = 'no video yet';

export const getUpscaling = () => mode;

export function describeUpscaling() {
  if (mode === 'standard') return 'Browser or GPU driver';
  if (idleReason) return `Browser (${idleReason})`;
  if (usesNetwork()) return 'Neural (WebSR cnn-s)';
  return `Enhanced (FSR 1)${mode === 'neural' ? ', too large for neural' : ''}`;
}

// Goes on from what was asked for, so a mode that doesn't work is passed.
export function cycleUpscaling() {
  const current = UPSCALING_MODES.findIndex(m => m.mode === requested);
  return setUpscaling(
    UPSCALING_MODES[(current + 1) % UPSCALING_MODES.length].mode,
  );
}

export async function setUpscaling(value) {
  requested = value;
  mode = value;
  session.emit('settingschange');
  if (mode === 'standard') stop();
  else {
    const works = await start();
    if (!works) return; // changed while loading
    if (works !== value) {
      showWarning(
        works === 'standard'
          ? 'This upscaling needs a graphics card this browser can use'
          : 'Neural upscaling is not available here: using Enhanced',
      );
      return;
    }
  }
  saveUpscaling(mode);
  flash('upscale', UPSCALING_MODES.find(m => m.mode === mode).label);
}

// Starts the chosen mode, or the best one below it that works here. Resolves
// to the mode that started, or null if another was chosen in the meantime.
async function start() {
  const wanted = mode;
  const works = await load(wanted);
  if (mode !== wanted) return null;
  mode = works;
  session.emit('settingschange');
  if (mode === 'standard') {
    stop();
    return mode;
  }
  if (mode !== 'neural') upscaler.releaseNetwork();
  framesChecked = framesBusy = 0;
  video.cancelVideoFrameCallback(frameRequest);
  frameRequest = video.requestVideoFrameCallback(onFrame);
  observeSize();
  draw();
  return mode;
}

// Loads what a mode needs. Resolves to the mode that works.
async function load(wanted) {
  if (!upscalingSupported) return 'standard';
  const { Upscaler } = await import('../lib/upscaler.js');
  upscaler ??= Upscaler.create(canvas);
  if (!upscaler) return 'standard';
  if (wanted !== 'neural') return wanted;
  try {
    const [{ NeuralNetwork }, weights] = await Promise.all([
      import('../lib/neural/network.js'),
      fetchWeights(),
    ]);
    // Without an upscaler the context was lost: it starts again later.
    return !upscaler || upscaler.setNetwork(NeuralNetwork, weights)
      ? 'neural'
      : 'enhanced';
  } catch {
    return 'enhanced';
  }
}

async function fetchWeights() {
  const response = await fetch(weightsUrl);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}

function stop() {
  if (upscalingSupported) video.cancelVideoFrameCallback(frameRequest);
  resizeObserver?.disconnect();
  canvas.hidden = true;
  upscaler?.releaseNetwork();
}

const usesNetwork = () =>
  mode === 'neural' &&
  Boolean(upscaler?.hasNetwork) &&
  video.videoWidth * video.videoHeight <= MAX_NEURAL_PIXELS;

function onFrame() {
  frameRequest = video.requestVideoFrameCallback(onFrame);
  if (!canvas.hidden && upscaler && isTooSlow()) stepDown();
  draw();
}

// Not saved: the next video, or the next visit, may do better.
function stepDown() {
  if (usesNetwork()) {
    mode = 'enhanced';
    upscaler.releaseNetwork();
    showWarning('Neural upscaling is too slow on this device: using Enhanced');
  } else {
    mode = 'standard';
    stop();
    showWarning('Enhanced upscaling is too slow on this device: turned off');
  }
  session.emit('settingschange');
}

function isTooSlow() {
  framesChecked++;
  if (upscaler.busy) framesBusy++;
  if (framesChecked < CHECK_FRAMES) return false;
  const tooSlow = framesBusy > CHECK_FRAMES / 2;
  framesChecked = framesBusy = 0;
  return tooSlow;
}

// Shows the current frame on the canvas, or hides the canvas when the
// element itself does as well or better.
function draw() {
  if (mode === 'standard') return;
  const layout = videoLayout({
    videoWidth: video.videoWidth,
    videoHeight: video.videoHeight,
    boxWidth: video.clientWidth,
    boxHeight: video.clientHeight,
    pixelRatio: video.ownerDocument.defaultView?.devicePixelRatio,
    fit: video.style.objectFit,
  });
  idleReason = whyIdle(layout);
  canvas.hidden = idleReason !== null;
  if (!idleReason) upscaler.draw(video, layout, { neural: usesNetwork() });
}

function whyIdle(layout) {
  if (!upscaler) return 'no graphics card';
  if (!layout || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)
    return 'no video yet';
  if (layout.scale < MIN_SCALE) return 'not enlarged';
  // The browser doesn't let the page read these.
  if (isStream(session.file) && !session.usesWebCodecs && !video.crossOrigin)
    return 'video from another site';
  hdr ??= isHdr();
  // The canvas is SDR: the element shows HDR better.
  return hdr ? 'HDR video' : null;
}

function isHdr() {
  if (!('VideoFrame' in window)) return false;
  try {
    const frame = new VideoFrame(video);
    const { transfer } = frame.colorSpace;
    frame.close();
    return transfer === 'pq' || transfer === 'hlg';
  } catch {
    return false;
  }
}

// Redraws a paused video when its size changes. The observer belongs to the
// window the video is in, which changes with picture-in-picture.
function observeSize() {
  resizeObserver?.disconnect();
  const view = video.ownerDocument.defaultView ?? window;
  resizeObserver = new view.ResizeObserver(draw);
  resizeObserver.observe(video);
}

function onViewChange() {
  if (mode === 'standard' || !upscaler) return;
  observeSize();
  draw();
}

export function setupUpscaling() {
  session.on('viewchange', onViewChange);
  // Another source: the canvas would keep the last frame of the old one.
  video.addEventListener('loadstart', () => {
    hdr = null;
    canvas.hidden = true;
    upscaler?.resetSource();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); // so it can be restored
    upscaler = null;
    canvas.hidden = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (mode !== 'standard') report(start());
  });
  // Without a graphics card (anymore), it's standard for this visit.
  if (mode !== 'standard') report(start());
}
