// The speech models: Whisper, in the browser's cache after the first time.
// Where Transformers.js keeps downloads.
const CACHE = 'transformers-cache';

// What to use where: the model, its number format, the end of its file names,
// and the size of the download with the runtime, in MB.
const TURBO = 'onnx-community/whisper-large-v3-turbo_timestamped';
const GRAPHICS_CARD = {
  model: TURBO,
  device: 'webgpu',
  dtype: 'q4f16',
  suffix: '_q4f16',
  size: 600,
};
// For cards without 16-bit numbers in shaders.
const OLDER_GRAPHICS_CARD = {
  model: TURBO,
  device: 'webgpu',
  dtype: 'q4',
  suffix: '_q4',
  size: 800,
};
// A smaller model, which a processor can run faster than the video plays.
const PROCESSOR = {
  model: 'onnx-community/whisper-small_timestamped',
  device: 'wasm',
  dtype: 'q8',
  suffix: '_quantized',
  size: 280,
};

export async function chooseVariant() {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  // Some browsers offer the processor as if it were a graphics card.
  const real =
    adapter &&
    !adapter.info.isFallbackAdapter &&
    adapter.info.architecture !== 'swiftshader';
  if (!real) return PROCESSOR;
  return adapter.features.has('shader-f16')
    ? GRAPHICS_CARD
    : OLDER_GRAPHICS_CARD;
}

export async function isDownloaded({ model, suffix }) {
  if (!(await caches.has(CACHE))) return false;
  const cache = await caches.open(CACHE);
  const urls = (await cache.keys()).map(({ url }) => url);
  return ['encoder_model', 'decoder_model_merged'].every(name =>
    urls.some(
      url => url.includes(model) && url.endsWith(`/${name}${suffix}.onnx`),
    ),
  );
}
