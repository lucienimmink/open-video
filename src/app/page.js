// The page around the video: window title, window size and the state
// classes on <body> that the styles use.
import { session } from './session.js';
import { isPictureInPicture } from '../lib/pip.js';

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

export const getVideoScale = () => videoScale;

// Sizes the window to the video at a scale (0.75, 1, 1.5, 2...).
export function setVideoScale(scale) {
  videoScale = scale;
  if (session.media) resizeToVideo();
}

function onLoadedMetadata() {
  document.title = session.file.name;
  resizeToVideo();
}

function onPlayStateChange() {
  if (!session.file) return;
  const { paused } = session.media;
  document.title = paused ? `Paused: ${session.file.name}` : session.file.name;
  document.body.classList.toggle('paused', paused);
}

export function setupPage() {
  session.on('loadedmetadata', onLoadedMetadata);
  session.on('play pause', onPlayStateChange);
  session.on('enginechange', () =>
    document.body.classList.toggle('webcodecs', session.usesWebCodecs),
  );
}
