// The page around the video: window title, a toast with the file name,
// window size and the state classes on <body> that the styles use.
import { session } from './session.js';
import { showNotice } from './messages.js';
import { isPictureInPicture } from '../lib/pip.js';

const NAME_TOAST_TIME = 3000;

// The file whose name was shown: a retry with another decoder loads the
// same file again.
let announced = null;

// The window size relative to the video (1 = one screen pixel per video
// pixel). Kept for the next video in this session.
let videoScale = 1;

// Fits the window to the video at the chosen scale, shrunk (keeping the
// aspect ratio) as far as the screen requires.
function resizeToVideo() {
  if (document.fullscreenElement || isPictureInPicture()) return;
  const { videoWidth, videoHeight } = session.media;
  if (!videoWidth || !videoHeight) return;
  const chromeHeight = window.outerHeight - window.innerHeight;
  const width = videoWidth * videoScale;
  const height = videoHeight * videoScale;
  const fit = Math.min(
    1,
    screen.availWidth / width,
    (screen.availHeight - chromeHeight) / height,
  );
  window.resizeTo(
    Math.round(width * fit),
    Math.round(height * fit + chromeHeight),
  );
}

// Only the installed app's own window can be resized, on a computer.
export const canResizeWindow = () =>
  !document.fullscreenElement &&
  matchMedia('(pointer: fine)').matches &&
  matchMedia(
    '(display-mode: standalone), (display-mode: window-controls-overlay), (display-mode: minimal-ui)',
  ).matches;

export const getVideoScale = () => videoScale;

// Sizes the window to the video at a scale (0.75, 1, 1.5, 2...).
export function setVideoScale(scale) {
  videoScale = scale;
  if (session.media) resizeToVideo();
}

function onLoadedMetadata() {
  const { file } = session;
  document.title = file.name;
  resizeToVideo();
  if (announced !== file) {
    announced = file;
    showNotice(file.name, NAME_TOAST_TIME);
  }
}

function onPlayStateChange() {
  if (!session.file) return;
  const { paused } = session.media;
  document.title = paused ? `Paused: ${session.file.name}` : session.file.name;
  document.body.classList.toggle('paused', paused);
}

// Watching along: the start screen makes way for someone else's video.
function onWatchingChange() {
  const { classList } = document.body;
  classList.toggle('watching', session.watching);
  if (session.watching) classList.remove('idle', 'paused');
}

export function setupPage() {
  session.on('watchingchange', onWatchingChange);
  session.on('loadedmetadata', onLoadedMetadata);
  session.on('play pause', onPlayStateChange);
  session.on('enginechange', () =>
    document.body.classList.toggle('webcodecs', session.usesWebCodecs),
  );
}
