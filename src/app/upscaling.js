// How a video is enlarged when it shows bigger than it is.
//
// Standard leaves the <video> element alone. The browser scales it, or the
// graphics driver does (NVIDIA RTX Video Super Resolution and the like). A
// page can't detect or turn on driver upscaling, only stay out of its way.
//
// Enhanced draws each frame on a canvas over the element, with a sharper
// scaler (../lib/upscaler.js). The element keeps playing below, so it shows
// again whenever the canvas has nothing to add.
import { upscaleCanvas as canvas, video } from './dom.js';
import { session } from './session.js';
import { flash, report, showWarning } from './messages.js';
import {
  UPSCALING_MODES,
  loadUpscaling,
  saveUpscaling,
} from './preferences.js';
import { videoLayout } from '../lib/video-layout.js';

// Below this, enlarging is not visible.
const MIN_SCALE = 1.01;
// The GPU can't keep up when it is still busy with the previous frame for
// more than half of this many frames.
const CHECK_FRAMES = 60;

const supported = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

let mode = loadUpscaling();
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
  if (mode !== 'enhanced') return 'Browser or GPU driver';
  return idleReason ? `Browser (${idleReason})` : 'Enhanced (FSR 1)';
}

export async function setUpscaling(value) {
  mode = value;
  if (mode === 'enhanced' && !(await start())) {
    if (mode !== 'enhanced') return; // changed while loading
    mode = 'standard';
    showWarning(
      'Enhanced upscaling needs a graphics card this browser can use',
    );
    return;
  }
  if (mode !== value) return;
  if (mode !== 'enhanced') stop();
  saveUpscaling(mode);
  flash('upscale', UPSCALING_MODES.find(m => m.mode === mode).label);
}

// Resolves whether enhanced upscaling works here.
async function start() {
  if (!supported) return false;
  const { Upscaler } = await import('../lib/upscaler.js');
  if (mode !== 'enhanced') return false;
  upscaler ??= Upscaler.create(canvas);
  if (!upscaler) return false;
  framesChecked = framesBusy = 0;
  video.cancelVideoFrameCallback(frameRequest);
  frameRequest = video.requestVideoFrameCallback(onFrame);
  observeSize();
  draw();
  return true;
}

function stop() {
  if (supported) video.cancelVideoFrameCallback(frameRequest);
  resizeObserver?.disconnect();
  canvas.hidden = true;
}

function onFrame() {
  frameRequest = video.requestVideoFrameCallback(onFrame);
  if (!canvas.hidden && upscaler && isTooSlow()) {
    // Not saved: it may keep up with other videos, or on the next visit.
    mode = 'standard';
    stop();
    showWarning('Enhanced upscaling is too slow on this device: turned off');
    return;
  }
  draw();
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
  if (mode !== 'enhanced') return;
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
  if (!idleReason) upscaler.draw(video, layout);
}

function whyIdle(layout) {
  if (!upscaler) return 'no graphics card';
  if (!layout || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)
    return 'no video yet';
  if (layout.scale < MIN_SCALE) return 'not enlarged';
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
  if (mode !== 'enhanced' || !upscaler) return;
  observeSize();
  draw();
}

export function setupUpscaling() {
  session.on('viewchange', onViewChange);
  // Another source: the canvas would keep the last frame of the old one.
  video.addEventListener('loadstart', () => {
    hdr = null;
    canvas.hidden = true;
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); // so it can be restored
    upscaler = null;
    canvas.hidden = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (mode === 'enhanced') report(start());
  });
  // Without a graphics card (anymore), it's standard for this visit.
  if (mode === 'enhanced')
    report(
      start().then(works => {
        if (!works) mode = 'standard';
      }),
    );
}
