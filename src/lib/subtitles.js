// Subtitles from .vtt or .srt files, each added as a <track> on the video.
// They load in 'hidden' mode: the cues are there, but the browser doesn't
// draw them; the app draws the chosen one itself.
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

// Adds a subtitle file; resolves with its TextTrack.
export async function addSubtitles(video, file, { label, language } = {}) {
  let text = (await file.text()).replace(/^﻿/, '');
  if (!text.startsWith('WEBVTT')) text = srtToVtt(text);
  const element = Object.assign(document.createElement('track'), {
    kind: 'subtitles',
    label: label ?? file.name.replace(/\.[^.]+$/, ''),
    srclang: language ?? '',
    src: URL.createObjectURL(new Blob([text], { type: 'text/vtt' })),
  });
  video.append(element);
  element.track.mode = 'hidden';
  return element.track;
}
