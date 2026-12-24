// Subtitles from .vtt or .srt files, added as a <track> on the video.
const srtToVtt = text =>
  `WEBVTT\n\n${text
    .replace(/\r\n?/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`;

export function clearSubtitles(video) {
  for (const track of video.querySelectorAll('track')) {
    URL.revokeObjectURL(track.src);
    track.remove();
  }
}

export async function addSubtitles(video, file) {
  let text = (await file.text()).replace(/^﻿/, '');
  if (!text.startsWith('WEBVTT')) text = srtToVtt(text);
  addTrack(video, file.name.replace(/\.[^.]+$/, ''), text);
}

// Starts with no subtitles, for ones that are still being made.
export function startSubtitles(video, label) {
  const element = addTrack(video, label, 'WEBVTT\n\n');
  // Cues added before the empty file has loaded would be lost.
  const loaded = new Promise(resolve => {
    element.addEventListener('load', resolve, { once: true });
  });
  return {
    async add(cues) {
      await loaded;
      for (const { start, end, text } of cues)
        element.track.addCue(new VTTCue(start, end, escapeCue(text)));
    },
    // Whether they are still the video's subtitles.
    isShown: () => element.isConnected,
  };
}

const escapeCue = text =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function addTrack(video, label, text) {
  clearSubtitles(video);
  const track = Object.assign(document.createElement('track'), {
    kind: 'subtitles',
    label,
    src: URL.createObjectURL(new Blob([text], { type: 'text/vtt' })),
  });
  video.append(track);
  // 'hidden' loads the cues without the browser drawing them; the app
  // draws them itself.
  track.track.mode = 'hidden';
  return track;
}
