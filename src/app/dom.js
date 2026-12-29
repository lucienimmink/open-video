// The page's elements, looked up once.
const $ = selector => document.querySelector(selector);

export const video = $('video');
export const titlebarTitle = $('.titlebar-title');
export const upscaleCanvas = $('.upscale-canvas');

export const banner = {
  root: $('.banner'),
  text: $('.banner-text'),
  action: $('.banner-action'),
  close: $('.banner-close'),
};

export const osd = $('.key-feedback');
export const subtitleOverlay = $('.subtitle-overlay');

export const start = {
  fileInput: $('input[type=file]'),
  openFiles: $('[data-action=open-files]'),
  openFolder: $('[data-action=open-folder]'),
  openUrl: $('[data-action=open-url]'),
  savedPlaylist: $('.saved-playlist'),
  savedPlaylistOpen: $('.saved-playlist-open'),
  savedPlaylistForget: $('.saved-playlist-forget'),
  recent: $('.recent'),
  recentList: $('.recent-list'),
  recentClear: $('.recent-clear'),
  shortcuts: $('.shortcuts dl'),
  build: $('.build'),
  buildTime: $('.build time'),
};

export const controls = {
  root: $('.controls'),
  seek: $('.control-seek'),
  seekTime: $('.control-seek-time'),
  buffer: $('.control-buffer'),
  bufferLabel: $('.control-buffer-label'),
  watching: $('.control-watching'),
  watchingTime: $('.control-watching-time'),
  leave: $('.control-leave'),
  together: $('.control-together'),
  elapsed: $('.control-elapsed'),
  duration: $('.control-duration'),
  volume: $('.control-volume-slider'),
  previous: $('.control-previous'),
  play: $('.control-play'),
  next: $('.control-next'),
  mute: $('.control-mute'),
  subtitles: $('.control-subtitles'),
  playlist: $('.control-playlist'),
  settings: $('.control-settings'),
  pip: $('.control-pip'),
  fullscreen: $('.control-fullscreen'),
};

export const dialogs = {
  audio: $('.audio-dialog'),
  screen: $('.screen-dialog'),
  together: $('.together-dialog'),
  watch: $('.watch-dialog'),
  account: $('.account-dialog'),
  url: $('.url-dialog'),
  link: $('.link-dialog'),
  speech: $('.speech-dialog'),
  translate: $('.translate-dialog'),
  details: $('.details-dialog'),
};

export const stats = $('.stats');
export const shortcutsOverlay = $('.shortcuts-overlay');

export const settingsPanel = $('.settings-panel');

export const playlistPanel = {
  root: $('.playlist-panel'),
  count: $('.playlist-count'),
  shuffle: $('.playlist-shuffle'),
  add: $('.playlist-add'),
  close: $('.playlist-close'),
  list: $('.playlist-list'),
};
