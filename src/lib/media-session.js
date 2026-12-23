// Media Session API: media keys, headset buttons and the OS media controls.
// `getMedia` returns what is playing: the <video> element, or the WebCodecs
// player (which mimics it).
export function setupMediaSession(getMedia, handlers) {
  if (!('mediaSession' in navigator)) {
    return { update() {}, updatePosition() {}, updateState() {} };
  }
  const session = navigator.mediaSession;
  const setAction = (action, handler) => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // Action not supported by this browser.
    }
  };

  setAction('play', () => getMedia().play());
  setAction('pause', () => getMedia().pause());
  setAction('seekbackward', ({ seekOffset }) =>
    handlers.seekBy(-(seekOffset ?? 5)),
  );
  setAction('seekforward', ({ seekOffset }) =>
    handlers.seekBy(seekOffset ?? 5),
  );
  setAction('seekto', ({ seekTime, fastSeek }) => {
    const media = getMedia();
    if (fastSeek && 'fastSeek' in media) media.fastSeek(seekTime);
    else media.currentTime = seekTime;
  });
  setAction('enterpictureinpicture', handlers.enterPictureInPicture);

  return {
    update({ title, hasPrevious, hasNext }) {
      session.metadata = new MediaMetadata({
        title,
        artist: 'Open Video',
        artwork: [
          { src: '/logo-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      setAction('previoustrack', hasPrevious ? handlers.previous : null);
      setAction('nexttrack', hasNext ? handlers.next : null);
    },
    updatePosition() {
      const media = getMedia();
      if (!Number.isFinite(media.duration)) {
        session.setPositionState(); // live: there is no position to show
        return;
      }
      session.setPositionState({
        duration: media.duration,
        playbackRate: media.playbackRate,
        position: Math.min(media.currentTime, media.duration),
      });
    },
    // Set explicitly: with WebCodecs the <video> element keeps "playing" its
    // stream while the player is paused.
    updateState() {
      session.playbackState = getMedia().paused ? 'paused' : 'playing';
    },
  };
}
