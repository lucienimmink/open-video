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
//
// Files with more than one audio or video track play here too: the <video>
// element can't switch tracks in Chrome. The player lists them and switches
// while playing (selectAudioTrack, selectVideoTrack).
import {
  ALL_FORMATS,
  AudioBufferSink,
  BlobSource,
  CanvasSink,
  EncodedPacketSink,
  Input,
} from 'mediabunny';

// Audio codecs browsers can't decode natively but Mediabunny can, with the
// @mediabunny/ac3 extension.
const WASM_AUDIO_CODECS = new Set(['ac3', 'eac3']);
const NATIVE_CONTAINERS = new Set(['mp4', 'webm', 'matroska', 'quicktime']);
// How far ahead audio is scheduled.
const AUDIO_LOOKAHEAD = 1;
const TIMEUPDATE_INTERVAL = 250;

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

const openInput = file =>
  new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });

// Decides, from the file's headers, whether it needs WebCodecs. Native
// playback is preferred whenever it works.
export async function needsWebCodecs(file) {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) return false;
    const format = (await input.getFormat()).name.toLowerCase();
    const audio = await input.getPrimaryAudioTrack();
    if (audio && WASM_AUDIO_CODECS.has(await audio.getCodec())) return true;
    if ((await input.getAudioTracks()).length > 1) return true;
    if ((await input.getVideoTracks()).length > 1) return true;
    const video = await input.getPrimaryVideoTrack();
    if (video && (await useSoftwareHevc(video))) return true;
    return ![...NATIVE_CONTAINERS].some(name => format.includes(name));
  } catch {
    return false;
  } finally {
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
      duration: await input.computeDuration(),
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

// What the app needs to know about a track, to list it.
async function describeTrack(track, number) {
  const info = {
    track,
    number,
    name: await track.getName(),
    language: await track.getLanguageCode(),
    codec: await track.getCodec(),
    disposition: await track.getDisposition(),
  };
  if (track.isAudioTrack()) {
    info.channels = await track.getNumberOfChannels();
  } else {
    info.width = await track.getDisplayWidth();
    info.height = await track.getDisplayHeight();
  }
  return info;
}

const describeTracks = tracks =>
  Promise.all(tracks.map((track, i) => describeTrack(track, i + 1)));

// Whether an audio track can be played, registering the WebAssembly AC-3
// decoder first if it needs it.
async function canPlayAudio(track) {
  if (WASM_AUDIO_CODECS.has(await track.getCodec())) await registerAc3();
  return track.canDecode();
}

const decoderName = wasm => (wasm ? 'WebAssembly (FFmpeg)' : 'WebCodecs');

export class WebCodecsPlayer extends EventTarget {
  // Returns a player, or null when the file can't be played this way.
  // `preferSoftware` decodes HEVC in software even when the browser claims
  // it can: Chromium can pass the trial decode and still fail later.
  static async open(file, { preferSoftware = false } = {}) {
    const input = openInput(file);
    try {
      if (!(await input.canRead())) throw new Error('Unreadable');
      const videoTrack = await input.getPrimaryVideoTrack();
      if (!videoTrack) throw new Error('No video');
      const softwareVideo = await useSoftwareHevc(videoTrack, preferSoftware);
      if (!softwareVideo && !(await canDecodeNatively(videoTrack)))
        throw new Error('No decoder');
      let audioTrack = await input.getPrimaryAudioTrack();
      if (audioTrack && !(await canPlayAudio(audioTrack))) audioTrack = null;

      const tracks = audioTrack ? [videoTrack, audioTrack] : [videoTrack];
      const start = await input.getFirstTimestamp(tracks);
      const end = await input.computeDuration(tracks);
      const videoTracks = await describeTracks(await input.getVideoTracks());
      const audioTracks = await describeTracks(await input.getAudioTracks());
      const player = new WebCodecsPlayer(input, {
        videoTracks,
        audioTracks,
        videoIndex: videoTracks.findIndex(info => info.track === videoTrack),
        audioIndex: audioTracks.findIndex(info => info.track === audioTrack),
        start,
        end,
      });
      // For the debug panel.
      player.decoders = {
        video: decoderName(softwareVideo),
        audio: audioTrack
          ? decoderName(WASM_AUDIO_CODECS.has(await audioTrack.getCodec()))
          : 'none',
      };
      return player;
    } catch {
      input.dispose();
      return null;
    }
  }

  #input;
  #videoTracks;
  #audioTracks;
  #videoIndex;
  #audioIndex;
  #videoSink;
  #audioSink;
  #canvas = document.createElement('canvas');
  #context = this.#canvas.getContext('2d');
  #audioContext = new AudioContext();
  #audioOutput = this.#audioContext.createMediaStreamDestination();
  #start;
  #end;
  #playing = false;
  #ended = false;
  // Media time (in the file's own timestamps) at #contextStart.
  #position;
  #contextStart = 0;
  #videoIterator = null;
  #nextFrame = null;
  #audioIterator = null;
  #audioNodes = new Set();
  #generation = 0;
  #frameRequest = 0;
  #lastTimeupdate = 0;
  #destroyed = false;
  #framesDrawn = 0;
  #framesLate = 0;

  constructor(
    input,
    { videoTracks, audioTracks, videoIndex, audioIndex, start, end },
  ) {
    super();
    this.#input = input;
    this.#videoTracks = videoTracks;
    this.#audioTracks = audioTracks;
    this.#videoIndex = videoIndex;
    this.#audioIndex = audioIndex;
    this.#start = start;
    this.#end = end;
    this.#position = start;
    const video = videoTracks[videoIndex];
    this.#canvas.width = video.width;
    this.#canvas.height = video.height;
    this.#videoSink = new CanvasSink(video.track, { poolSize: 2 });
    const audio = audioTracks[audioIndex];
    this.#audioSink = audio ? new AudioBufferSink(audio.track) : null;
    this.#audioContext.suspend();
  }

  // The file's tracks: { number, name, language, codec, disposition,
  // channels or width and height, selected }.
  get videoTracks() {
    return this.#listTracks(this.#videoTracks, this.#videoIndex);
  }
  get audioTracks() {
    return this.#listTracks(this.#audioTracks, this.#audioIndex);
  }

  #listTracks(tracks, selectedIndex) {
    return tracks.map(({ track, ...info }, index) => ({
      ...info,
      selected: index === selectedIndex,
    }));
  }

  // Switches to another audio track, at the same moment. Resolves whether
  // it plays: false when it can't be decoded.
  async selectAudioTrack(index) {
    const info = this.#audioTracks[index];
    if (!info) return false;
    if (index === this.#audioIndex) return true;
    if (!(await canPlayAudio(info.track))) return false;
    this.#stopAudio();
    this.#restartClock();
    this.#audioIndex = index;
    this.#audioSink = new AudioBufferSink(info.track);
    this.decoders.audio = decoderName(WASM_AUDIO_CODECS.has(info.codec));
    if (this.#playing) this.#startAudio();
    return true;
  }

  // Switches to another video track, at the same moment. Resolves whether
  // it plays.
  async selectVideoTrack(index) {
    const info = this.#videoTracks[index];
    if (!info) return false;
    if (index === this.#videoIndex) return true;
    const software = await useSoftwareHevc(info.track);
    if (!software && !(await canDecodeNatively(info.track))) return false;
    this.#restartClock();
    this.#videoIndex = index;
    this.#canvas.width = info.width;
    this.#canvas.height = info.height;
    this.#videoSink = new CanvasSink(info.track, { poolSize: 2 });
    this.decoders.video = decoderName(software);
    await this.#startVideo();
    this.#emit('resize');
    return true;
  }

  // Makes now the clock's reference point, without moving it: what's
  // started from #position next continues where playback is.
  #restartClock() {
    if (!this.#playing) return;
    this.#position = this.#mediaTime();
    this.#contextStart = this.#audioContext.currentTime;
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
  get duration() {
    return this.#end - this.#start;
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
  get hasAudio() {
    return Boolean(this.#audioSink);
  }
  get playbackRate() {
    return 1;
  }
  get currentTime() {
    return this.#mediaTime() - this.#start;
  }
  set currentTime(value) {
    this.#seek(value + this.#start);
  }
  fastSeek(value) {
    this.currentTime = value;
  }

  // Draws the first frame and announces the metadata.
  async load() {
    await this.#startVideo();
    this.#emit('loadedmetadata');
  }

  async play() {
    if (this.#playing || this.#destroyed) return;
    if (this.#ended) {
      this.#ended = false;
      this.#position = this.#start;
      await this.#startVideo();
    }
    await this.#audioContext.resume();
    this.#contextStart = this.#audioContext.currentTime;
    this.#playing = true;
    this.#startAudio();
    this.#frameRequest = requestAnimationFrame(this.#render);
    this.#emit('play');
  }

  pause() {
    if (!this.#playing) return;
    this.#position = this.#mediaTime();
    this.#playing = false;
    cancelAnimationFrame(this.#frameRequest);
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
    if (!this.#playing) return this.#position;
    const elapsed = this.#audioContext.currentTime - this.#contextStart;
    return Math.min(this.#position + elapsed, this.#end);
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
      if (first) this.#draw(first);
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
        const frame = (await this.#videoIterator.next()).value;
        if (!frame || generation !== this.#generation) return;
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
    if (now - this.#lastTimeupdate >= TIMEUPDATE_INTERVAL) {
      this.#lastTimeupdate = now;
      this.#emit('timeupdate');
    }
    if (time >= this.#end) {
      this.pause();
      this.#ended = true;
      this.#emit('ended');
      return;
    }
    this.#frameRequest = requestAnimationFrame(this.#render);
  };

  async #startAudio() {
    if (!this.#audioSink) return;
    const generation = this.#generation;
    const iterator = this.#audioSink.buffers(this.#position);
    this.#audioIterator = iterator;
    try {
      for await (const { buffer, timestamp } of iterator) {
        if (!this.#playing || generation !== this.#generation) break;
        this.#schedule(buffer, timestamp);
        // Stay at most AUDIO_LOOKAHEAD seconds ahead of playback.
        while (
          this.#playing &&
          timestamp - this.#mediaTime() > AUDIO_LOOKAHEAD
        ) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
    } catch (error) {
      this.#fail(error);
    }
  }

  #schedule(buffer, timestamp) {
    const startAt = this.#contextStart + timestamp - this.#position;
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
