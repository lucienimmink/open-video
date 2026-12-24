// Translation by the browser itself, on this device (Chrome's and Edge's
// Translator API). A language pack is downloaded the first time.
export const translationSupported = 'Translator' in window;

// The codes of the Translator API: without a region, except for the two ways
// to write Chinese.
function toCode(tag) {
  const { language, script } = new Intl.Locale(tag).maximize();
  return language === 'zh' && script === 'Hant' ? 'zh-Hant' : language;
}

// The languages set in the browser, most wanted first: the ones it asks
// websites for.
export const browserLanguages = () => [
  ...new Set(navigator.languages.map(toCode)),
];

const pair = (from, to) => ({
  sourceLanguage: toCode(from),
  targetLanguage: to,
});

export const needsTranslation = (from, to) =>
  Boolean(to) && toCode(from) !== to;

// 'available', 'unavailable', or something else when a language pack has to
// be downloaded first.
export const translationState = (from, to) =>
  Translator.availability(pair(from, to)).catch(() => 'unavailable');

// With a language pack to download, this only works right after a click.
export const createTranslator = (from, to, onProgress = () => {}) =>
  Translator.create({
    ...pair(from, to),
    monitor: monitor =>
      monitor.addEventListener('downloadprogress', ({ loaded }) =>
        onProgress(loaded),
      ),
  });
