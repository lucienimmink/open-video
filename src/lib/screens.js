// Window Management API: go fullscreen on a chosen screen.
import { showDialog } from './dialog.js';

export const screensSupported = 'getScreenDetails' in window;

// Whether there is another screen to choose. Doesn't need permission.
export const hasMoreScreens = () => screensSupported && screen.isExtended;

export const fullscreenSupported = document.fullscreenEnabled;

export const toggleFullscreen = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();

export async function chooseScreen(dialog) {
  const { screens, currentScreen } = await window.getScreenDetails();
  const list = dialog.querySelector('.screen-list');
  list.replaceChildren(
    ...screens.map((screen, i) => {
      const button = document.createElement('button');
      button.value = String(i);
      button.textContent = [
        screen.label || `Screen ${i + 1}`,
        `${screen.width}×${screen.height}`,
        screen.isPrimary && 'primary',
        screen === currentScreen && 'current',
      ]
        .filter(Boolean)
        .join(' · ');
      return button;
    }),
  );
  const choice = await showDialog(dialog);
  const screen = screens[Number.parseInt(choice, 10)];
  // The click that closed the dialog still counts as the user gesture.
  if (screen) await document.documentElement.requestFullscreen({ screen });
}
