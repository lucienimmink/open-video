// Debug info: technical notices and a panel with details about the playing
// video. Turned on with ?debug in the URL or Shift+D, and remembered.
import { stats as panel, video } from './dom.js';
import { session } from './session.js';
import { showInfo } from './messages.js';
import { describeUpscaling } from './upscaling.js';
import { loadDebug, saveDebug } from './preferences.js';
import {
  formatBitrate,
  formatBytes,
  formatPercent,
  formatTime,
} from '../lib/format.js';
import { isStream } from '../lib/streams.js';
import { loadWebCodecs, webCodecsSupported } from '../webcodecs/index.js';

const REFRESH_INTERVAL = 500;

let enabled = false;
// What the demuxer found in the file (codecs, bitrates, ...), if available.
let fileInfo = null;

async function loadFileInfo(file) {
  fileInfo = null;
  if (!enabled || !webCodecsSupported) return;
  const { describeFile } = await loadWebCodecs();
  const info = await describeFile(file);
  if (session.isCurrent(file)) fileInfo = info;
}

function renderStats() {
  const visible =
    enabled && session.file && !document.body.classList.contains('idle');
  panel.hidden = !visible;
  if (!visible) return;
  const rows = [
    ...fileRows(),
    ...engineRows(),
    ...trackRows(),
    ...playbackRows(),
  ];
  panel.querySelector('dl').replaceChildren(
    ...rows.flatMap(([term, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

function fileRows() {
  const { file } = session;
  const rows = isStream(file)
    ? [['Stream', file.name]]
    : [['File', `${file.name} (${formatBytes(file.size)})`]];
  if (fileInfo) rows.push(['Container', fileInfo.container]);
  return rows;
}

function engineRows() {
  if (!session.usesWebCodecs) return [['Engine', 'Browser <video>']];
  const { decoders } = session.media;
  return [
    ['Engine', 'WebCodecs player'],
    ['Video decoder', decoders.video],
    ['Audio decoder', decoders.audio],
  ];
}

function trackRows() {
  const { media } = session;
  const v = fileInfo?.video;
  const rows = [
    [
      'Video',
      v
        ? `${v.codec} · ${v.width}×${v.height} · ${v.frameRate.toFixed(2)} fps · ${formatBitrate(v.bitrate)}${v.hdr ? ' · HDR' : ''}`
        : `${media.videoWidth}×${media.videoHeight}`,
    ],
  ];
  const a = fileInfo?.audio;
  if (a) {
    rows.push([
      'Audio',
      `${a.codec} · ${a.channels} ch · ${(a.sampleRate / 1000).toFixed(1)} kHz · ${formatBitrate(a.bitrate)}`,
    ]);
  }
  if (fileInfo?.trackCount > 2)
    rows.push(['Tracks', String(fileInfo.trackCount)]);
  return rows;
}

function playbackRows() {
  const { media } = session;
  const rows = [];
  const frames = frameCounts();
  if (frames) rows.push(['Frames', frames]);
  rows.push([
    'Position',
    `${formatTime(media.currentTime)} / ${session.isLive ? 'live' : formatTime(media.duration || 0)}${media.paused ? ' (paused)' : ''}`,
  ]);
  const { buffer } = session;
  if (buffer) rows.push(['Buffer', `${buffer.ahead.toFixed(1)} s`]);
  rows.push([
    'Output',
    `${innerWidth}×${innerHeight} @${devicePixelRatio}x · ${video.style.objectFit} · volume ${formatPercent(video.volume)}${video.muted ? ' (muted)' : ''}`,
  ]);
  rows.push(['Upscaling', describeUpscaling()]);
  return rows;
}

function frameCounts() {
  if (session.usesWebCodecs) {
    const { framesDrawn, framesLate } = session.media.stats;
    return `${framesDrawn} drawn · ${framesLate} late`;
  }
  if (!video.getVideoPlaybackQuality) return null;
  const quality = video.getVideoPlaybackQuality();
  return `${quality.totalVideoFrames} decoded · ${quality.droppedVideoFrames} dropped`;
}

export function toggleDebug() {
  enabled = !enabled;
  saveDebug(enabled);
  if (enabled && session.file) loadFileInfo(session.file);
  renderStats();
  showInfo(`Debug info ${enabled ? 'on' : 'off'}`, 2000);
}

function announceEngine() {
  if (enabled && session.usesWebCodecs)
    showInfo('Playing with WebCodecs', 3000);
}

export function setupStats() {
  enabled = loadDebug();
  session.on('load', () => loadFileInfo(session.file));
  session.on('enginechange', announceEngine);
  setInterval(renderStats, REFRESH_INTERVAL);
}
