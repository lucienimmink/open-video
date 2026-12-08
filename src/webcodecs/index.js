// Entry point to the WebCodecs player. The player and its dependencies are
// loaded on first use, so native playback doesn't pay for them.
export const webCodecsSupported =
  'VideoDecoder' in window && 'AudioDecoder' in window;

export const loadWebCodecs = () => import('./player.js');
