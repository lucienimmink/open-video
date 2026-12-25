// Symbolic icons in the style of GNOME's Adwaita icon set: 16×16, single
// colour (currentColor), so they follow the light and dark scheme.
const ICONS = {
  play: '<path d="M4 2.5v11a.5.5 0 0 0 .76.43l9-5.5a.5.5 0 0 0 0-.86l-9-5.5A.5.5 0 0 0 4 2.5z"/>',
  pause:
    '<rect x="3" y="2" width="3.5" height="12" rx="1"/><rect x="9.5" y="2" width="3.5" height="12" rx="1"/>',
  // Play and pause side by side, for the app shortcut that toggles them.
  'play-pause':
    '<path d="M1 3v10a.5.5 0 0 0 .77.42l7-5a.5.5 0 0 0 0-.84l-7-5A.5.5 0 0 0 1 3z"/><rect x="10" y="3" width="2" height="10" rx=".75"/><rect x="13.5" y="3" width="2" height="10" rx=".75"/>',
  'seek-backward':
    '<path d="M7.5 3.5v9L1.5 8zM14.5 3.5v9l-6-4.5z" stroke-linejoin="round"/>',
  'seek-forward':
    '<path d="M1.5 3.5v9l6-4.5zM8.5 3.5v9l6-4.5z" stroke-linejoin="round"/>',
  'skip-backward':
    '<rect x="2" y="3" width="2.5" height="10" rx="1"/><path d="M14 3.5v9L6 8z"/>',
  'skip-forward':
    '<path d="M2 3.5v9L10 8z"/><rect x="11.5" y="3" width="2.5" height="10" rx="1"/>',
  'volume-high':
    '<path d="M1 6h3l4-3.5v11L4 10H1z"/><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.4 6.4 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  'volume-low':
    '<path d="M1 6h3l4-3.5v11L4 10H1z"/><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  'volume-muted':
    '<path d="M1 6h3l4-3.5v11L4 10H1z"/><path d="M10.5 6l4 4m0-4l-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  subtitles:
    '<path d="M3 2.5h10A2.5 2.5 0 0 1 15.5 5v6a2.5 2.5 0 0 1-2.5 2.5H3A2.5 2.5 0 0 1 .5 11V5A2.5 2.5 0 0 1 3 2.5zM3 8.5v1.5h4V8.5zm5.5 0v1.5H13V8.5zM3 11v1.5h7V11zm8.5 0v1.5H13V11z" fill-rule="evenodd"/>',
  'subtitles-off':
    '<path d="M3 2.5h10A2.5 2.5 0 0 1 15.5 5v6a2.5 2.5 0 0 1-2.5 2.5H3A2.5 2.5 0 0 1 .5 11V5A2.5 2.5 0 0 1 3 2.5z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 14L14 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  speed:
    '<path d="M2.25 12.5a5.75 5.75 0 1 1 11.5 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M8 12.5l3.25-4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="12.5" r="1.5"/>',
  resume:
    '<path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M2 2.5v4h4z"/>',
  'fit-cover':
    '<rect x="1" y="3" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="5" width="10" height="6" rx=".5"/>',
  'fit-contain':
    '<rect x="1" y="3" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="5" y="5" width="6" height="6" rx=".5"/>',
  'fit-fill':
    '<path d="M1 8h14M4 5L1 8l3 3M12 5l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  upscale:
    '<rect x="1.75" y="9" width="5.25" height="5.25" rx="1"/><path d="M2 6V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3M8 8l3-3M8 5h3v3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  fullscreen:
    '<path d="M2 6V3a1 1 0 0 1 1-1h3M10 2h3a1 1 0 0 1 1 1v3M14 10v3a1 1 0 0 1-1 1h-3M6 14H3a1 1 0 0 1-1-1v-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  'leave-fullscreen':
    '<path d="M6 2v3a1 1 0 0 1-1 1H2M14 6h-3a1 1 0 0 1-1-1V2M10 14v-3a1 1 0 0 1 1-1h3M2 10h3a1 1 0 0 1 1 1v3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  'picture-in-picture':
    '<rect x="1" y="2.5" width="14" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="8" y="8" width="5" height="3.5" rx="1"/>',
  playlist:
    '<path d="M1.5 3.5h9M1.5 7.5h9M1.5 11.5h5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M10 10v5l4.5-2.5z"/>',
  'list-add':
    '<path d="M8 2.5v11M2.5 8h11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  together:
    '<circle cx="5.5" cy="5" r="2.5"/><path d="M.5 13.5c0-3 2-5 5-5s5 2 5 5z"/><path d="M10.5 2.8a2.3 2.3 0 0 1 0 4.4M12 9c2 .5 3.2 2.200 3.200 4.500" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  shuffle:
    '<path d="M1.5 4.5h2.5c3.5 0 4.5 7 8 7h2M1.5 11.5h2.5c1.3 0 2.2-1 3-2.3M9.5 6.8c.8-1.3 1.7-2.3 3-2.3h1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M12.5 2v5l2.5-2.5zM12.5 9v5l2.5-2.5z"/>',
  'drag-handle':
    '<circle cx="6" cy="3.5" r="1.25"/><circle cx="10" cy="3.5" r="1.25"/><circle cx="6" cy="8" r="1.25"/><circle cx="10" cy="8" r="1.25"/><circle cx="6" cy="12.5" r="1.25"/><circle cx="10" cy="12.5" r="1.25"/>',
  check:
    '<path d="M3 8.5l3.5 3.5L13 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  settings:
    '<path d="M1.5 4.5h7M12.5 4.5h2M1.5 11.5h2M7.5 11.5h7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="10.5" cy="4.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="5.5" cy="11.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  close:
    '<path d="M4 4l8 8m0-8l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
};

// The icon's SVG markup, also used to draw the app shortcut icons.
export const iconSVG = name =>
  `<svg class="icon" viewBox="0 0 16 16" fill="currentColor" stroke="none" aria-hidden="true">${ICONS[name]}</svg>`;

export const iconNames = () => Object.keys(ICONS);

// Returns an <svg> element for the icon, sized by CSS (1em by default).
export function icon(name) {
  const template = document.createElement('template');
  template.innerHTML = iconSVG(name);
  return template.content.firstElementChild;
}

// The volume icon for a level from 0 to 1.
export const volumeIcon = level =>
  level === 0 ? 'volume-muted' : level < 0.5 ? 'volume-low' : 'volume-high';
