// Subtitles made from what is said in a video, on this device. A worker
// (../speech/) does the work, while the video can already be watched.
import { dialogs, video } from './dom.js';
import { session } from './session.js';
import {
  hideMessage,
  isShowing,
  showInfo,
  showMessage,
  showNotice,
} from './messages.js';
import { showDialog } from '../lib/dialog.js';
import { isStream } from '../lib/streams.js';
import { startSubtitles } from '../lib/subtitles.js';
import { toSrt } from '../speech/cues.js';
import { LANGUAGES } from '../speech/languages.js';
import { chooseVariant, isDownloaded } from '../speech/model.js';

const NOTICE_TIME = 5000;

const speechSupported = 'gpu' in navigator && 'AudioDecoder' in window;
const names = new Intl.DisplayNames(['en'], { type: 'language' });

const elements = {
  language: dialogs.speech.querySelector('.speech-language'),
  download: dialogs.speech.querySelector('.speech-download'),
  cancel: dialogs.speech.querySelector('.speech-cancel'),
};

// The subtitles of the video that plays, if they were made here:
// { file, language, cues, track, worker }. The worker is null once it's done.
let made = null;
// What the banner says about the work.
let statusText = null;

export const canMakeSubtitles = () =>
  speechSupported &&
  !session.watching &&
  Boolean(session.file) &&
  !isStream(session.file) &&
  !isMakingSubtitles();

export const isMakingSubtitles = () => Boolean(made?.worker);
export const hasMadeSubtitles = () => Boolean(made?.cues.length);

export async function makeSubtitles() {
  const { file } = session;
  const variant = await chooseVariant();
  if (!variant)
    throw new Error(
      'Making subtitles needs a graphics card this browser can use',
    );
  elements.download.hidden = await isDownloaded(variant);
  elements.download.querySelector('span').textContent = String(variant.size);
  if (!session.isCurrent(file)) return;
  if ((await showDialog(dialogs.speech)) !== 'make') return;
  if (session.isCurrent(file)) start(file, variant);
}

function start(file, { dtype }) {
  stopMaking();
  const worker = new Worker(
    new URL('../speech/speech.worker.js', import.meta.url),
    { type: 'module', name: 'speech' },
  );
  made = { file, language: null, cues: [], track: null, worker };
  worker.onmessage = ({ data }) => handlers[data.type](data);
  worker.onerror = ({ message }) => handlers.error({ message });
  worker.postMessage({
    type: 'start',
    file,
    dtype,
    language: elements.language.value || null,
    // A file's own time doesn't always start at 0; the WebCodecs player
    // makes up for that, so its subtitles have to as well.
    origin: session.media.startTime ?? 0,
    position: session.media.currentTime,
  });
  showStatus('Loading the speech model…');
}

const handlers = {
  download({ progress }) {
    // Not again after it was closed, or over another message.
    if (isShowing(statusText))
      showStatus(`Loading the speech model: ${Math.floor(progress)}%`);
  },
  ready() {
    if (isShowing(statusText)) showStatus('Listening to the video…');
  },
  language({ language }) {
    made.language = language;
    clearStatus();
    showNotice(
      `Making subtitles in ${names.of(language)}. You can keep watching.`,
      NOTICE_TIME,
    );
  },
  async cues({ cues }) {
    const making = made;
    making.cues = [...making.cues, ...cues].sort((a, b) => a.start - b.start);
    if (!cues.length) return;
    // Takes the place of subtitles from a file, but only now there are some.
    if (!making.track) {
      making.track = startSubtitles(video, names.of(making.language));
      session.subtitlesVisible = true;
    }
    await making.track.add(cues);
    session.emit('subtitleschange');
  },
  done() {
    endWorker();
    showNotice(
      made.cues.length ? 'The subtitles are ready' : 'No speech was found',
      NOTICE_TIME,
    );
  },
  error({ message }) {
    console.error(message);
    endWorker();
    clearStatus();
    showMessage(`Couldn't make subtitles: ${explain(message)}`);
  },
};

// The runtime's own messages are long and technical.
const explain = message =>
  /OrtRun|WebGPU|GPUBuffer|\bdevice\b/i.test(message)
    ? 'the graphics card stopped. It may not have enough free memory.'
    : /fetch|network/i.test(message)
      ? "the speech model couldn't be downloaded."
      : message;

// Ending the worker also frees over 1 GB of the graphics card's memory.
function endWorker() {
  made?.worker?.terminate();
  if (made) made.worker = null;
}

// Stops the work; what is there already stays.
export function stopMaking() {
  endWorker();
  clearStatus();
}

export function saveSubtitles() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([toSrt(made.cues)], { type: 'application/x-subrip' }),
  );
  // With the video's name, so they are picked up along with it next time.
  link.download = `${made.file.name.replace(/\.[^.]+$/, '')}.srt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function showStatus(text) {
  statusText = text;
  showInfo(text);
}

function clearStatus() {
  if (statusText !== null && isShowing(statusText)) hideMessage();
  statusText = null;
}

// Another video, or subtitles from a file instead: these are over.
function checkReplaced() {
  if (!made) return;
  const replaced = made.track && !made.track.isShown();
  if (session.isCurrent(made.file) && !replaced) return;
  stopMaking();
  made = null;
}

function tellPosition() {
  made?.worker?.postMessage({
    type: 'position',
    position: session.media.currentTime,
  });
}

export function setupSpeechSubtitles() {
  const options = LANGUAGES.map(code => new Option(names.of(code), code));
  options.sort((a, b) => a.text.localeCompare(b.text));
  elements.language.append(...options);
  elements.cancel.addEventListener('click', () => dialogs.speech.close());
  session.on('load stop subtitleschange', checkReplaced);
  session.on('timeupdate seeked', tellPosition);
}
