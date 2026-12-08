// Runs the WebAssembly HEVC decoder (built by wasm/hevc/build.sh) off the
// main thread. Messages: { id, type, payload } -> { id, result } | { id, error }.

// A glob, so the app still builds when the decoder hasn't been built.
const builds = import.meta.glob('./build/hevc.js');

// FFmpeg AVColorSpace -> VideoColorSpace matrix.
const MATRICES = {
  1: 'bt709',
  5: 'bt470bg',
  6: 'smpte170m',
  9: 'bt2020-ncl',
};

let api = null;

async function load() {
  if (api) return api;
  const loader = builds['./build/hevc.js'];
  if (!loader) throw new Error('The HEVC decoder has not been built');
  const { default: createModule } = await loader();
  const m = await createModule();
  const fn = (name, ret, args) => m.cwrap(name, ret, args);
  api = {
    m,
    init: fn('init_decoder', 'number', ['number', 'number']),
    configurePacket: fn('configure_packet', 'number', ['number', 'number']),
    sendPacket: fn('send_packet', 'number', ['number', 'number', 'number']),
    sendFlush: fn('send_flush', 'number', ['number']),
    receiveFrame: fn('receive_frame', 'number', ['number']),
    output: fn('get_output', 'number', ['number']),
    outputSize: fn('get_output_size', 'number', ['number']),
    width: fn('get_width', 'number', ['number']),
    height: fn('get_height', 'number', ['number']),
    pts: fn('get_pts', 'number', ['number']),
    duration: fn('get_duration', 'number', ['number']),
    matrix: fn('get_matrix', 'number', ['number']),
    fullRange: fn('get_full_range', 'number', ['number']),
    reset: fn('reset_decoder', null, ['number']),
    close: fn('close_decoder', null, ['number']),
  };
  return api;
}

function receiveFrames(ctx) {
  const frames = [];
  for (;;) {
    const ret = api.receiveFrame(ctx);
    if (ret < 0) throw new Error(`HEVC decoding failed (${ret})`);
    if (ret === 0) return frames;
    const pointer = api.output(ctx);
    frames.push({
      data: api.m.HEAPU8.slice(pointer, pointer + api.outputSize(ctx)).buffer,
      width: api.width(ctx),
      height: api.height(ctx),
      timestamp: api.pts(ctx) / 1e6,
      duration: api.duration(ctx) / 1e6,
      colorSpace: {
        matrix: MATRICES[api.matrix(ctx)] ?? 'bt709',
        fullRange: Boolean(api.fullRange(ctx)),
      },
    });
  }
}

const handlers = {
  async probe() {
    await load();
    return true;
  },
  async init({ description }) {
    await load();
    let pointer = 0;
    let size = 0;
    if (description) {
      size = description.byteLength;
      pointer = api.m._malloc(size);
      api.m.HEAPU8.set(new Uint8Array(description), pointer);
    }
    const ctx = api.init(pointer, size);
    if (pointer) api.m._free(pointer);
    if (!ctx) throw new Error('Could not start the HEVC decoder');
    return ctx;
  },
  decode({ ctx, data, timestamp, duration }) {
    const bytes = new Uint8Array(data);
    const pointer = api.configurePacket(ctx, bytes.length);
    if (!pointer) throw new Error('Out of memory');
    api.m.HEAPU8.set(bytes, pointer);
    const ret = api.sendPacket(
      ctx,
      Math.round(timestamp * 1e6),
      Math.round(duration * 1e6),
    );
    // Corrupt packets are skipped rather than ending playback.
    if (ret < 0 && ret !== -1094995529 /* AVERROR_INVALIDDATA */) {
      throw new Error(`HEVC decoding failed (${ret})`);
    }
    return receiveFrames(ctx);
  },
  flush({ ctx }) {
    api.sendFlush(ctx);
    const frames = receiveFrames(ctx);
    api.reset(ctx);
    return frames;
  },
  close({ ctx }) {
    api.close(ctx);
  },
};

self.onmessage = async ({ data: { id, type, payload } }) => {
  try {
    const result = await handlers[type](payload);
    const transfer = Array.isArray(result) ? result.map(f => f.data) : [];
    self.postMessage({ id, result }, transfer);
  } catch (error) {
    self.postMessage({ id, error: error?.message ?? String(error) });
  }
};
