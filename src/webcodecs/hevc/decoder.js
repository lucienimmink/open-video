// Software HEVC (H.265) decoding for Mediabunny, for devices without a
// hardware HEVC decoder (browsers have no software one). The decoding itself
// happens in hevc.worker.js.
import { CustomVideoDecoder, VideoSample, registerDecoder } from 'mediabunny';

let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./hevc.worker.js', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = ({ data: { id, result, error } }) => {
    const call = pending.get(id);
    pending.delete(id);
    if (error) call?.reject(new Error(error));
    else call?.resolve(result);
  };
  worker.onerror = event => {
    for (const call of pending.values()) call.reject(event.error ?? event);
    pending.clear();
    worker.terminate();
    worker = null;
  };
  return worker;
}

const call = (type, payload, transfer = []) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, type, payload }, transfer);
  });

const toArrayBuffer = source => {
  if (!source) return null;
  const view = ArrayBuffer.isView(source) ? source : new Uint8Array(source);
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
};

class HevcDecoder extends CustomVideoDecoder {
  static supports(codec) {
    return codec === 'hevc';
  }

  #ctx = null;
  #inFlight = null;

  async init() {
    this.#ctx = await call('init', {
      description: toArrayBuffer(this.config.description),
    });
  }

  async decode(packet) {
    const data = toArrayBuffer(packet.data);
    const job = call(
      'decode',
      {
        ctx: this.#ctx,
        data,
        timestamp: packet.timestamp,
        duration: packet.duration,
      },
      [data],
    ).then(frames => this.#emit(frames));
    job.catch(() => {}); // Reported by whoever awaits it next.
    // Keep one packet queued so the worker never waits on the main thread.
    const previous = this.#inFlight;
    this.#inFlight = job;
    await previous;
  }

  async flush() {
    await this.#inFlight;
    this.#inFlight = null;
    this.#emit(await call('flush', { ctx: this.#ctx }));
  }

  close() {
    if (this.#ctx !== null) call('close', { ctx: this.#ctx }).catch(() => {});
    this.#ctx = null;
  }

  #emit(frames) {
    for (const frame of frames) {
      this.onSample(
        new VideoSample(new Uint8Array(frame.data), {
          format: 'I420',
          codedWidth: frame.width,
          codedHeight: frame.height,
          timestamp: frame.timestamp,
          duration: frame.duration,
          colorSpace: frame.colorSpace,
        }),
      );
    }
  }
}

let registration = null;

// Registers the decoder with Mediabunny. Resolves false if it isn't available
// (not built, or WebAssembly failed to load).
export const registerHevcDecoder = () =>
  (registration ??= call('probe')
    .then(() => {
      registerDecoder(HevcDecoder);
      return true;
    })
    .catch(() => false));
