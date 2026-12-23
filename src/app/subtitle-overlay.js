// Subtitles are drawn by the app rather than the browser, so they can move
// out of the way of the controls, and follow the WebCodecs player's clock
// (the element's own clock is then about its stream, not the video).
import { subtitleOverlay, video } from './dom.js';
import { session } from './session.js';
import { subtitleStyle } from './commands.js';

// The text sits in a span, so a background follows each line rather than
// filling the overlay's width.
const text = document.createElement('span');
text.className = 'subtitle-text';

function renderSubtitles() {
  const subtitle = session.watching
    ? (session.remote?.subtitle ?? '')
    : currentSubtitle();
  text.textContent = session.subtitlesVisible ? subtitle : '';
  subtitleOverlay.hidden = !text.textContent;
  if (subtitle === session.subtitle) return;
  session.subtitle = subtitle;
  session.emit('subtitle');
}

function currentSubtitle() {
  const track = video.textTracks[0];
  if (!session.file || !track?.cues) return '';
  const time = session.media.currentTime;
  return [...track.cues]
    .filter(cue => cue.startTime <= time && time < cue.endTime)
    .map(cue => cue.getCueAsHTML().textContent)
    .join('\n');
}

// Subtitles move up while the controls show.
export const liftSubtitles = lifted =>
  subtitleOverlay.classList.toggle('lifted', lifted);

function onSubtitlesChange() {
  // cuechange gives exact timing for native playback.
  const track = video.textTracks[0];
  if (track) track.oncuechange = renderSubtitles;
  applyStyle();
  renderSubtitles();
}

function applyStyle() {
  const { size, background } = subtitleStyle;
  subtitleOverlay.style.setProperty('--subtitle-scale', String(size));
  subtitleOverlay.classList.toggle('boxed', background);
}

export function setupSubtitleOverlay() {
  subtitleOverlay.append(text);
  applyStyle();
  session.on('load timeupdate seeked remotechange', renderSubtitles);
  session.on('subtitleschange', onSubtitlesChange);
}
