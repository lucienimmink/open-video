// Single source of truth for the formats the app accepts.
// Used by the manifest (file handlers, share target) and the file pickers.
export const VIDEO_TYPES = {
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm'],
  'video/ogg': ['.ogv'],
  'video/quicktime': ['.mov'],
  'video/x-msvideo': ['.avi'],
  'video/x-matroska': ['.mkv'],
  'video/x-m4v': ['.m4v'],
  'video/mpeg': ['.mpeg', '.mpg'],
  // Played with WebCodecs; browsers can't open MPEG-TS themselves.
  'video/mp2t': ['.ts', '.m2ts', '.mts'],
};

export const SUBTITLE_TYPES = {
  'text/vtt': ['.vtt'],
  'application/x-subrip': ['.srt'],
};

const toAccept = types => [
  ...Object.keys(types),
  ...Object.values(types).flat(),
];

export const ACCEPT = toAccept(VIDEO_TYPES);
export const ACCEPT_WITH_SUBTITLES = toAccept({
  ...VIDEO_TYPES,
  ...SUBTITLE_TYPES,
});

const VIDEO_EXTENSIONS = new Set(Object.values(VIDEO_TYPES).flat());
const SUBTITLE_EXTENSIONS = new Set(Object.values(SUBTITLE_TYPES).flat());

export const extensionOf = name => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
};
export const isVideo = name => VIDEO_EXTENSIONS.has(extensionOf(name));
export const isSubtitle = name => SUBTITLE_EXTENSIONS.has(extensionOf(name));

// A video's name without its extension. Other names, like a stream's
// "example.com", stay whole.
export const videoTitle = name =>
  isVideo(name) ? name.slice(0, name.lastIndexOf('.')) : name;
