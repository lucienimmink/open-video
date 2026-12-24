// Reads a file's sound as 16 kHz mono, which is what the models expect.
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny';
import { RATE } from './rate.js';

// Filter values per input sample.
const TABLE = 256;

// Resamples a stream of mono blocks with a windowed sinc filter.
class Resampler {
  #step;
  #half;
  #table;
  #pending = new Float32Array(0);
  // Position of the next output sample, in input samples from #pending's start.
  #at;

  constructor(from) {
    this.#step = from / RATE;
    const cutoff = Math.min(1, RATE / from) * 0.95;
    this.#half = Math.ceil(16 / cutoff);
    const size = this.#half * TABLE;
    this.#table = new Float32Array(size + 2);
    for (let i = 0; i <= size; i++) {
      const x = i / TABLE;
      const sinc = x ? Math.sin(Math.PI * x * cutoff) / (Math.PI * x) : cutoff;
      this.#table[i] =
        sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / this.#half));
    }
    this.#pending = new Float32Array(this.#half);
    this.#at = this.#half;
  }

  push(block) {
    const input = new Float32Array(this.#pending.length + block.length);
    input.set(this.#pending);
    input.set(block, this.#pending.length);
    const out = [];
    while (this.#at + this.#half < input.length) {
      const first = Math.ceil(this.#at - this.#half);
      let sum = 0;
      for (let i = Math.max(0, first); i < this.#at + this.#half; i++)
        sum +=
          input[i] * this.#table[Math.round(Math.abs(i - this.#at) * TABLE)];
      out.push(sum);
      this.#at += this.#step;
    }
    const keep = Math.max(0, Math.floor(this.#at - this.#half));
    this.#pending = input.slice(keep);
    this.#at -= keep;
    return out;
  }
}

export class AudioReader {
  #input;
  #track;
  #sink;
  #origin;

  // `origin` is the file's own time at which the player's clock is 0.
  static async open(file, origin = 0) {
    const reader = new AudioReader();
    reader.#origin = origin;
    reader.#input = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(file),
    });
    reader.#track = await reader.#input.getPrimaryAudioTrack();
    if (!reader.#track) throw new Error('the video has no sound');
    const codec = await reader.#track.getCodec();
    if (codec === 'ac3' || codec === 'eac3')
      (await import('@mediabunny/ac3')).registerAc3Decoder();
    if (!(await reader.#track.canDecode()))
      throw new Error(`this browser can't decode its sound (${codec})`);
    reader.#sink = new AudioSampleSink(reader.#track);
    reader.duration = (await reader.#track.computeDuration()) - origin;
    return reader;
  }

  // The sound from `start` to `end`, in seconds. Gaps are silent.
  async read(start, end) {
    const out = new Float32Array(Math.max(0, Math.round((end - start) * RATE)));
    let resampler;
    let offset;
    for await (const sample of this.#sink.samples(
      start + this.#origin,
      end + this.#origin,
    )) {
      const { numberOfFrames, numberOfChannels, sampleRate, timestamp } =
        sample;
      const mono = new Float32Array(numberOfFrames);
      const plane = new Float32Array(numberOfFrames);
      for (let c = 0; c < numberOfChannels; c++) {
        sample.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
        for (let i = 0; i < numberOfFrames; i++)
          mono[i] += plane[i] / numberOfChannels;
      }
      sample.close();
      resampler ??= new Resampler(sampleRate);
      offset ??= Math.round((timestamp - this.#origin - start) * RATE);
      for (const value of resampler.push(mono)) {
        if (offset >= 0 && offset < out.length) out[offset] = value;
        offset++;
      }
    }
    return out;
  }

  close() {
    this.#input.dispose();
  }
}
