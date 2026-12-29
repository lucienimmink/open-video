// Feedback for the user: the banner for messages, and the on-screen display
// for keyboard and media key actions.
import { banner, osd } from './dom.js';
import { icon } from '../lib/icons.js';
import { clamp } from '../lib/format.js';

let bannerTimer = null;
let osdAnimation = null;

// `action` is a button in the banner: { label, run }.
export function showMessage(
  text,
  { tone = 'error', timeout = 0, action = null } = {},
) {
  clearTimeout(bannerTimer);
  banner.text.textContent = text;
  banner.root.dataset.tone = tone;
  banner.action.hidden = !action;
  banner.action.textContent = action?.label ?? '';
  banner.action.onclick = action?.run ?? null;
  banner.root.classList.remove('hidden');
  if (timeout) bannerTimer = setTimeout(hideMessage, timeout);
}

export const hideMessage = () => banner.root.classList.add('hidden');

export const isShowing = text =>
  !banner.root.classList.contains('hidden') && banner.text.textContent === text;

export const showWarning = text =>
  showMessage(text, { tone: 'warning', timeout: 5000 });

export const showInfo = (text, timeout) =>
  showMessage(text, { tone: 'info', timeout });

// Like showInfo, but only when no other message shows: news that can wait
// shouldn't hide an error, a warning or another notice.
export function showNotice(text, timeout) {
  if (banner.root.classList.contains('hidden')) showInfo(text, timeout);
}

// Shows what went wrong in a user action. Cancelling (a picker, a
// permission prompt) is not an error.
export const report = promise =>
  promise.catch(error => {
    if (error.name !== 'AbortError') showMessage(error.message);
  });

// Shows an on-screen display like GNOME's: an icon, an optional label (time,
// volume) and an optional level bar (0–1).
export function flash(iconName, detail = '', level = null) {
  osdAnimation?.cancel();
  const label = document.createElement('span');
  label.className = 'osd-label';
  label.textContent = detail;
  const parts = [icon(iconName), label];
  if (level !== null) {
    const bar = document.createElement('span');
    bar.className = 'osd-level';
    bar.style.setProperty('--level', String(clamp(level, 0, 1)));
    parts.push(bar);
  }
  osd.replaceChildren(...parts);
  osdAnimation = osd.animate(
    { opacity: [1, 0] },
    { duration: 1000, fill: 'forwards', easing: 'ease-in' },
  );
}

export function setupMessages() {
  banner.close.addEventListener('click', hideMessage);
}
