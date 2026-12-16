// Changes the speed of audio without changing its pitch, for the WebCodecs
// player (the <video> element does this by itself). WSOLA: the audio is cut
// into overlapping frames, taken from the input `rate` times faster than
// they are laid down in the output. Each frame is shifted a little, to where
// it best continues the frame before it, so the waveforms line up and the
// result has no audible seams.
//
// Streaming: push() takes the next stretch of input and returns the output
// that is ready. Output sample n corresponds to input sample n × rate.

const FRAME_SECONDS = 0.04;
const TOLERANCE_SECONDS = 0.01;

const concat = (a, b) => {
  if (!a.length) return b;
  const joined = new Float32Array(a.length + b.length);
  joined.set(a);
  joined.set(b, a.length);
  return joined;
};

export class TimeStretcher {
  #rate;
  #frame;
  #hop;
  #tolerance;
  #window;
  // Input not used up yet, per channel, plus a mix of all channels to
  // compare waveforms with. #inputStart is the index of their first sample
  // in the whole input.
  #input;
  #mix = new Float32Array(0);
  #inputStart = 0;
  // Where in the input the next frame should start, before shifting.
  #analysis = 0;
  // Where the previous frame started, or null before the first.
  #previous = null;
  // The second half of the previous frame, to add to the next one.
  #tail;

  constructor(channels, sampleRate, rate) {
    this.#rate = rate;
    this.#hop = Math.max(1, Math.round((sampleRate * FRAME_SECONDS) / 2));
    this.#frame = this.#hop * 2;
    this.#tolerance = Math.round(sampleRate * TOLERANCE_SECONDS);
    // A Hann window: at half-frame overlap, the windows add up to exactly 1.
    this.#window = Float32Array.from(
      { length: this.#frame },
      (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / this.#frame),
    );
    this.#input = Array.from({ length: channels }, () => new Float32Array(0));
    this.#tail = Array.from(
      { length: channels },
      () => new Float32Array(this.#hop),
    );
  }

  // Takes the next input (one Float32Array per channel) and returns the
  // output that is ready (one per channel, possibly empty).
  push(channels) {
    if (this.#rate === 1) return channels;
    this.#append(channels);
    const outputs = [];
    let frameStart;
    while ((frameStart = this.#nextFrame()) !== null) {
      outputs.push(this.#overlapAdd(frameStart));
      this.#previous = frameStart;
      this.#analysis += this.#hop * this.#rate;
    }
    this.#trim();
    return this.#input.map((_, channel) => {
      const output = new Float32Array(outputs.length * this.#hop);
      outputs.forEach((hops, i) => output.set(hops[channel], i * this.#hop));
      return output;
    });
  }

  #append(channels) {
    const length = channels[0]?.length ?? 0;
    const mix = new Float32Array(length);
    this.#input = this.#input.map((pending, c) => {
      const data = channels[c] ?? channels[0];
      for (let i = 0; i < length; i++) mix[i] += data[i];
      return concat(pending, data);
    });
    this.#mix = concat(this.#mix, mix);
  }

  get #inputEnd() {
    return this.#inputStart + this.#mix.length;
  }

  // Where the next frame starts in the input, or null if it needs more input.
  #nextFrame() {
    const nominal = Math.round(this.#analysis);
    if (this.#previous === null) {
      return nominal + this.#frame <= this.#inputEnd ? nominal : null;
    }
    const from = Math.max(this.#inputStart, nominal - this.#tolerance);
    const to = nominal + this.#tolerance;
    const natural = this.#previous + this.#hop;
    if (
      to + this.#frame > this.#inputEnd ||
      natural + this.#hop > this.#inputEnd
    )
      return null;
    return this.#bestMatch(from, to, natural);
  }

  // The start, between `from` and `to`, whose first half looks most like
  // what followed the previous frame in the input (normalised
  // cross-correlation, every other sample for speed).
  #bestMatch(from, to, natural) {
    const mix = this.#mix;
    const offset = this.#inputStart;
    const reference = natural - offset;
    let best = from;
    let bestScore = -Infinity;
    for (let start = from; start <= to; start++) {
      const candidate = start - offset;
      let dot = 0;
      let energy = 1e-9;
      for (let i = 0; i < this.#hop; i += 2) {
        const x = mix[candidate + i];
        dot += x * mix[reference + i];
        energy += x * x;
      }
      const score = dot / Math.sqrt(energy);
      if (score > bestScore) {
        bestScore = score;
        best = start;
      }
    }
    return best;
  }

  // Windows the frame at `start` and returns one hop of finished output per
  // channel: the previous frame's tail plus this frame's first half.
  #overlapAdd(start) {
    const at = start - this.#inputStart;
    const hop = this.#hop;
    const window = this.#window;
    return this.#input.map((data, c) => {
      const tail = this.#tail[c];
      const output = new Float32Array(hop);
      for (let i = 0; i < hop; i++) {
        output[i] = tail[i] + data[at + i] * window[i];
        tail[i] = data[at + hop + i] * window[hop + i];
      }
      return output;
    });
  }

  // Drops input that no later frame can reach.
  #trim() {
    const keepFrom = Math.min(
      Math.round(this.#analysis) - this.#tolerance,
      this.#previous === null ? Infinity : this.#previous + this.#hop,
    );
    const drop = Math.min(keepFrom - this.#inputStart, this.#mix.length);
    if (drop <= 0) return;
    this.#input = this.#input.map(data => data.slice(drop));
    this.#mix = this.#mix.slice(drop);
    this.#inputStart += drop;
  }
}
