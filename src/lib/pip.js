// Picture-in-picture. Uses Document Picture-in-Picture where available so the
// key feedback overlay and keyboard shortcuts keep working in the floating
// window; falls back to plain video picture-in-picture.
const PIP_WIDTH = 480;

let pipWindow = null;

export const pictureInPictureSupported =
  'documentPictureInPicture' in window || document.pictureInPictureEnabled;

export const isPictureInPicture = () =>
  Boolean(pipWindow || document.pictureInPictureElement);

// Stylesheets with a file are linked: the content security policy (see
// public/_headers), which the window shares with the page, blocks inline
// styles. Only inline ones (the dev server's) are copied as text.
function copyStyles(target) {
  for (const sheet of document.styleSheets) {
    if (sheet.href) {
      const link = target.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      target.head.append(link);
      continue;
    }
    const style = target.createElement('style');
    style.textContent = [...sheet.cssRules].map(r => r.cssText).join('\n');
    target.head.append(style);
  }
}

export async function enterPictureInPicture({
  video,
  extras = [],
  onKeydown,
  onPointerMove,
  onWheel,
  onMove,
}) {
  if (isPictureInPicture()) return;
  if (!('documentPictureInPicture' in window)) {
    await video.requestPictureInPicture();
    return;
  }
  const ratio = video.videoWidth
    ? video.videoHeight / video.videoWidth
    : 9 / 16;
  pipWindow = await window.documentPictureInPicture.requestWindow({
    width: PIP_WIDTH,
    height: Math.round(PIP_WIDTH * ratio),
  });
  copyStyles(pipWindow.document);

  const elements = [video, ...extras];
  const places = elements.map(el => [el, el.parentNode, el.nextSibling]);
  pipWindow.document.body.append(...elements);
  onMove?.();
  pipWindow.addEventListener('keydown', onKeydown);
  if (onPointerMove) pipWindow.addEventListener('pointermove', onPointerMove);
  if (onWheel) pipWindow.addEventListener('wheel', onWheel, { passive: false });
  pipWindow.addEventListener(
    'pagehide',
    () => {
      for (const [el, parent, next] of places) parent.insertBefore(el, next);
      pipWindow = null;
      onMove?.();
    },
    { once: true },
  );
}

export async function togglePictureInPicture(options) {
  if (pipWindow) pipWindow.close();
  else if (document.pictureInPictureElement)
    await document.exitPictureInPicture();
  else await enterPictureInPicture(options);
}
