// The Video Details dialog: where the playing video comes from, and what is
// in it. Follows along when the next video starts while it's open.
import { dialogs } from './dom.js';
import { session } from './session.js';
import {
  formatBitrate,
  formatBytes,
  formatCodec,
  formatTime,
} from '../lib/format.js';
import { showDialog } from '../lib/dialog.js';
import { isStream } from '../lib/streams.js';
import { loadWebCodecs, webCodecsSupported } from '../webcodecs/index.js';

const dialog = dialogs.details;

// The file the two below are about.
let described = null;
let location = null;
// What the demuxer found in it, or null when it can't be read.
let info = null;

// A page isn't told where a file is on the computer; only, for one from an
// opened folder, its path from there.
async function findLocation({ source, folder }) {
  try {
    const path = await folder?.resolve(source);
    return path ? [folder.name, ...path].join('/') : null;
  } catch {
    return null;
  }
}

async function readInfo(file) {
  if (!webCodecsSupported) return null;
  try {
    const { describeFile } = await loadWebCodecs();
    return await describeFile(file);
  } catch {
    return null; // offline, before the player was ever loaded
  }
}

// Shows what is known right away, and the rest as it comes in.
function describe() {
  const { file } = session;
  if (file !== described) {
    described = file;
    location = null;
    info = null;
    const update = set => value => {
      if (file !== described) return;
      set(value);
      render();
    };
    findLocation(session.playlist[session.index]).then(
      update(value => (location = value)),
    );
    readInfo(file).then(update(value => (info = value)));
  }
  render();
}

function fileRows() {
  const { file } = session;
  return [
    ['Name', file.name],
    ...(isStream(file)
      ? [['Address', file.url]]
      : [
          ['Path', location],
          ['Size', formatBytes(file.size)],
        ]),
  ];
}

function durationText() {
  if (session.isLive) return 'Live';
  const duration = session.media.duration || info?.duration;
  return duration ? formatTime(duration) : null;
}

function videoRows() {
  const { videoWidth, videoHeight } = session.media;
  const video = info?.video;
  const width = video?.width ?? videoWidth;
  const height = video?.height ?? videoHeight;
  return [
    ['Resolution', width ? `${width}×${height}` : null],
    ['Video codec', video && formatCodec(video.codec)],
    [
      'Frame rate',
      video?.frameRate && `${Number(video.frameRate.toFixed(2))} fps`,
    ],
    ['Video bitrate', video?.bitrate && formatBitrate(video.bitrate)],
    ['Dynamic range', video?.hdr && 'HDR'],
  ];
}

function audioRows() {
  const audio = info?.audio;
  if (!audio) return [];
  return [
    ['Audio codec', formatCodec(audio.codec)],
    ['Audio channels', audio.channels],
    ['Sample rate', `${audio.sampleRate / 1000} kHz`],
    ['Audio bitrate', audio.bitrate && formatBitrate(audio.bitrate)],
  ];
}

// Leaves out what isn't known.
function render() {
  const rows = [
    ...fileRows(),
    ['Duration', durationText()],
    ['Container', info?.container],
    ...videoRows(),
    ...audioRows(),
  ].filter(([, value]) => value);
  dialog.querySelector('dl').replaceChildren(
    ...rows.flatMap(([term, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

export function showDetails() {
  describe();
  showDialog(dialog);
}

export function setupDetails() {
  session.on('load loadedmetadata durationchange enginechange', () => {
    if (dialog.open && session.file) describe();
  });
  session.on('stop', () => dialog.close());
}
