// What is playing, shared by the app's modules.
//
// The session is also an event target, so modules can react without knowing
// about each other. It re-dispatches the media events (play, pause,
// timeupdate, ...) of whatever is playing, and adds its own:
//   load             a new file starts loading
//   stop             playback ended for good: back to the start screen
//   stopplayback     asks to stop what plays
//   enginechange     switched between the <video> element and WebCodecs
//   subtitleschange  subtitles were added, shown or hidden, or restyled
//   viewchange       the fit changed, or the video moved to or from the
//                    picture-in-picture window
//   settingschange   the speed, window size or upscaling changed, or making
//                    subtitles started or ended
//   subtitle         another subtitle, or none, at this moment
//   remotechange     news about what someone else plays (session.remote)
//   watchingchange   started or stopped watching along with someone else
//   playlistchange   the playlist, or the entry that plays, changed
import { video } from './dom.js';

class Session extends EventTarget {
  // Videos to play in order. An entry's source is a FileSystemFileHandle,
  // a File when the browser gave no handle, or a stream (see
  // ../lib/streams.js); `subtitle` is the matching
  // subtitle source, if any; `folder` the directory handle it came from.
  playlist = [];
  index = -1;
  // The File that plays, or the resolved stream.
  file = null;
  // What plays the file: the <video> element, or a WebCodecsPlayer for files
  // the element can't play by itself (see ../webcodecs/player.js). Both have
  // the same transport API: play(), pause(), currentTime, duration, ...
  media = video;
  // Whether the element shows someone else's video (./together.js). There is
  // no file then.
  watching = false;
  // What they play then: { title, paused, time, duration (null when live),
  // hasSubtitles, subtitle }; or null when that isn't known.
  remote = null;
  // The subtitle at this moment, also when subtitles are hidden.
  subtitle = '';
  subtitlesVisible = true;
  // Playback speed, kept from video to video until the app closes.
  speed = 1;

  get usesWebCodecs() {
    return this.media !== video;
  }

  get isLive() {
    return this.media.duration === Infinity;
  }

  // How much of a live stream is ready to play, in seconds: { ahead, full }.
  get buffer() {
    if (!this.isLive) return null;
    if (this.usesWebCodecs) return this.media.buffer;
    const { buffered, currentTime } = video;
    const end = buffered.length ? buffered.end(buffered.length - 1) : 0;
    return { ahead: Math.max(0, end - currentTime), full: 10 };
  }

  get hasSubtitles() {
    return this.watching
      ? Boolean(this.remote?.hasSubtitles)
      : video.textTracks.length > 0;
  }

  get hasPrevious() {
    return this.index > 0;
  }

  get hasNext() {
    return this.index < this.playlist.length - 1;
  }

  // Async work for a file checks this before it acts on the result: another
  // file may have been opened in the meantime.
  isCurrent(file) {
    return file === this.file;
  }

  startWatching() {
    // Stops what plays here; without a file its events are ignored.
    this.emit('stopplayback');
    this.watching = true;
    this.emit('watchingchange');
  }

  setRemote(remote) {
    this.remote = remote;
    this.emit('remotechange');
  }

  stopWatching() {
    this.watching = false;
    this.setRemote(null);
    this.emit('watchingchange');
  }

  emit(type) {
    this.dispatchEvent(new Event(type));
  }

  on(types, listener) {
    for (const type of types.split(' ')) this.addEventListener(type, listener);
  }
}

export const session = new Session();
