// Media Session API: media keys, headset buttons and the OS media controls.
export function setupMediaSession(video, handlers) {
  if (!('mediaSession' in navigator)) return { update() {} };
  const session = navigator.mediaSession;
  const setAction = (action, handler) => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // Action not supported by this browser.
    }
  };

  setAction('play', () => video.play());
  setAction('pause', () => video.pause());
  setAction('seekbackward', ({ seekOffset }) =>
    handlers.seekBy(-(seekOffset ?? 5)),
  );
  setAction('seekforward', ({ seekOffset }) =>
    handlers.seekBy(seekOffset ?? 5),
  );
  setAction('seekto', ({ seekTime, fastSeek }) => {
    if (fastSeek && 'fastSeek' in video) video.fastSeek(seekTime);
    else video.currentTime = seekTime;
  });
  setAction('enterpictureinpicture', handlers.enterPictureInPicture);

  const updatePosition = () => {
    if (!Number.isFinite(video.duration)) return;
    session.setPositionState({
      duration: video.duration,
      playbackRate: video.playbackRate,
      position: Math.min(video.currentTime, video.duration),
    });
  };
  for (const type of ['loadedmetadata', 'seeked', 'ratechange', 'play']) {
    video.addEventListener(type, updatePosition);
  }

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
  };
}
