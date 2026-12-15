// Subtitles are drawn by the app rather than the browser, so they can move
// out of the way of the controls, and follow the WebCodecs player's clock
// (the element's own clock is then about its stream, not the video).
import { subtitleOverlay } from './dom.js';
import { session } from './session.js';

const chosenTrack = () => session.subtitles[session.subtitleIndex]?.track;

function renderSubtitles() {
  const track = chosenTrack();
  const lines = [];
  if (session.file && session.subtitlesVisible && track?.cues) {
    const time = session.media.currentTime;
    for (const cue of track.cues) {
      if (cue.startTime <= time && time < cue.endTime)
        lines.push(cue.getCueAsHTML().textContent);
    }
  }
  subtitleOverlay.textContent = lines.join('\n');
  subtitleOverlay.hidden = !lines.length;
}

// Subtitles move up while the controls show.
export const liftSubtitles = lifted =>
  subtitleOverlay.classList.toggle('lifted', lifted);

function onSubtitlesChange() {
  // cuechange gives exact timing for native playback. Every track gets it,
  // and only the chosen one is drawn.
  for (const { track } of session.subtitles)
    track.oncuechange = renderSubtitles;
  renderSubtitles();
}

export function setupSubtitleOverlay() {
  session.on('load timeupdate seeked', renderSubtitles);
  session.on('subtitleschange', onSubtitlesChange);
}
