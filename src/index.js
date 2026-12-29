// Open Video: entry point. Each module sets up one part of the app; they
// share what is playing through the session (./app/session.js).
import './index.css';
import { setupMessages } from './app/messages.js';
import { setupPlayback } from './app/playback.js';
import { setupStartScreen } from './app/start-screen.js';
import { setupVideoFolders } from './app/video-folders.js';
import { setupOpenFiles } from './app/open-files.js';
import { setupPage } from './app/page.js';
import { setupSubtitleOverlay } from './app/subtitle-overlay.js';
import { revealControls, setupControls } from './app/controls.js';
import { setupCommands } from './app/commands.js';
import { setupMediaKeys } from './app/media-keys.js';
import { handleKeydown, setupKeyboard } from './app/keyboard.js';
import { setupStats } from './app/stats.js';
import { handleWheel, setupMouse } from './app/mouse.js';
import { setupPlaylist } from './app/playlist.js';
import { setupSettingsPanel } from './app/settings-panel.js';
import { setupContextMenu } from './app/context-menu.js';
import { setupDetails } from './app/details.js';
import { setupSpeechSubtitles } from './app/speech-subtitles.js';
import { setupUpscaling } from './app/upscaling.js';
import { setupLaunch } from './app/launch.js';

setupMessages();
setupPlayback();
setupPage();
setupSubtitleOverlay();
setupCommands({
  onKeydown: handleKeydown,
  onPointerMove: revealControls,
  onWheel: handleWheel,
});
setupUpscaling();
setupSpeechSubtitles();
setupControls();
setupMediaKeys();
setupKeyboard();
setupMouse();
setupStats();
setupPlaylist();
setupSettingsPanel();
setupContextMenu();
setupDetails();
setupVideoFolders();
setupStartScreen();
setupOpenFiles();
setupLaunch();
