import './index.css';
import { ACCEPT } from './video-types.js';
import { SHARED_CACHE, SHARED_KEY } from './share-target.js';

const video = document.querySelector('video');
const errorBanner = document.querySelector('.error-banner');
const errorText = errorBanner.querySelector('.error-text');
const feedback = document.querySelector('.key-feedback');
const fileSelectElement = document.querySelector('input[type=file]');

fileSelectElement.accept = ACCEPT.join(',');

const SEEK_STEP = 5;
const VOLUME_STEP = 0.05;

let currentFile = null;
let currentUrl = null;
let feedbackAnimation = null;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function playFile(file) {
  if (!file) return;
  currentFile = file;
  errorBanner.classList.add('hidden');
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);
  video.src = currentUrl; // `autoplay` attribute starts playback
  video.controls = true;
}

video.addEventListener('loadedmetadata', () => {
  document.title = currentFile.name;
  const chromeHeight = window.outerHeight - window.innerHeight;
  window.resizeTo(
    Math.min(screen.availWidth, video.videoWidth),
    Math.min(screen.availHeight, video.videoHeight + chromeHeight),
  );
});
video.addEventListener('error', () => {
  if (!currentFile) return;
  errorText.textContent = `Error occurred while trying to play ${currentFile.name}`;
  errorBanner.classList.remove('hidden');
});
video.addEventListener('pause', () => {
  document.title = `Paused: ${currentFile.name}`;
});
video.addEventListener('play', () => {
  document.title = currentFile.name;
});

if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async ({ files }) => {
    if (files?.length) playFile(await files[0].getFile());
  });
}

// Web Share Target: the service worker stashed the shared file in a cache.
async function consumeSharedFile() {
  history.replaceState(null, '', '/');
  const cache = await caches.open(SHARED_CACHE);
  const response = await cache.match(SHARED_KEY);
  if (!response) return;
  await cache.delete(SHARED_KEY);
  const blob = await response.blob();
  const name = decodeURIComponent(
    response.headers.get('x-file-name') ?? 'Shared video',
  );
  playFile(new File([blob], name, { type: blob.type }));
}
if (new URLSearchParams(location.search).has('shared')) consumeSharedFile();

video.addEventListener('dragover', event => {
  event.preventDefault();
  video.classList.add('dropping');
});
video.addEventListener('dragleave', () => {
  video.classList.remove('dropping');
});
video.addEventListener('drop', event => {
  event.preventDefault();
  video.classList.remove('dropping');
  playFile(event.dataTransfer.files[0]);
});

fileSelectElement.addEventListener('change', () => {
  playFile(fileSelectElement.files[0]);
});

const keyActions = {
  ArrowLeft() {
    video.currentTime = Math.max(0, video.currentTime - SEEK_STEP);
    return '⏪';
  },
  ArrowRight() {
    video.currentTime = Math.min(
      video.duration || 0,
      video.currentTime + SEEK_STEP,
    );
    return '⏩';
  },
  ArrowUp() {
    video.volume = clamp(video.volume + VOLUME_STEP, 0, 1);
    return '🔊';
  },
  ArrowDown() {
    video.volume = clamp(video.volume - VOLUME_STEP, 0, 1);
    return '🔉';
  },
  ' '() {
    if (video.paused) {
      video.play().catch(() => {});
      return '▶️';
    }
    video.pause();
    return '⏸';
  },
};

window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const action = keyActions[event.key];
  if (!action) return;
  event.preventDefault();

  feedbackAnimation?.cancel();
  video.controls = false;
  feedback.textContent = action();

  feedbackAnimation = feedback.animate(
    { opacity: [1, 0] },
    { duration: 1000, fill: 'forwards', easing: 'ease-in' },
  );
  feedbackAnimation.onfinish = () => {
    video.controls = true;
  };
});
