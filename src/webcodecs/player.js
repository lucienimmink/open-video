// WebCodecs playback for files the <video> element can't open by itself:
// containers it doesn't read (MPEG-TS), audio it can't decode (AC-3 and
// E-AC-3, decoded in WebAssembly) and HEVC video on devices without a
// hardware decoder (decoded in WebAssembly, see ./hevc/). Mediabunny demuxes the file and drives the
// WebCodecs decoders.
//
// Decoded frames are drawn on a canvas and audio goes through Web Audio. Both
// are piped into the page's <video> element as a MediaStream, so fullscreen,
// picture-in-picture, volume and audio output selection keep working as they
// do for native playback. Transport (play, pause, seek, time) goes through
// this player, which mimics the parts of HTMLMediaElement the app uses.
import {
  ALL_FORMATS,
  AudioBufferSink,
  BlobSource,
  CanvasSink,
  EncodedPacketSink,
  Input,
  UrlSource,
} from 'mediabunny';
import { nextFrame, wait } from './ticker.js';
import { TimeStretcher } from './time-stretch.js';
import { isStream } from '../lib/streams.js';

// Audio codecs browsers can't decode natively but Mediabunny can, with the
// @mediabunny/ac3 extension.
const WASM_AUDIO_CODECS = new Set(['ac3', 'eac3']);
const NATIVE_CONTAINERS = new Set(['mp4', 'webm', 'matroska', 'quicktime']);
// How far ahead audio is scheduled, in seconds of playback.
const AUDIO_LOOKAHEAD = 1;
// Audio further from where it should be than this is moved into place:
// gaps are filled with silence.
const AUDIO_GAP = 0.02;
const TIMEUPDATE_INTERVAL = 250;
// How often to look how much of a live stream is ready.
const BUFFER_INTERVAL = 1000;
// Streams wait for data when the next frame is this late, in seconds.
const STALL_AFTER = 0.5;
// Live streams start this many playlist refreshes behind the newest video,
// as the HLS specification advises, so there is some to play while waiting.
const LIVE_DELAY = 3;
// A longer jump in a live stream's timestamps than this is skipped.
const LIVE_GAP = 2;
// How often a failed request is tried again: a stream that doesn't open
// should say so soon, one that plays should survive a bad connection.
const OPEN_RETRIES = 1;
const PLAY_RETRIES = 8;

let ac3Registered = null;
const registerAc3 = () =>
  (ac3Registered ??= import('@mediabunny/ac3').then(m =>
    m.registerAc3Decoder(),
  ));

// HEVC without a hardware decoder: decode in software (./hevc/), if that
// decoder has been built. Registered only when needed, so hardware decoding
// wins where it exists, unless software decoding is `preferred` because the
// hardware decoder has already failed.
async function useSoftwareHevc(videoTrack, preferred = false) {
  if ((await videoTrack.getCodec()) !== 'hevc') return false;
  if (!preferred && (await canDecodeNatively(videoTrack))) return false;
  const { registerHevcDecoder } = await import('./hevc/decoder.js');
  return registerHevcDecoder();
}

// Decodes the first keyframe to find out for sure. Asking isn't enough:
// Mediabunny's canDecode() and Chromium's isConfigSupported() can both say
// yes to HEVC on Linux, after which configure() fails.
async function canDecodeNatively(videoTrack) {
  const config = await videoTrack.getDecoderConfig();
  if (!config || !(await VideoDecoder.isConfigSupported(config)).supported)
    return false;
  const packet = await new EncodedPacketSink(videoTrack).getFirstKeyPacket();
  if (!packet) return false;
  let decoded = false;
  const decoder = new VideoDecoder({
    output: frame => {
      decoded = true;
      frame.close();
    },
    error: () => {},
  });
  try {
    decoder.configure(config);
    decoder.decode(packet.toEncodedVideoChunk());
    await decoder.flush();
    return decoded;
  } catch {
    return false;
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
}

// Servers of live streams (AceStream's engine too) can fail for a moment.
// Mediabunny only tries again when a request throws.
async function fetchStream(url, options) {
  const response = await fetch(url, options);
  if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
  return response;
}

// `connection.opened` is set by the caller once a stream has opened.
const openInput = (file, connection = {}) =>
  new Input({
    formats: ALL_FORMATS,
    source: isStream(file)
      ? new UrlSource(file.playUrl, {
          fetchFn: fetchStream,
          getRetryDelay: attempts =>
            attempts > (connection.opened ? PLAY_RETRIES : OPEN_RETRIES)
              ? null
              : Math.min(2 ** (attempts - 1) / 2, 5),
          // A failed read-ahead; a read that needs the data fails by itself.
          handleUnhandledError: () => {},
        })
      : new BlobSource(file),
  });

// Closes the input when `signal` aborts, which ends its requests. Returns a
// function that stops listening.
function closeOnAbort(input, signal) {
  const close = () => input.dispose();
  if (signal?.aborted) close();
  signal?.addEventListener('abort', close);
  return () => signal?.removeEventListener('abort', close);
}

// Decides, from the file's headers, whether it needs WebCodecs. Native
// playback is preferred whenever it works. Null when it can't be read, as
// with streams from sites that don't let other sites read them.
export async function needsWebCodecs(file, signal) {
  const input = openInput(file);
  const stopListening = closeOnAbort(input, signal);
  try {
    if (!(await input.canRead())) return null;
    const format = (await input.getFormat()).name.toLowerCase();
    const audio = await input.getPrimaryAudioTrack();
    if (audio && WASM_AUDIO_CODECS.has(await audio.getCodec())) return true;
    const video = await input.getPrimaryVideoTrack();
    if (video && (await useSoftwareHevc(video))) return true;
    return ![...NATIVE_CONTAINERS].some(name => format.includes(name));
  } catch {
    return null;
  } finally {
    stopListening();
    input.dispose();
  }
}

// Technical details about a file, for the debug panel.
export async function describeFile(file) {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) return null;
    const info = {
      container: (await input.getFormat()).name,
      duration: await input.computeDuration(undefined, { skipLiveWait: true }),
      video: null,
      audio: null,
    };
    const video = await input.getPrimaryVideoTrack();
    if (video) {
      const stats = await video.computePacketStats(100);
      info.video = {
        codec:
          (await video.getCodecParameterString()) ?? (await video.getCodec()),
        width: await video.getDisplayWidth(),
        height: await video.getDisplayHeight(),
        frameRate: stats.averagePacketRate,
        bitrate: stats.averageBitrate,
        hdr: await video.hasHighDynamicRange(),
      };
    }
    const audio = await input.getPrimaryAudioTrack();
    if (audio) {
      const stats = await audio.computePacketStats(100);
      info.audio = {
        codec:
          (await audio.getCodecParameterString()) ?? (await audio.getCodec()),
        channels: await audio.getNumberOfChannels(),
        sampleRate: await audio.getSampleRate(),
        bitrate: stats.averageBitrate,
      };
    }
    info.trackCount = (await input.getTracks()).length;
    return info;
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

// How far behind the newest video a live stream plays, in seconds. With that
// much ready to play, its buffer is full.
const liveDelay = async track =>
  LIVE_DELAY * ((await track.getLiveRefreshInterval()) ?? 0);

// Where to start in a live stream: a little before its newest video.
async function liveStart(track) {
  const delay = await liveDelay(track);
  const newest = await track.computeDuration({ skipLiveWait: true });
  const oldest = await track.getFirstTimestamp();
  return Math.max(oldest, newest - delay);
}

export class WebCodecsPlayer extends EventTarget {
  // Returns a player, or null when the file can't be played this way.
  // `preferSoftware` decodes HEVC in software even when the browser claims
  // it can: Chromium can pass the trial decode and still fail later.
  static async open(file, { preferSoftware = false, signal } = {}) {
    const connection = {};
    const input = openInput(file, connection);
    const stopListening = closeOnAbort(input, signal);
    try {
      if (!(await input.canRead())) throw new Error('Unreadable');
      const videoTrack = await input.getPrimaryVideoTrack();
      if (!videoTrack) throw new Error('No video');
      const softwareVideo = await useSoftwareHevc(videoTrack, preferSoftware);
      if (!softwareVideo && !(await canDecodeNatively(videoTrack)))
        throw new Error('No decoder');
      let audioTrack = await videoTrack.getPrimaryPairableAudioTrack();
      const wasmAudio =
        audioTrack && WASM_AUDIO_CODECS.has(await audioTrack.getCodec());
      if (wasmAudio) await registerAc3();
      if (audioTrack && !(await audioTrack.canDecode())) audioTrack = null;

      const tracks = audioTrack ? [videoTrack, audioTrack] : [videoTrack];
      const live = await videoTrack.isLive();
      const start = live
        ? await liveStart(videoTrack)
        : await input.getFirstTimestamp(tracks);
      const player = new WebCodecsPlayer(input, videoTrack, audioTrack, {
        start,
        end: live ? Infinity : await input.computeDuration(tracks),
        live,
        fullBuffer: live ? await liveDelay(videoTrack) : 0,
        waits: isStream(file),
        width: await videoTrack.getDisplayWidth(),
        height: await videoTrack.getDisplayHeight(),
      });
      connection.opened = true;
      // For the debug panel.
      player.decoders = {
        video: softwareVideo ? 'WebAssembly (FFmpeg)' : 'WebCodecs',
        audio: !audioTrack
          ? 'none'
          : wasmAudio
            ? 'WebAssembly (FFmpeg)'
            : 'WebCodecs',
      };
      return player;
    } catch {
      input.dispose();
      return null;
    } finally {
      stopListening();
    }
  }

  #input;
  #videoTrack;
  #videoSink;
  #audioSink;
  #canvas = document.createElement('canvas');
  #context = this.#canvas.getContext('2d');
  #audioContext = new AudioContext();
  #audioOutput = this.#audioContext.createMediaStreamDestination();
  #start;
  #end;
  #live;
  // Live: the end of the video that is ready, and how much makes a full buffer.
  #newest;
  #fullBuffer;
  #lastBufferCheck = 0;
  // Whether to wait for late data (streams) instead of playing on without.
  #waits;
  #stalled = false;
  // Whether a frame is being fetched, and the time of the last one that was.
  #fetching = false;
  #lastFrameTime;
  // A live stream goes on while it's paused: it continues at the newest video.
  #outdated = false;
  #playing = false;
  #ended = false;
  #rate = 1;
  // Media time (in the file's own timestamps) at #contextStart.
  #position;
  #contextStart = 0;
  #videoIterator = null;
  #nextFrame = null;
  #audioIterator = null;
  #audioNodes = new Set();
  #generation = 0;
  #cancelFrame = () => {};
  #lastTimeupdate = 0;
  #destroyed = false;
  #framesDrawn = 0;
  #framesLate = 0;

  constructor(
    input,
    videoTrack,
    audioTrack,
    { start, end, live, fullBuffer, waits, width, height },
  ) {
    super();
    this.#input = input;
    this.#videoTrack = videoTrack;
    this.#live = live;
    this.#fullBuffer = fullBuffer;
    this.#newest = start;
    this.#waits = waits;
    this.#start = start;
    this.#end = end;
    this.#position = this.#lastFrameTime = start;
    this.#canvas.width = width;
    this.#canvas.height = height;
    this.#videoSink = new CanvasSink(videoTrack, { poolSize: 2 });
    this.#audioSink = audioTrack ? new AudioBufferSink(audioTrack) : null;
    this.#audioContext.suspend();
  }

  // The stream to show in the <video> element.
  get stream() {
    return new MediaStream([
      ...this.#canvas.captureStream().getVideoTracks(),
      ...this.#audioOutput.stream.getAudioTracks(),
    ]);
  }

  get videoWidth() {
    return this.#canvas.width;
  }
  get videoHeight() {
    return this.#canvas.height;
  }
  // Infinity for a live stream, like the element's.
  get duration() {
    return this.#end - this.#start;
  }
  // Where the file's own time starts; the player's starts at 0.
  get startTime() {
    return this.#start;
  }
  get paused() {
    return !this.#playing;
  }
  get ended() {
    return this.#ended;
  }
  // Frames drawn, and how many of those were late (drawn as soon as decoded,
  // a sign the decoder can't keep up).
  get stats() {
    return { framesDrawn: this.#framesDrawn, framesLate: this.#framesLate };
  }
  // Seconds of a live stream that are ready to play next, and how many there
  // are when all is well. Null for other videos.
  get buffer() {
    if (!this.#live) return null;
    return {
      ahead: Math.max(0, this.#newest - this.#mediaTime()),
      full: this.#fullBuffer,
    };
  }
  get hasAudio() {
    return Boolean(this.#audioSink);
  }
  // Speed, like the element's: the audio keeps its pitch.
  get playbackRate() {
    return this.#rate;
  }
  set playbackRate(value) {
    // A live stream has nothing to play faster.
    if (value === this.#rate || this.#live) return;
    if (this.#playing) {
      // Goes on from here at the new speed; audio already scheduled was
      // stretched for the old one.
      this.#position = this.#mediaTime();
      this.#contextStart = this.#audioContext.currentTime;
      this.#stopAudio();
      this.#rate = value;
      this.#startAudio();
    } else {
      this.#rate = value;
    }
    this.#emit('ratechange');
  }
  get currentTime() {
    return this.#mediaTime() - this.#start;
  }
  set currentTime(value) {
    if (!this.#live) this.#seek(value + this.#start);
  }
  fastSeek(value) {
    this.currentTime = value;
  }

  // Draws the first frame and announces the metadata.
  async load() {
    await Promise.all([this.#startVideo(), this.#checkBuffer()]);
    this.#emit('loadedmetadata');
  }

  async play() {
    if (this.#playing || this.#destroyed) return;
    if (this.#ended) {
      this.#ended = false;
      this.#position = this.#start;
      await this.#startVideo();
    }
    if (this.#outdated) {
      this.#outdated = false;
      try {
        this.#position = await liveStart(this.#videoTrack);
      } catch (error) {
        this.#fail(error);
        return;
      }
      await this.#startVideo();
    }
    await this.#audioContext.resume();
    if (this.#playing || this.#destroyed) return;
    this.#contextStart = this.#audioContext.currentTime;
    this.#playing = true;
    this.#startAudio();
    this.#cancelFrame = nextFrame(this.#render);
    this.#emit('play');
  }

  pause() {
    if (!this.#playing) return;
    this.#position = this.#mediaTime();
    this.#playing = false;
    this.#stalled = false;
    this.#outdated = this.#live;
    this.#cancelFrame();
    this.#stopAudio();
    this.#audioContext.suspend();
    this.#emit('pause');
  }

  destroy() {
    this.#destroyed = true;
    this.pause();
    this.#generation++;
    this.#videoIterator?.return();
    this.#audioContext.close();
    this.#input.dispose();
  }

  #emit(type) {
    this.dispatchEvent(new Event(type));
  }

  // Decoding loops end with an error once the player is destroyed (the input
  // is disposed under them); only report errors while still in use.
  #fail(error) {
    if (this.#destroyed) return;
    this.error = error;
    this.pause();
    this.#emit('error');
  }

  #mediaTime() {
    if (!this.#playing || this.#stalled) return this.#position;
    const elapsed = this.#audioContext.currentTime - this.#contextStart;
    return Math.min(this.#position + elapsed * this.#rate, this.#end);
  }

  // Reads the playlist (again, when it's due), not the video itself.
  async #checkBuffer() {
    if (!this.#live) return;
    this.#lastBufferCheck = performance.now();
    try {
      const newest = await this.#videoTrack.getDurationFromMetadata({
        skipLiveWait: true,
      });
      if (newest !== null) this.#newest = newest;
    } catch {
      // Playback reports it, if it needs what couldn't be read.
    }
  }

  // Stops the clock until more of the stream arrives (#continue).
  #stall() {
    this.#position = Math.min(this.#lastFrameTime, this.#mediaTime());
    this.#stalled = true;
    this.#stopAudio();
    this.#emit('waiting');
  }

  // Plays on from `position`.
  #continue(position) {
    const waited = this.#stalled;
    this.#stopAudio();
    this.#stalled = false;
    this.#position = position;
    this.#contextStart = this.#audioContext.currentTime;
    this.#startAudio();
    if (waited) this.#emit('playing');
  }

  async #seek(time) {
    const target = Math.min(Math.max(time, this.#start), this.#end);
    const wasPlaying = this.#playing;
    if (wasPlaying) this.pause();
    this.#ended = false;
    this.#position = target;
    await this.#startVideo();
    this.#emit('seeked');
    this.#emit('timeupdate');
    if (wasPlaying) await this.play();
  }

  #draw(frame) {
    this.#context.drawImage(frame.canvas, 0, 0);
    this.#framesDrawn++;
  }

  async #startVideo() {
    const generation = ++this.#generation;
    try {
      await this.#videoIterator?.return();
      this.#videoIterator = this.#videoSink.canvases(this.#position);
      const first = (await this.#videoIterator.next()).value;
      if (generation !== this.#generation) return;
      if (first) {
        this.#draw(first);
        this.#lastFrameTime = first.timestamp;
      }
      this.#nextFrame = null;
    } catch (error) {
      this.#fail(error);
      return;
    }
    this.#queueNextFrame(generation);
  }

  // Fetches the next frame to show, drawing (and dropping) any that are late.
  async #queueNextFrame(generation) {
    try {
      while (generation === this.#generation) {
        this.#fetching = true;
        const frame = (await this.#videoIterator.next()).value;
        if (generation !== this.#generation) return;
        this.#fetching = false;
        if (!frame) {
          // A live stream that stopped, or a stream shorter than announced.
          if (this.#waits) this.#end = this.#lastFrameTime;
          return;
        }
        if (this.#playing) {
          const jumps =
            this.#live && frame.timestamp - this.#lastFrameTime > LIVE_GAP;
          if (jumps) this.#continue(frame.timestamp);
          else if (this.#stalled) this.#continue(this.#position);
        }
        this.#lastFrameTime = frame.timestamp;
        if (frame.timestamp > this.#mediaTime()) {
          this.#nextFrame = frame;
          return;
        }
        this.#draw(frame);
        if (this.#playing) this.#framesLate++;
      }
    } catch (error) {
      this.#fail(error);
    }
  }

  #render = () => {
    if (!this.#playing) return;
    const time = this.#mediaTime();
    if (this.#nextFrame && this.#nextFrame.timestamp <= time) {
      this.#draw(this.#nextFrame);
      this.#nextFrame = null;
      this.#queueNextFrame(this.#generation);
    }
    const now = performance.now();
    if (now - this.#lastBufferCheck >= BUFFER_INTERVAL) this.#checkBuffer();
    if (now - this.#lastTimeupdate >= TIMEUPDATE_INTERVAL) {
      this.#lastTimeupdate = now;
      this.#emit('timeupdate');
    }
    if (
      this.#waits &&
      !this.#stalled &&
      this.#fetching &&
      !this.#nextFrame &&
      time - this.#lastFrameTime > STALL_AFTER &&
      time < this.#end
    ) {
      this.#stall();
    }
    if (time >= this.#end) {
      this.pause();
      this.#ended = true;
      this.#emit('ended');
      return;
    }
    this.#cancelFrame = nextFrame(this.#render);
  };

  // Decodes audio from the current position and schedules it, stretched to
  // the playback rate. Output is laid end to end from #contextStart; the
  // input is kept in step with its timestamps (gaps become silence), so the
  // sound stays in sync with the video.
  async #startAudio() {
    if (!this.#audioSink) return;
    const iterator = this.#audioSink.buffers(this.#position);
    this.#audioIterator = iterator;
    const rate = this.#rate;
    const contextStart = this.#contextStart;
    let stretcher = null;
    let inputTime = this.#position;
    let outputTime = 0;
    try {
      for await (const { buffer, timestamp } of iterator) {
        if (!this.#playing || iterator !== this.#audioIterator) break;
        stretcher ??= new TimeStretcher(
          buffer.numberOfChannels,
          buffer.sampleRate,
          rate,
        );
        const input = alignAudio(buffer, timestamp, inputTime);
        inputTime = timestamp + buffer.duration;
        if (!input) continue;
        const output = stretcher.push(input);
        if (output[0].length) {
          this.#schedule(output, buffer.sampleRate, contextStart + outputTime);
          outputTime += output[0].length / buffer.sampleRate;
        }
        // Stay at most AUDIO_LOOKAHEAD seconds ahead of playback.
        while (
          this.#playing &&
          iterator === this.#audioIterator &&
          outputTime - (this.#audioContext.currentTime - contextStart) >
            AUDIO_LOOKAHEAD
        ) {
          await wait(100);
        }
      }
    } catch (error) {
      this.#fail(error);
    }
  }

  #schedule(channels, sampleRate, startAt) {
    const buffer = new AudioBuffer({
      numberOfChannels: channels.length,
      length: channels[0].length,
      sampleRate,
    });
    channels.forEach((data, c) => buffer.copyToChannel(data, c));
    const now = this.#audioContext.currentTime;
    const offset = Math.max(0, now - startAt);
    if (offset >= buffer.duration) return; // Too late; skip it.
    const node = this.#audioContext.createBufferSource();
    node.buffer = buffer;
    node.connect(this.#audioOutput);
    node.start(Math.max(startAt, now), offset);
    this.#audioNodes.add(node);
    node.onended = () => this.#audioNodes.delete(node);
  }

  #stopAudio() {
    this.#audioIterator?.return();
    this.#audioIterator = null;
    for (const node of this.#audioNodes) node.stop();
    this.#audioNodes.clear();
  }
}

// The samples of `buffer` (at `timestamp`) that follow on from `inputTime`:
// what came before is cut, and a gap is filled with silence. Null when
// nothing is left.
function alignAudio(buffer, timestamp, inputTime) {
  const { sampleRate, length, numberOfChannels } = buffer;
  const skip = Math.round((inputTime - timestamp) * sampleRate);
  if (skip >= length) return null;
  const gap = -skip > AUDIO_GAP * sampleRate ? -skip : 0;
  return Array.from({ length: numberOfChannels }, (_, c) => {
    const data = buffer.getChannelData(c).subarray(Math.max(0, skip));
    if (!gap) return data;
    const padded = new Float32Array(gap + data.length);
    padded.set(data, gap);
    return padded;
  });
}
