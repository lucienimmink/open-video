// Media keys, headset buttons and the OS media controls.
import { session } from './session.js';
import { enterPictureInPicture, seekBy } from './commands.js';
import { next, previous } from './playback.js';
import { setupMediaSession } from '../lib/media-session.js';

export function setupMediaKeys() {
  const mediaSession = setupMediaSession(() => session.media, {
    seekBy,
    previous,
    next,
    enterPictureInPicture,
  });
  // Reordering the playlist can change what is next.
  session.on('load playlistchange', () => {
    if (!session.file) return;
    mediaSession.update({
      title: session.file.name,
      hasPrevious: session.hasPrevious,
      hasNext: session.hasNext,
    });
  });
  session.on('play pause', () => {
    mediaSession.updateState();
    mediaSession.updatePosition();
  });
  session.on('seeked ratechange', mediaSession.updatePosition);
}
