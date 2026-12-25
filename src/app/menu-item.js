// What the context menu and the settings panel have in common: rows with a
// check mark, a label and a keyboard shortcut, and closing on a click
// elsewhere.
import { icon } from '../lib/icons.js';

// aria-keyshortcuts takes key names joined by "+": the labels already are,
// except the + key itself, which is spelled out.
const toAriaKeys = accel => (accel === '+' ? 'Plus' : accel);

export function menuItem(label, onClick, { accel, checked } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'menu-item';
  // Named by the label alone; the shortcut is announced as one.
  button.ariaLabel = label;
  const text = document.createElement('span');
  text.className = 'menu-label';
  text.textContent = label;
  const check = document.createElement('span');
  check.className = 'menu-check';
  if (checked) check.append(icon('check'));
  button.append(check, text);
  if (accel) {
    button.append(menuAccel(accel));
    button.setAttribute('aria-keyshortcuts', toAriaKeys(accel));
  }
  button.addEventListener('click', onClick);
  return button;
}

export function menuAccel(accel) {
  const keys = document.createElement('span');
  keys.className = 'menu-accel';
  keys.textContent = accel;
  keys.ariaHidden = 'true';
  return keys;
}

// A group of rows; what isn't available is left out.
export function menuSection(...items) {
  const group = document.createElement('div');
  group.className = 'menu-section';
  group.setAttribute('role', 'group');
  group.append(...items.filter(Boolean));
  return group;
}

// Closes on a press outside. A click on the video then does nothing else (it
// would play or pause); `passes` tells where a click still counts.
export function closeOnPressOutside({ isOpen, isInside, passes, close }) {
  let swallowClick = false;
  window.addEventListener(
    'pointerdown',
    event => {
      swallowClick = false;
      if (!isOpen() || isInside(event.target)) return;
      close();
      if (passes?.(event.target)) return;
      event.stopPropagation();
      swallowClick = event.button === 0;
    },
    true,
  );
  window.addEventListener(
    'click',
    event => {
      if (!swallowClick) return;
      swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
}
