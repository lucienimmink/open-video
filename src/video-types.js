// Single source of truth for the video formats the app accepts.
// Used by the manifest (file handlers, share target) and the file picker.
export const VIDEO_TYPES = {
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm'],
  'video/ogg': ['.ogv'],
  'video/quicktime': ['.mov'],
  'video/x-msvideo': ['.avi'],
  'video/x-matroska': ['.mkv'],
  'video/x-m4v': ['.m4v'],
  'video/mpeg': ['.mpeg', '.mpg'],
};

export const ACCEPT = [
  ...Object.keys(VIDEO_TYPES),
  ...Object.values(VIDEO_TYPES).flat(),
];
