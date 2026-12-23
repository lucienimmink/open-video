// What the user can do to the player, from the keyboard, the control bar or
// the media keys. Commands give their own feedback (on-screen display or a
// warning); those that return an icon name leave showing it to the caller.
import {
  controls,
  dialogs,
  osd,
  subtitleOverlay,
  upscaleCanvas,
  video,
} from './dom.js';
import { session } from './session.js';
import { flash, report, showWarning } from './messages.js';
import { toggleSubtitles as toggleSubtitleTrack } from './playback.js';
import { setVideoScale } from './page.js';
import {
  FIT_MODES,
  SPEEDS,
  SUBTITLE_SIZES,
  loadFitMode,
  loadSubtitleStyle,
  loadVolume,
  saveFitMode,
  saveSubtitleStyle,
  saveVolume,
  stepFrom,
} from './preferences.js';
import {
  clamp,
  formatPercent,
  formatSpeed,
  formatTime,
} from '../lib/format.js';
import { volumeIcon } from '../lib/icons.js';
import * as pip from '../lib/pip.js';
import * as screens from '../lib/screens.js';
import * as audioOutput from '../lib/audio-output.js';

// How far one key press (or wheel notch) seeks or changes the volume.
export const SEEK_STEP = 5;
export const VOLUME_STEP = 0.05;

export function togglePlay() {
  const { media } = session;
  if (media.paused) {
    media.play().catch(() => {});
    return 'play';
  }
  media.pause();
  return 'pause';
}

// Seeks and shows the new position.
export function seekBy(seconds) {
  if (session.isLive) {
    showWarning("Live streams can't be skipped through");
    return;
  }
  const { media } = session;
  const duration = media.duration || 0;
  const time = clamp(media.currentTime + seconds, 0, duration);
  media.currentTime = time;
  flash(
    seconds < 0 ? 'seek-backward' : 'seek-forward',
    `${formatTime(time)} / ${formatTime(duration)}`,
    duration ? time / duration : null,
  );
}

// Changes the volume and shows the new level. Rounded, so repeated steps
// don't drift (0.1 + 0.05 + ...).
export function changeVolume(step) {
  video.muted = false;
  video.volume = clamp(Math.round((video.volume + step) * 100) / 100, 0, 1);
  flash(volumeIcon(video.volume), formatPercent(video.volume), video.volume);
}

// Unmuting at volume 0 would stay silent, so it sets a usable volume.
export function toggleMute() {
  if (video.muted || video.volume === 0) {
    video.muted = false;
    if (video.volume === 0) video.volume = 0.5;
  } else {
    video.muted = true;
  }
}

// How the video fills the window. Applies to the WebCodecs stream and
// picture-in-picture too, since they show in the same element.
export function cycleFit() {
  const current = FIT_MODES.findIndex(m => m.fit === video.style.objectFit);
  setFit(FIT_MODES[(current + 1) % FIT_MODES.length].fit);
}

export function setFit(fit) {
  const mode = FIT_MODES.find(m => m.fit === fit);
  video.style.objectFit = mode.fit;
  saveFitMode(mode);
  session.emit('viewchange');
  flash(mode.icon, mode.label);
}

// Sizes the window to the video at a scale, and shows it (75%, 100%...).
export function sizeToVideo(scale) {
  setVideoScale(scale);
  flash('fit-contain', `Size ${formatPercent(scale)}`);
}

// Playback speed, from 0.25× to 3×; the pitch stays the same. Applies to
// both engines and carries over to the next video.
export function setSpeed(speed) {
  if (session.isLive) {
    showWarning('Live streams play at normal speed');
    return;
  }
  session.speed = speed;
  applySpeed();
  flash('speed', `Speed ${formatSpeed(speed)}`);
}

export const changeSpeed = direction =>
  setSpeed(stepFrom(SPEEDS, session.speed, direction));

// Gives what plays the session's speed. The element starts each new source
// at its default rate, so that is set too.
export function applySpeed() {
  video.defaultPlaybackRate = session.speed;
  session.media.playbackRate = session.speed;
}

export function toggleSubtitles() {
  const visible = toggleSubtitleTrack();
  if (visible === null) {
    showWarning('No subtitles: drop a .srt or .vtt file on the video');
    return;
  }
  return visible ? 'subtitles' : 'subtitles-off';
}

// Subtitle size and background, remembered between visits.
export let subtitleStyle = loadSubtitleStyle();

function setSubtitleStyle(style) {
  subtitleStyle = { ...subtitleStyle, ...style };
  saveSubtitleStyle(subtitleStyle);
  session.emit('subtitleschange');
}

export function setSubtitleSize(size) {
  setSubtitleStyle({ size });
  flash('subtitles', `Subtitle size ${formatPercent(size)}`);
}

export const changeSubtitleSize = direction =>
  setSubtitleSize(stepFrom(SUBTITLE_SIZES, subtitleStyle.size, direction));

export function toggleSubtitleBackground() {
  setSubtitleStyle({ background: !subtitleStyle.background });
  flash(
    'subtitles',
    subtitleStyle.background ? 'Subtitle background' : 'No subtitle background',
  );
}

// --- Picture-in-picture, screens and audio output ------------------------

let pipOptions = null;

export function enterPictureInPicture() {
  report(pip.enterPictureInPicture(pipOptions));
}

export function togglePictureInPicture() {
  if (!pip.pictureInPictureSupported)
    showWarning("This browser doesn't support picture-in-picture");
  else report(pip.togglePictureInPicture(pipOptions));
}

export function toggleFullscreen() {
  report(screens.toggleFullscreen());
}

export function chooseScreen() {
  if (!screens.screensSupported)
    showWarning("This browser can't choose a screen; press F for fullscreen");
  else report(screens.chooseScreen(dialogs.screen));
}

export function chooseAudioOutput() {
  if (!audioOutput.audioOutputSupported)
    showWarning("This browser can't choose an audio output");
  else report(audioOutput.chooseAudioOutput(video, dialogs.audio));
}

// --- Setup -----------------------------------------------------------------

// The picture-in-picture window takes the video with its overlays, and
// passes keyboard, pointer and wheel input to the given handlers.
export function setupCommands({ onKeydown, onPointerMove, onWheel }) {
  pipOptions = {
    video,
    extras: [upscaleCanvas, subtitleOverlay, controls.root, osd],
    onKeydown,
    onPointerMove,
    onWheel,
    onMove: () => session.emit('viewchange'),
  };
  restoreSettings();
}

// Volume, fit and audio output carry over between videos and visits.
function restoreSettings() {
  const { volume, muted } = loadVolume();
  if (volume !== null) video.volume = clamp(volume, 0, 1);
  video.muted = muted;
  video.preservesPitch = true; // the default, but speed relies on it
  video.addEventListener('volumechange', () => saveVolume(video));
  video.style.objectFit = loadFitMode().fit;
  audioOutput.restoreAudioOutput(video);
}
