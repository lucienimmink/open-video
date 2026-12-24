// The speech model: Whisper large-v3-turbo, in the browser's cache after the
// first time.
export const MODEL = 'onnx-community/whisper-large-v3-turbo_timestamped';
// Where Transformers.js keeps downloads.
const CACHE = 'transformers-cache';

// The variant for a graphics card, and its download in MB with the runtime.
const COMPACT = { dtype: 'q4f16', size: 600 };
// For cards without 16-bit numbers in shaders.
const PLAIN = { dtype: 'q4', size: 800 };

// Null when there is no graphics card that WebGPU can use: on the processor
// (which some browsers offer as a graphics card) it's too slow.
export async function chooseVariant() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter || adapter.info.isFallbackAdapter) return null;
  if (adapter.info.architecture === 'swiftshader') return null;
  return adapter.features.has('shader-f16') ? COMPACT : PLAIN;
}

export async function isDownloaded({ dtype }) {
  if (!(await caches.has(CACHE))) return false;
  const cache = await caches.open(CACHE);
  const urls = (await cache.keys()).map(({ url }) => url);
  return ['encoder_model', 'decoder_model_merged'].every(name =>
    urls.some(
      url => url.includes(MODEL) && url.endsWith(`/${name}_${dtype}.onnx`),
    ),
  );
}
