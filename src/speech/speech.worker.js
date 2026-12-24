// Makes subtitles from what is said in a video: finds the speech, works out
// the language, then writes it down, ahead from where the video is watched.
// One worker makes subtitles for one video; ending it frees the graphics
// card's memory. See ../app/speech-subtitles.js.
import { AutoModel, Tensor, env, pipeline } from '@huggingface/transformers';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import { AudioReader } from './audio.js';
import { wordsToCues } from './cues.js';
import {
  FRAME,
  WINDOW,
  cutFrame,
  nextStart,
  speechParts,
  speechSeconds,
} from './plan.js';
import { RATE } from './rate.js';

// The security policy (public/_headers) allows no scripts from a CDN, where
// Transformers.js gets its runtime by default, or from blob: URLs.
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
env.allowLocalModels = false;

// Where in the video to listen for the language: not only at the start,
// which is often music.
const LANGUAGE_SPOTS = [0.3, 0.6, 0.1, 0.8, 0.45];

// Where the video is being watched, in seconds.
let position = 0;

let vad;
const loadVad = () =>
  (vad ??= AutoModel.from_pretrained('onnx-community/silero-vad', {
    config: { model_type: 'custom' },
    dtype: 'fp32',
    device: 'wasm',
  }));

// The chance of speech in every frame.
async function speechFrames(audio) {
  const model = await loadVad();
  const sr = new Tensor('int64', [BigInt(RATE)], []);
  let state = new Tensor('float32', new Float32Array(2 * 128), [2, 1, 128]);
  const frames = [];
  // The model wants the end of the previous frame before each one.
  const CONTEXT = 64;
  for (let i = 0; i + FRAME <= audio.length; i += FRAME) {
    const data = new Float32Array(CONTEXT + FRAME);
    data.set(audio.subarray(Math.max(0, i - CONTEXT), i), i ? 0 : CONTEXT);
    data.set(audio.subarray(i, i + FRAME), CONTEXT);
    const input = new Tensor('float32', data, [1, data.length]);
    const result = await model({ input, sr, state });
    state = result.stateN;
    frames.push(result.output.data[0]);
  }
  return frames;
}

// With times per word, Transformers.js (4.3.2) never frees what the model
// kept on the graphics card: gigabytes for a few minutes of sound. So every
// tensor that goes through the model is remembered, and freed after use.
function freeAfterUse(model) {
  const used = new Set();
  const forward = model.forward.bind(model);
  const remember = value => {
    if (value?.location === 'gpu-buffer') used.add(value);
    else if (
      value &&
      Object.getPrototypeOf(value) !== Tensor.prototype &&
      typeof value === 'object'
    )
      for (const item of Object.values(value))
        if (item?.location === 'gpu-buffer') used.add(item);
  };
  model.forward = async inputs => {
    Object.values(inputs).forEach(remember);
    const outputs = await forward(inputs);
    remember(outputs);
    return outputs;
  };
  return () => {
    for (const tensor of used)
      if (tensor.location === 'gpu-buffer') tensor.dispose();
    used.clear();
  };
}

// Transformers.js can't detect the language (it assumes English), but the
// model can: the first thing it writes is a language token.
async function languageChances(whisper, audio) {
  const { model, processor } = whisper;
  const { lang_to_id, decoder_start_token_id } = model.generation_config;
  const { input_features } = await processor(audio);
  const { logits } = await model({
    input_features,
    decoder_input_ids: new Tensor(
      'int64',
      [BigInt(decoder_start_token_id)],
      [1, 1],
    ),
  });
  const scores = logits.to('float32').data;
  whisper.free();
  const languages = Object.entries(lang_to_id).map(([token, id]) => [
    token.slice(2, -2),
    scores[id],
  ]);
  const top = Math.max(...languages.map(([, score]) => score));
  const total = languages.reduce(
    (sum, [, score]) => sum + Math.exp(score - top),
    0,
  );
  return languages.map(([code, score]) => [
    code,
    Math.exp(score - top) / total,
  ]);
}

// Listens in several places, as a video often starts with music, and picks
// the language with the best chances overall. Two clear ones are enough.
async function detectLanguage(whisper, reader) {
  const { duration } = reader;
  const totals = {};
  let heard = 0;
  let best = null;
  for (const spot of LANGUAGE_SPOTS) {
    const start = Math.max(0, Math.min(spot * duration, duration - WINDOW));
    const audio = await reader.read(start, Math.min(start + WINDOW, duration));
    if (speechSeconds(await speechFrames(audio)) < 3) continue;
    for (const [code, chance] of await languageChances(whisper, audio))
      totals[code] = (totals[code] ?? 0) + chance;
    heard++;
    [best] = Object.entries(totals).sort((x, y) => y[1] - x[1]);
    if (heard >= 2 && best[1] / heard > 0.9) break;
  }
  if (!best)
    throw new Error('no speech was found; choose the language yourself');
  return best[0];
}

async function loadWhisper({ model, device, dtype }) {
  const whisper = await pipeline('automatic-speech-recognition', model, {
    device,
    dtype,
    progress_callback: ({ status, progress }) => {
      if (status === 'progress_total')
        self.postMessage({ type: 'download', progress });
    },
  });
  whisper.free = freeAfterUse(whisper.model);
  return whisper;
}

async function transcribe(whisper, audio, offset, language, speech) {
  const { chunks = [] } = await whisper(audio, {
    language,
    task: 'transcribe',
    // Per segment, one can last the whole window with this model.
    return_timestamps: 'word',
  });
  whisper.free();
  const length = audio.length / RATE;
  const words = chunks
    // Shorter sound is filled up with silence, in which Whisper sometimes
    // repeats an earlier sentence.
    .filter(({ timestamp: [start] }) => (start ?? 0) < length - 0.1)
    .map(({ text, timestamp: [start, end] }) => ({
      text,
      start: offset + (start ?? 0),
      end: offset + Math.min(end ?? length, length),
    }));
  return wordsToCues(words, speech);
}

async function makeSubtitles({ file, origin, variant, language }) {
  const reader = await AudioReader.open(file, origin);
  const whisper = await loadWhisper(variant);
  await loadVad();
  self.postMessage({ type: 'ready' });
  language ??= await detectLanguage(whisper, reader);
  self.postMessage({ type: 'language', language });

  const { duration } = reader;
  const done = [];
  for (;;) {
    const start = nextStart(done, position, duration);
    if (start === null) break;
    const later = done.map(([from]) => from).filter(from => from > start);
    const limit = Math.min(start + WINDOW, duration, ...later);
    let audio = await reader.read(start, limit);
    let frames = await speechFrames(audio);
    let end = limit;
    if (limit === start + WINDOW) {
      frames = frames.slice(0, cutFrame(frames));
      audio = audio.subarray(0, frames.length * FRAME);
      end = start + audio.length / RATE;
    }
    // Whisper makes things up when nobody speaks.
    const cues =
      speechSeconds(frames) < 0.3
        ? []
        : await transcribe(
            whisper,
            audio,
            start,
            language,
            speechParts(frames, start),
          );
    done.push([start, end]);
    done.sort((a, b) => a[0] - b[0]);
    self.postMessage({ type: 'cues', cues });
    // Lets a new position come in.
    await new Promise(resolve => setTimeout(resolve));
  }
  self.postMessage({ type: 'done' });
}

self.onmessage = ({ data }) => {
  position = data.position;
  if (data.type === 'start')
    makeSubtitles(data).catch(error =>
      self.postMessage({
        type: 'error',
        message: String(error?.message ?? error),
      }),
    );
};
