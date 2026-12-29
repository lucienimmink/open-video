// Subtitles made from what is said in a video, on this device. A worker
// (../speech/) does the work, while the video can already be watched. The
// browser can translate them.
import { dialogs, video } from './dom.js';
import { session } from './session.js';
import {
  hideMessage,
  isShowing,
  report,
  showInfo,
  showMessage,
  showNotice,
  showWarning,
} from './messages.js';
import {
  loadSpokenLanguage,
  loadTranslateTo,
  saveSpokenLanguage,
  saveTranslateTo,
} from './preferences.js';
import { showDialog } from '../lib/dialog.js';
import { isStream } from '../lib/streams.js';
import { startSubtitles } from '../lib/subtitles.js';
import {
  browserLanguages,
  createTranslator,
  needsTranslation,
  translationState,
  translationSupported,
} from '../lib/translator.js';
import { toSrt } from '../speech/cues.js';
import { LANGUAGES } from '../speech/languages.js';
import { chooseVariant, isDownloaded } from '../speech/model.js';
import { divide, groupSentences } from '../speech/sentences.js';

const NOTICE_TIME = 5000;
const READY = 'The subtitles are ready';

const speechSupported = 'AudioDecoder' in window;
const names = new Intl.DisplayNames(['en'], { type: 'language' });

const elements = {
  spoken: dialogs.speech.querySelector('.speech-spoken'),
  translate: dialogs.speech.querySelector('.speech-translate'),
  translateTo: dialogs.speech.querySelector('.speech-translate select'),
  processor: dialogs.speech.querySelector('.speech-processor'),
  download: dialogs.speech.querySelector('.speech-download'),
  cancel: dialogs.speech.querySelector('.speech-cancel'),
  translateSkip: dialogs.translate.querySelector('.translate-skip'),
};

// The subtitles of the video that plays, if they were made here:
// { file, variant, language, translateTo, translator, cues, track, worker, queue }.
// `cues` are the subtitles as shown, translated or not. `translator` is a
// promise, of null when they stay as spoken. The worker is null once it's
// done; `queue` is the work on what it found, which can take a little longer.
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
  // As last used, not as left in a dialog that was cancelled.
  selectSaved(elements.spoken, loadSpokenLanguage());
  selectSaved(elements.translateTo, loadTranslateTo());
  elements.processor.hidden = variant.device !== 'wasm';
  elements.download.hidden = await isDownloaded(variant);
  elements.download.querySelector('span').textContent = String(variant.size);
  if (!session.isCurrent(file)) return;
  if ((await showDialog(dialogs.speech)) !== 'make') return;
  if (!session.isCurrent(file)) return;
  const language = elements.spoken.value || null;
  const translateTo = translationSupported ? elements.translateTo.value : '';
  saveSpokenLanguage(elements.spoken.value);
  if (translationSupported) saveTranslateTo(translateTo);
  start(file, variant, language, translateTo);
  // Right after the click, so a language pack may be downloaded.
  if (language) made.translator = openTranslator(made, true);
}

function start(file, variant, language, translateTo) {
  stopMaking();
  const worker = new Worker(
    new URL('../speech/speech.worker.js', import.meta.url),
    { type: 'module', name: 'speech' },
  );
  made = {
    file,
    variant,
    language,
    translateTo,
    translator: null,
    cues: [],
    track: null,
    worker,
    queue: Promise.resolve(),
  };
  worker.onmessage = ({ data }) => handlers[data.type](data);
  // Without a message, the worker itself couldn't be loaded: after an update,
  // the files of the version that is open are gone.
  worker.onerror = ({ message }) =>
    handlers.error({
      message: message || 'part of the app is missing. Reload the page.',
    });
  worker.postMessage({
    type: 'start',
    file,
    variant,
    language,
    // A file's own time doesn't always start at 0; the WebCodecs player
    // makes up for that, so its subtitles have to as well.
    origin: session.media.startTime ?? 0,
    position: session.media.currentTime,
  });
  showStatus('Loading the speech model…');
  session.emit('settingschange');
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
      `Making subtitles from ${names.of(language)}. You can keep watching.`,
      NOTICE_TIME,
    );
    made.translator ??= openTranslator(made, false);
  },
  cues({ cues }) {
    if (!cues.length) return;
    const making = made;
    // In order, and one at a time.
    making.queue = making.queue.then(() => addCues(making, cues));
  },
  async done() {
    endWorker();
    const making = made;
    await making.queue;
    if (making !== made) return;
    if (!making.cues.length) {
      showNotice('No speech was found', NOTICE_TIME);
      return;
    }
    // Stays until it's answered: they are gone when another video starts.
    showMessage(READY, {
      tone: 'info',
      action: { label: 'Save…', run: () => report(saveSubtitles()) },
    });
  },
  error({ message }) {
    console.error(message);
    endWorker();
    clearStatus();
    showMessage(`Couldn't make subtitles: ${explain(message, made.variant)}`);
  },
};

async function addCues(making, cues) {
  const translator = await making.translator;
  for (const sentence of groupSentences(cues)) {
    const shown = translator
      ? await translate(translator, sentence, making.translateTo)
      : sentence;
    if (making !== made) return; // over in the meantime
    // Takes the place of subtitles from a file, but only now there are some.
    if (!making.track) {
      const language = translator ? making.translateTo : making.language;
      making.track = startSubtitles(video, names.of(language));
      session.subtitlesVisible = true;
    }
    await making.track.add(shown);
    if (making !== made) return;
    making.cues = [...making.cues, ...shown].sort((a, b) => a.start - b.start);
    session.emit('subtitleschange');
  }
}

// --- Translation -----------------------------------------------------------

// Resolves to null when the subtitles stay as they are spoken.
async function openTranslator(making, clicked) {
  const { language, translateTo } = making;
  if (!needsTranslation(language, translateTo)) return null;
  const from = names.of(language);
  const to = names.of(translateTo);
  try {
    // Asking first would take time, and with it the right to download.
    if (clicked) return await createTranslator(language, translateTo);
    const state = await translationState(language, translateTo);
    if (state === 'unavailable') throw new Error('Unknown languages');
    if (state !== 'available' && !(await confirmDownload(from, to)))
      return null;
    if (making !== made) return null;
    return await createTranslator(language, translateTo);
  } catch {
    if (making === made)
      showWarning(
        `Your browser can't translate ${from} to ${to}: the subtitles stay in ${from}`,
      );
    making.translateTo = '';
    return null;
  }
}

// The browser only downloads a language pack after a click, and by the time
// the language has been detected the first one is too long ago.
async function confirmDownload(from, to) {
  dialogs.translate.querySelector('.translate-from').textContent = from;
  dialogs.translate.querySelector('.translate-to').textContent = to;
  return (await showDialog(dialogs.translate)) === 'translate';
}

async function translate(translator, sentence, language) {
  const text = sentence.map(cue => cue.text).join(' ');
  try {
    return divide(await translator.translate(text), sentence, language);
  } catch {
    return sentence; // better than nothing
  }
}

// The runtime's own messages are long and technical.
const explain = (message, { device }) =>
  device === 'webgpu' && /OrtRun|WebGPU|GPUBuffer|\bdevice\b/i.test(message)
    ? 'the graphics card stopped. It may not have enough free memory.'
    : /fetch|network/i.test(message)
      ? "the speech model couldn't be downloaded."
      : message;

// Ending the worker also frees over 1 GB of the graphics card's memory.
function endWorker() {
  made?.worker?.terminate();
  if (made) made.worker = null;
  session.emit('settingschange');
}

// Stops the work; what is there already stays.
export function stopMaking() {
  endWorker();
  clearStatus();
}

// Saves next to the video where the browser can: its save dialog then opens
// in the video's folder. Otherwise it's a download.
export async function saveSubtitles() {
  const blob = new Blob([toSrt(made.cues)], { type: 'application/x-subrip' });
  // With the video's name, so they are picked up along with it next time.
  const name = made.file.name.replace(/\.[^.]+$/, '');
  const { language, translateTo } = made;
  const fileName = needsTranslation(language, translateTo)
    ? `${name}.${translateTo}.srt`
    : `${name}.srt`;
  const { source } = session.playlist[session.index] ?? {};
  if ('showSaveFilePicker' in window && source && !(source instanceof File))
    await saveNextTo(source, fileName, blob);
  else download(fileName, blob);
  if (isShowing(READY)) hideMessage();
}

async function saveNextTo(handle, suggestedName, blob) {
  const target = await window.showSaveFilePicker({
    startIn: handle,
    suggestedName,
    types: [
      {
        description: 'Subtitles',
        accept: { 'application/x-subrip': ['.srt'] },
      },
    ],
  });
  const writable = await target.createWritable();
  await writable.write(blob);
  await writable.close();
  showInfo(`Saved ${target.name}`, NOTICE_TIME);
}

function download(fileName, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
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
  if (dialogs.translate.open) dialogs.translate.close();
}

function tellPosition() {
  made?.worker?.postMessage({
    type: 'position',
    position: session.media.currentTime,
  });
}

function group(label, options) {
  const element = document.createElement('optgroup');
  element.label = label;
  element.append(...options);
  return element;
}

// A language that was removed from the browser's settings may not be in the
// list anymore: then the first choice, without a language.
function selectSaved(select, language) {
  select.value = language;
  if (select.selectedIndex < 0) select.value = '';
}

export function setupSpeechSubtitles() {
  const option = code => new Option(names.of(code), code);
  const own = browserLanguages();
  // Your own languages first, but a video can be in any.
  const others = LANGUAGES.filter(code => !own.includes(code)).map(option);
  others.sort((a, b) => a.text.localeCompare(b.text));
  elements.spoken.append(
    group(
      'Your languages',
      own.filter(code => LANGUAGES.includes(code)).map(option),
    ),
    group('Other languages', others),
  );
  elements.translateTo.append(...own.map(option));
  elements.translate.hidden = !translationSupported;
  elements.translateSkip.addEventListener('click', () =>
    dialogs.translate.close(),
  );
  elements.cancel.addEventListener('click', () => dialogs.speech.close());
  session.on('load stop subtitleschange', checkReplaced);
  session.on('timeupdate seeked', tellPosition);
}
