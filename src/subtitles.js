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
  clearSubtitles(video);
  const track = Object.assign(document.createElement('track'), {
    kind: 'subtitles',
    label: file.name.replace(/\.[^.]+$/, ''),
    src: URL.createObjectURL(new Blob([text], { type: 'text/vtt' })),
  });
  video.append(track);
  track.track.mode = 'showing';
}

// Returns the new state (true = showing), or null if there are no subtitles.
export function toggleSubtitles(video) {
  const [track] = video.textTracks;
  if (!track) return null;
  track.mode = track.mode === 'showing' ? 'hidden' : 'showing';
  return track.mode === 'showing';
}
