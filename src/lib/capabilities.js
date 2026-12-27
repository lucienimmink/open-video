// Media Capabilities API: work out which codec a file uses (by looking for
// codec identifiers in the container headers) and ask the browser whether it
// can decode it, and whether smoothly.
import { extensionOf } from '../shared/video-types.js';
import { isHls } from './streams.js';

const CODECS = [
  {
    name: 'AV1',
    markers: ['av01', 'V_AV1'],
    contentType: 'video/mp4; codecs="av01.0.08M.08"',
  },
  {
    name: 'HEVC',
    markers: ['hvc1', 'hev1', 'V_MPEGH/ISO/HEVC'],
    contentType: 'video/mp4; codecs="hvc1.1.6.L123.B0"',
  },
  {
    name: 'VP9',
    markers: ['vp09', 'V_VP9'],
    contentType: 'video/webm; codecs="vp09.00.40.08"',
  },
  {
    name: 'VP8',
    markers: ['V_VP8'],
    contentType: 'video/webm; codecs="vp8"',
  },
  {
    name: 'H.264',
    markers: ['avc1', 'avc3', 'V_MPEG4/ISO/AVC'],
    contentType: 'video/mp4; codecs="avc1.640028"',
  },
  // No browser decodes these.
  { name: 'VC-1', markers: ['WVC1'] },
  { name: 'MPEG-2', markers: ['V_MPEG2'] },
  {
    name: 'DivX/Xvid',
    markers: ['V_MPEG4/ISO/ASP', 'XVID', 'DIVX', 'DX50'],
  },
];

// Headers live at the start, or (for MP4 with a trailing moov box) the end.
const SCAN_BYTES = 1024 * 1024;
const STREAM_TIMEOUT = 5000;

function detectCodec(bytes) {
  const text = new TextDecoder('latin1').decode(bytes);
  return CODECS.find(codec => codec.markers.some(m => text.includes(m)));
}

function readHeaders(file) {
  const parts = [file.slice(0, SCAN_BYTES)];
  if (file.size > SCAN_BYTES) parts.push(file.slice(-SCAN_BYTES));
  return new Blob(parts).arrayBuffer();
}

// The start of a stream. Throws when its site doesn't let other sites read it.
async function readStreamStart(url) {
  const response = await fetch(url, {
    headers: { range: `bytes=0-${SCAN_BYTES - 1}` },
    signal: AbortSignal.timeout(STREAM_TIMEOUT),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // Not every server supports ranges: stop reading when there is enough.
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    parts.push(part);
    size += part.length;
    if (size >= SCAN_BYTES) break;
  }
  return new Blob(parts).arrayBuffer();
}

// Whether the browser can decode a codec, for a video of this size.
async function decodingInfo({ contentType }, video) {
  if (!contentType) return { supported: false, smooth: false };
  return navigator.mediaCapabilities.decodingInfo({
    type: 'file',
    video: { contentType, framerate: 30, ...video },
  });
}

export async function checkDecoding(
  file,
  { width = 1920, height = 1080, duration = 0 } = {},
) {
  if (!('mediaCapabilities' in navigator)) return null;
  try {
    const codec = detectCodec(await readHeaders(file));
    if (!codec) return null;
    const info = await decodingInfo(codec, {
      width,
      height,
      bitrate: duration ? Math.round((file.size * 8) / duration) : 8e6,
    });
    return {
      codec: codec.name,
      supported: info.supported,
      smooth: info.smooth,
      powerEfficient: info.powerEfficient,
    };
  } catch {
    return null;
  }
}

export async function describePlaybackError(file, video) {
  if (file.type && video.canPlayType(file.type) === '') {
    return `This browser can't play ${extensionOf(file.name) || file.type} files`;
  }
  const result = await checkDecoding(file);
  // Chromium on Linux can report HEVC as supported without being able to
  // decode it, so a failed HEVC file is taken as unsupported.
  if (result && (!result.supported || result.codec === 'HEVC')) {
    return `This browser can't decode ${result.codec} video (${file.name})`;
  }
  return `Error occurred while trying to play ${file.name}`;
}

export async function describeStreamError(stream) {
  try {
    // The start of an HLS playlist says nothing about its video.
    const codec =
      !isHls(stream) && detectCodec(await readStreamStart(stream.playUrl));
    if (codec) {
      const { supported } = await decodingInfo(codec, {
        width: 1920,
        height: 1080,
        bitrate: 8e6,
      });
      if (!supported)
        return `This browser can't decode ${codec.name} video (${stream.name})`;
    }
  } catch {
    // It can't be read, so the reason isn't known.
  }
  return `Couldn't play ${stream.name}. It may be offline, or its site may not let other sites play it.`;
}
