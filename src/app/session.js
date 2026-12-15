// What is playing, shared by the app's modules.
//
// The session is also an event target, so modules can react without knowing
// about each other. It re-dispatches the media events (play, pause,
// timeupdate, ...) of whatever is playing, and adds its own:
//   load             a new file starts loading
//   stop             playback ended for good: back to the start screen
//   enginechange     switched between the <video> element and WebCodecs
//   subtitleschange  subtitles were added, chosen, shown or hidden
//   trackschange     another audio or video track was chosen
//   playlistchange   the playlist, or the entry that plays, changed
import { video } from './dom.js';

class Session extends EventTarget {
  // Videos to play in order. An entry's source is a FileSystemFileHandle,
  // or a File when the browser gave no handle; `subtitles` are the subtitle
  // files named after it, and `folder` the directory handle it came from.
  playlist = [];
  index = -1;
  file = null;
  // What plays the file: the <video> element, or a WebCodecsPlayer for files
  // the element can't play by itself (see ../webcodecs/player.js). Both have
  // the same transport API: play(), pause(), currentTime, duration, ...
  media = video;
  // The video's subtitle files: { label, language, track (a TextTrack) }.
  // subtitleIndex is the chosen one; it shows when subtitlesVisible.
  subtitles = [];
  subtitleIndex = -1;
  subtitlesVisible = true;

  get usesWebCodecs() {
    return this.media !== video;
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

  emit(type) {
    this.dispatchEvent(new Event(type));
  }

  on(types, listener) {
    for (const type of types.split(' ')) this.addEventListener(type, listener);
  }
}

export const session = new Session();
