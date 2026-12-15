// The playlist: the panel that shows it (L), where entries are played,
// removed, reordered and shuffled; saving it, and continuing it from the
// start screen after a restart.
import { controls, playlistPanel as panel, start } from './dom.js';
import { session } from './session.js';
import { flash, report, showMessage, showWarning } from './messages.js';
import {
  moveEntry,
  playEntries,
  playEntry,
  removeEntry,
  shufflePlaylist,
} from './playback.js';
import { addFiles } from './open-files.js';
import { clearPlaylist, loadPlaylist, savePlaylist } from '../lib/storage.js';
import { icon } from '../lib/icons.js';

// Rows being dragged carry their index in this type, so they're told apart
// from files dragged in from outside.
const DRAG_TYPE = 'application/x-open-video-entry';

const countLabel = count => (count === 1 ? '1 video' : `${count} videos`);

// --- Panel -------------------------------------------------------------------

export const isPlaylistOpen = () => !panel.root.hidden;

export function togglePlaylist(show = panel.root.hidden) {
  panel.root.hidden = !show;
  controls.playlist.classList.toggle('checked', show);
  controls.playlist.ariaExpanded = String(show);
  if (show) {
    render();
    panel.list
      .querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest' });
  }
}

function render() {
  const { playlist } = session;
  panel.count.textContent = countLabel(playlist.length);
  panel.shuffle.hidden = playlist.length < 2;
  if (!isPlaylistOpen()) return;
  panel.list.replaceChildren(...playlist.map(row));
}

function row(entry, index) {
  const { name } = entry.source;
  const playing = index === session.index;

  const handle = document.createElement('span');
  handle.className = 'playlist-handle';
  handle.title = 'Drag to reorder (Alt+↑ / Alt+↓)';
  handle.append(icon('drag-handle'));

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'playlist-open';
  open.title = name; // the row may cut it off
  const title = document.createElement('span');
  title.className = 'row-title';
  title.textContent = name;
  open.append(title);
  if (playing) {
    open.setAttribute('aria-current', 'true');
    const subtitle = document.createElement('span');
    subtitle.className = 'row-subtitle';
    subtitle.textContent = 'Playing';
    open.append(subtitle);
  }
  open.addEventListener('click', () => {
    if (!playing) playEntry(index);
    open.blur();
  });
  open.addEventListener('keydown', event => onRowKeydown(event, index));

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'playlist-remove flat circular';
  remove.append(icon('close'));
  remove.ariaLabel = `Remove ${name} from the playlist`;
  remove.title = 'Remove from the playlist';
  remove.addEventListener('click', () => removeEntry(index));

  const item = document.createElement('li');
  item.draggable = true;
  item.dataset.index = String(index);
  item.append(handle, open, remove);
  return item;
}

// Alt+↑ and Alt+↓ move the focused entry, for keyboard users.
function onRowKeydown(event, index) {
  if (!event.altKey) return;
  const to = { ArrowUp: index - 1, ArrowDown: index + 1 }[event.key];
  if (to === undefined || to < 0 || to >= session.playlist.length) return;
  event.preventDefault();
  moveEntry(index, to);
  panel.list.children[to]?.querySelector('.playlist-open').focus();
}

// --- Drag to reorder -----------------------------------------------------------

let dragFrom = null;

const isRowDrag = event => event.dataTransfer?.types.includes(DRAG_TYPE);

// Where a drop at the pointer goes: before or after the row under it.
function dropTarget(event) {
  const item = event.target.closest?.('li[data-index]');
  if (!item) return null;
  const { top, height } = item.getBoundingClientRect();
  const after = event.clientY > top + height / 2;
  return { item, after, index: Number(item.dataset.index) + (after ? 1 : 0) };
}

function clearDropMarks() {
  for (const item of panel.list.querySelectorAll('.drop-before, .drop-after'))
    item.classList.remove('drop-before', 'drop-after');
}

function setupDragging() {
  const { list } = panel;
  list.addEventListener('dragstart', event => {
    const item = event.target.closest('li[data-index]');
    if (!item) return;
    dragFrom = Number(item.dataset.index);
    event.dataTransfer.setData(DRAG_TYPE, String(dragFrom));
    event.dataTransfer.effectAllowed = 'move';
    item.classList.add('dragging');
  });
  list.addEventListener('dragover', event => {
    if (!isRowDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    clearDropMarks();
    const target = dropTarget(event);
    target?.item.classList.add(target.after ? 'drop-after' : 'drop-before');
  });
  list.addEventListener('drop', event => {
    if (!isRowDrag(event)) return;
    event.preventDefault();
    const target = dropTarget(event);
    clearDropMarks();
    if (!target || dragFrom === null) return;
    // Taking the row out first shifts the rows below it up by one.
    const to = target.index > dragFrom ? target.index - 1 : target.index;
    if (to !== dragFrom) moveEntry(dragFrom, to);
  });
  list.addEventListener('dragend', () => {
    dragFrom = null;
    clearDropMarks();
    list.querySelector('.dragging')?.classList.remove('dragging');
  });
}

// --- Saving and continuing -------------------------------------------------------

function save() {
  const { playlist, index } = session;
  savePlaylist(playlist, index).catch(() => {});
}

// The start screen offers to continue a saved playlist of more than one
// video; a single video is in the recently played list already.
async function renderSaved() {
  const saved = await loadPlaylist().catch(() => null);
  const show = saved?.entries.length > 1;
  start.savedPlaylist.classList.toggle('hidden', !show);
  if (!show) return;
  const current = saved.entries[saved.index] ?? saved.entries[0];
  start.savedPlaylist.querySelector('.row-subtitle').textContent =
    `${current.source.name} · ${saved.index + 1} of ${saved.entries.length}`;
}

const allowed = async handle => {
  if ((await handle.queryPermission()) === 'granted') return true;
  try {
    return (await handle.requestPermission()) === 'granted';
  } catch {
    // No user activation left for another prompt.
    return false;
  }
};

// Asks for access again, as handles from an earlier visit need it: once per
// folder (which covers the videos in it), then for videos not covered.
async function reopen(entries) {
  const folders = [];
  for (const { folder } of entries) {
    if (!folder) continue;
    const seen = await Promise.all(folders.map(f => f.isSameEntry(folder)));
    if (!seen.includes(true)) folders.push(folder);
  }
  for (const folder of folders) await allowed(folder);

  const kept = [];
  for (const entry of entries) {
    if (!(await allowed(entry.source))) continue;
    // Playlists saved before several subtitle files per video had one.
    const saved = entry.subtitles ?? (entry.subtitle ? [entry.subtitle] : []);
    const subtitles = [];
    for (const subtitle of saved)
      if (await allowed(subtitle)) subtitles.push(subtitle);
    kept.push({ source: entry.source, subtitles, folder: entry.folder });
  }
  return kept;
}

async function continuePlaylist() {
  const saved = await loadPlaylist();
  if (!saved) return;
  const current = saved.entries[saved.index];
  const entries = await reopen(saved.entries);
  const index = entries.findIndex(entry => entry.source === current.source);
  if (index < 0) {
    showMessage(`Open Video needs access to ${current.source.name}`);
    return;
  }
  playEntries(entries, index);
  const missing = saved.entries.length - entries.length;
  if (missing) {
    showWarning(
      `${countLabel(missing)} couldn't be opened and ${missing === 1 ? 'was' : 'were'} left out`,
    );
  }
}

// --- Setup ---------------------------------------------------------------------

export function shuffle() {
  if (session.playlist.length < 2) return;
  shufflePlaylist();
  flash('shuffle', 'Shuffled');
}

export function setupPlaylist() {
  const onClick = (button, handler) =>
    button.addEventListener('click', () => {
      handler();
      button.blur();
    });
  controls.playlist.replaceChildren(icon('playlist'));
  panel.shuffle.append(icon('shuffle'));
  panel.add.append(icon('list-add'));
  panel.close.append(icon('close'));
  onClick(controls.playlist, () => togglePlaylist());
  onClick(panel.close, () => togglePlaylist(false));
  onClick(panel.shuffle, shuffle);
  onClick(panel.add, () => report(addFiles()));
  setupDragging();

  start.savedPlaylistForget.append(icon('close'));
  start.savedPlaylistOpen.addEventListener('click', () =>
    report(continuePlaylist()),
  );
  start.savedPlaylistForget.addEventListener('click', async () => {
    await clearPlaylist().catch(() => {});
    renderSaved();
  });

  session.on('playlistchange', () => {
    render();
    save();
  });
  session.on('stop', () => {
    togglePlaylist(false);
    renderSaved();
  });
  renderSaved();
}
