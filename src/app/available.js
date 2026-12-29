// What can be done right now, in this browser and with what plays: for the
// context menu, the settings panel, the keyboard shortcuts and the lists of them.
import { session } from './session.js';
import { folderPickerSupported } from './open-files.js';
import { sharingSupported } from './invitations.js';
import { canResizeWindow } from './page.js';
import { upscalingSupported } from './upscaling.js';
import {
  canMakeSubtitles,
  hasMadeSubtitles,
  isMakingSubtitles,
} from './speech-subtitles.js';
import { audioOutputSupported } from '../lib/audio-output.js';
import { pictureInPictureSupported } from '../lib/pip.js';
import { fullscreenSupported, hasMoreScreens } from '../lib/screens.js';

// Someone else's video (./together.js) is theirs to control.
const own = () => !session.watching;
// Without a video, the start screen lists what there will be with one.
const idle = () => !session.file && !session.watching;

export const available = {
  own,
  seek: () => own() && !session.isLive,
  speed: () => own() && !session.isLive,
  previous: () => session.hasPrevious,
  next: () => session.hasNext,
  skip: () => idle() || (own() && (session.hasPrevious || session.hasNext)),
  sharing: () => own() && sharingSupported,
  size: () => own() && canResizeWindow(),
  upscaling: () => upscalingSupported,
  subtitles: () => idle() || session.hasSubtitles,
  makeSubtitles: canMakeSubtitles,
  stopMakingSubtitles: isMakingSubtitles,
  saveSubtitles: hasMadeSubtitles,
  pip: () => pictureInPictureSupported,
  fullscreen: () => fullscreenSupported,
  screens: hasMoreScreens,
  audioOutput: () => audioOutputSupported,
  folder: () => folderPickerSupported,
  videoFolders: () => own() && folderPickerSupported,
};
