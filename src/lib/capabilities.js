// Media Capabilities API: work out which codec a file uses (by looking for
// codec identifiers in the container headers) and ask the browser whether it
// can decode it, and whether smoothly.
import { extensionOf } from '../shared/video-types.js';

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
];

// Headers live at the start, or (for MP4 with a trailing moov box) the end.
const SCAN_BYTES = 1024 * 1024;

async function detectCodec(file) {
  const parts = [file.slice(0, SCAN_BYTES)];
  if (file.size > SCAN_BYTES) parts.push(file.slice(-SCAN_BYTES));
  const bytes = await new Blob(parts).arrayBuffer();
  const text = new TextDecoder('latin1').decode(bytes);
  return CODECS.find(codec => codec.markers.some(m => text.includes(m)));
}

export async function checkDecoding(
  file,
  { width = 1920, height = 1080, duration = 0 } = {},
) {
  if (!('mediaCapabilities' in navigator)) return null;
  try {
    const codec = await detectCodec(file);
    if (!codec) return null;
    const info = await navigator.mediaCapabilities.decodingInfo({
      type: 'file',
      video: {
        contentType: codec.contentType,
        width,
        height,
        bitrate: duration ? Math.round((file.size * 8) / duration) : 8e6,
        framerate: 30,
      },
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
