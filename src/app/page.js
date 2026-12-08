// The page around the video: window title, window size and the state
// classes on <body> that the styles use.
import { session } from './session.js';
import { isPictureInPicture } from '../lib/pip.js';

// Fits the window to the video, as far as the screen allows.
function resizeToVideo() {
  if (document.fullscreenElement || isPictureInPicture()) return;
  const { videoWidth, videoHeight } = session.media;
  const chromeHeight = window.outerHeight - window.innerHeight;
  window.resizeTo(
    Math.min(screen.availWidth, videoWidth),
    Math.min(screen.availHeight, videoHeight + chromeHeight),
  );
}

function onLoadedMetadata() {
  document.title = session.file.name;
  resizeToVideo();
}

function onPlayStateChange() {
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
