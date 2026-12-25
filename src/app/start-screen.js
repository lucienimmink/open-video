// The start screen, with the recently played files.
import { start } from './dom.js';
import { session } from './session.js';
import { report, showInfo, showMessage } from './messages.js';
import { APP_NAME, setWindowTitle } from './page.js';
import { playSources } from './playback.js';
import { updateApp } from '../lib/update.js';
import { forgetFile, forgetRecentFiles, recentFiles } from '../lib/storage.js';
import { icon } from '../lib/icons.js';
import { formatMoment, formatTime } from '../lib/format.js';
import { isStream } from '../lib/streams.js';

// The title in index.html, also for search engines.
const startTitle = document.title;

function showStart() {
  document.body.classList.add('idle');
  setWindowTitle(startTitle, APP_NAME);
  renderRecent();
}

function hideStart() {
  document.body.classList.remove('idle');
  // A focused start screen button would take the keyboard shortcuts.
  document.activeElement?.blur();
}

async function renderRecent() {
  const entries = await recentFiles().catch(() => []);
  start.recentList.replaceChildren(...entries.map(recentItem));
  start.recent.classList.toggle('hidden', !entries.length);
}

function recentItem(entry) {
  const open = document.createElement('button');
  open.className = 'recent-open';
  const title = document.createElement('span');
  title.className = 'row-title';
  title.textContent = entry.name;
  open.append(title);
  if (entry.duration) {
    const progress = document.createElement('span');
    progress.className = 'row-subtitle';
    progress.textContent = `${formatTime(entry.position)} / ${formatTime(entry.duration)}`;
    open.append(progress);
  }
  open.addEventListener('click', () => report(playRecent(entry)));

  const remove = document.createElement('button');
  remove.className = 'recent-remove flat circular';
  remove.append(icon('close'));
  remove.ariaLabel = `Remove ${entry.name} from recently played`;
  remove.title = 'Remove from recently played';
  remove.addEventListener('click', async () => {
    await forgetFile(entry.key);
    renderRecent();
  });

  const item = document.createElement('li');
  item.append(open, remove);
  return item;
}

async function clearRecent() {
  await forgetRecentFiles();
  await renderRecent();
}

async function playRecent({ key, name, handle }) {
  if (isStream(handle)) {
    playSources([handle]);
    return;
  }
  if (!(await hasPermission(handle))) return;
  try {
    await handle.getFile();
  } catch {
    await forgetFile(key);
    showMessage(`${name} is no longer available`);
    renderRecent();
    return;
  }
  playSources([handle]);
}

const hasPermission = async handle =>
  (await handle.queryPermission()) === 'granted' ||
  (await handle.requestPermission()) === 'granted';

// The app has no version number: when it was built tells versions apart.
function showBuildTime() {
  start.buildTime.dateTime = __BUILD_TIME__; // from vite.config.js
  // As in the user's preferred languages: by default, it would follow the
  // language of the browser's own interface.
  start.buildTime.textContent = formatMoment(
    new Date(__BUILD_TIME__),
    navigator.languages,
  );
}

async function update() {
  start.build.disabled = true;
  showInfo('Getting the newest version…');
  try {
    await updateApp();
  } catch {
    showMessage("Can't get the newest version. Are you online?");
    start.build.disabled = false;
  }
}

export function setupStartScreen() {
  showBuildTime();
  start.build.addEventListener('click', update);
  start.recentClear.addEventListener('click', () => report(clearRecent()));
  session.on('load', hideStart);
  session.on('stop', showStart);
  renderRecent();
}
