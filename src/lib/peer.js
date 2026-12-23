// Watching together: sends what plays from one browser straight to another
// with WebRTC.
//
// The browsers first exchange a few messages through a `channel` (see
// ./invite.js), which has send(to, message), close() and calls its onmessage:
//   viewer → host  { type: 'join', viewer, attempt }
//   host → viewer  { type: 'offer', attempt, sdp } or { type: 'full' }
//   viewer → host  { type: 'answer', viewer, attempt, sdp }
// The offer and answer hold everything needed to connect. A viewer who lost
// the connection joins again, with the next attempt.
//
// Once connected, a data channel tells the viewer what plays, and tells both
// when the other leaves.
export const HOST = 'host';
const MAX_VIEWERS = 4;
// In bits per second: for one viewer, and for all of them together, as each
// gets their own copy.
const MAX_VIDEO_BITRATE = 8_000_000;
const MAX_TOTAL_BITRATE = 12_000_000;
// WebRTC starts at 0.3 Mbit/s, with a blurred picture, and takes over ten
// seconds to work its way up. From here it's sharp at once; on a slower
// connection it goes down within a second or so.
const START_BITRATE = 4_000_000;
// A connection that is lost often comes back by itself within this time.
const RECOVERY_TIME = 4000;
// After that the viewer joins again: how long each attempt may take, and how
// long to go on.
const ATTEMPT_TIME = 15_000;
const RECONNECT_TIME = 90_000;
// How long to wait for a host who doesn't answer the first time.
const ANSWER_TIME = 5 * 60_000;
// Finding addresses can wait long for a network that doesn't answer.
const GATHERING_TIMEOUT = 3000;
const GATHERING_REST = 200;
// Tells a browser its own address on the internet. No video goes through it.
const CONFIGURATION = {
  iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
};

// Sends the current tracks to those who join. `onChange` is called with the
// number of connected viewers.
export function createHost(channel, { onChange = () => {} } = {}) {
  const viewers = new Map();
  let tracks = { video: null, audio: null };
  let info = {};
  let lastCount = 0;

  function countViewers() {
    const count = [...viewers.values()].filter(
      ({ connection }) => connection.connectionState === 'connected',
    ).length;
    if (count !== lastCount) onChange((lastCount = count));
  }

  // Each viewer's share of the upload.
  const shareOfBitrate = () =>
    Math.min(MAX_VIDEO_BITRATE, Math.floor(MAX_TOTAL_BITRATE / viewers.size));

  function divideBitrate() {
    const maxBitrate = shareOfBitrate();
    for (const { video } of viewers.values()) {
      const parameters = video.getParameters();
      if (!parameters.encodings?.length) continue;
      parameters.encodings[0].maxBitrate = maxBitrate;
      // By default, video gets smaller to keep every frame.
      parameters.degradationPreference = 'balanced';
      // Refused while still connecting: it's done again after that.
      video.setParameters(parameters).catch(() => {});
    }
  }

  function drop(id) {
    const viewer = viewers.get(id);
    viewers.delete(id);
    viewer?.connection.close();
    divideBitrate();
    countViewers();
  }

  async function join(id, attempt) {
    drop(id);
    // A lost viewer doesn't keep the place.
    for (const [other, { connection }] of viewers)
      if (connection.connectionState === 'disconnected') drop(other);
    if (viewers.size >= MAX_VIEWERS) {
      await channel.send(id, { type: 'full' });
      return;
    }
    const connection = new RTCPeerConnection(CONFIGURATION);
    const sender = (kind, options) =>
      connection.addTransceiver(tracks[kind] ?? kind, {
        direction: 'sendonly',
        ...options,
      }).sender;
    const data = connection.createDataChannel('info');
    const viewer = {
      attempt,
      connection,
      data,
      video: sender('video', {
        sendEncodings: [{ maxBitrate: MAX_VIDEO_BITRATE }],
      }),
      audio: sender('audio'),
    };
    viewers.set(id, viewer);
    const dropThis = () => viewers.get(id) === viewer && drop(id);
    data.onopen = () => data.send(JSON.stringify(info));
    data.onclose = dropThis;
    connection.onconnectionstatechange = () => {
      const { connectionState: state } = connection;
      if (state === 'failed') dropThis();
      if (state === 'connected') divideBitrate();
      // They will want to come back.
      if (state === 'disconnected') channel.hurry();
      countViewers();
    };
    await connection.setLocalDescription();
    await gathered(connection);
    const { sdp } = connection.localDescription;
    await channel.send(id, { type: 'offer', attempt, sdp });
  }

  channel.onmessage = async ({ type, viewer, attempt, sdp }) => {
    try {
      if (type === 'join') await join(viewer, attempt);
      const known = viewers.get(viewer);
      if (type === 'answer' && known?.attempt === attempt)
        await known.connection.setRemoteDescription({
          type,
          sdp: withStartBitrate(sdp, Math.min(START_BITRATE, shareOfBitrate())),
        });
    } catch {
      // They can try again.
      drop(viewer);
    }
  };

  return {
    // Another video, or the same one with another player: viewers stay
    // connected and see the new tracks.
    async setTracks(video, audio) {
      tracks = { video: video ?? null, audio: audio ?? null };
      // It's video, not a shared screen.
      if (video) video.contentHint = 'motion';
      await Promise.all(
        [...viewers.values()].flatMap(viewer => [
          viewer.video.replaceTrack(tracks.video),
          viewer.audio.replaceTrack(tracks.audio),
        ]),
      );
    },
    // What to tell viewers about the video, see ../app/together.js.
    setInfo(value) {
      info = value;
      for (const { data } of viewers.values())
        if (data.readyState === 'open') data.send(JSON.stringify(info));
    },
    close() {
      for (const id of [...viewers.keys()]) drop(id);
      channel.close();
    },
  };
}

// Joins a host, as `viewer` (the box the channel receives in). Calls back
// with a stream, which keeps its tracks for every video until the connection
// is made again; with what plays; and with the state: 'connected', 'lost'
// (trying to get it back), or for good 'failed', 'gone' (it didn't come back),
// 'unanswered', 'ended' or 'full'.
export function joinHost(channel, viewer, { onStream, onInfo, onState }) {
  let connection = null;
  let attempt = 0;
  let finished = false;
  let wasConnected = false;
  let lostAt = null;
  let timer = null;

  function close() {
    finished = true;
    clearTimeout(timer);
    connection?.close();
    channel.close();
  }
  function finish(state) {
    if (finished) return;
    close();
    onState(state);
  }
  function later(delay, callback) {
    clearTimeout(timer);
    timer = setTimeout(callback, delay);
  }

  function onConnected() {
    clearTimeout(timer);
    wasConnected = true;
    lostAt = null;
    channel.pause(); // all that is needed was said
    onState('connected');
  }

  function onLost() {
    if (lostAt !== null) return;
    lostAt = Date.now();
    onState('lost');
  }

  function join() {
    if (finished) return;
    if (lostAt !== null && Date.now() - lostAt > RECONNECT_TIME) {
      finish('gone');
      return;
    }
    connection?.close();
    attempt++;
    connection = connect();
    channel.resume();
    channel.send(HOST, { type: 'join', viewer, attempt }).catch(() => {
      // Without a network this fails too, until it's back.
      if (!wasConnected) finish('failed');
    });
    if (wasConnected) later(ATTEMPT_TIME, join);
    else later(ANSWER_TIME, () => finish('unanswered'));
  }

  function connect() {
    const current = new RTCPeerConnection(CONFIGURATION);
    const stream = new MediaStream();
    const isCurrent = () => !finished && current === connection;
    current.ontrack = ({ track }) => {
      stream.addTrack(track);
      if (isCurrent() && stream.getTracks().length === 2) onStream(stream);
    };
    current.ondatachannel = ({ channel: data }) => {
      data.onmessage = event => {
        if (isCurrent()) onInfo(JSON.parse(event.data));
      };
      // The host closed it, unless the whole connection is gone.
      data.onclose = () => {
        if (isCurrent() && lostAt === null) finish('ended');
      };
    };
    current.onconnectionstatechange = () => {
      if (!isCurrent()) return;
      const { connectionState: state } = current;
      if (state === 'connected') onConnected();
      if (state === 'disconnected') {
        onLost();
        later(RECOVERY_TIME, join);
      }
      if (state === 'failed') {
        if (!wasConnected) finish('failed');
        else if (lostAt === null) {
          onLost();
          join();
        } else later(RECOVERY_TIME, join);
      }
    };
    return current;
  }

  channel.onmessage = async ({ type, attempt: to, sdp }) => {
    if (type === 'full') finish('full');
    if (type !== 'offer' || to !== attempt || finished) return;
    const current = connection;
    if (current.remoteDescription) return;
    try {
      await current.setRemoteDescription({ type, sdp });
      const answer = await current.createAnswer();
      await current.setLocalDescription({
        type: 'answer',
        sdp: withStereo(answer.sdp),
      });
      await gathered(current);
      if (current !== connection || finished) return;
      await channel.send(HOST, {
        type: 'answer',
        viewer,
        attempt: to,
        sdp: current.localDescription.sdp,
      });
    } catch {
      // When it was lost, the next attempt follows.
      if (!wasConnected) finish('failed');
    }
  };
  join();
  return { close };
}

// WebRTC is made for calls: without asking, sound is mono at a low bitrate.
export function withStereo(sdp) {
  const opus = sdp.match(/a=rtpmap:(\d+) opus\/48000/)?.[1];
  if (!opus) return sdp;
  return sdp.replace(
    new RegExp(`(a=fmtp:${opus} [^\\r\\n]*)`),
    '$1;stereo=1;maxaveragebitrate=192000',
  );
}

// Tells Chromium, the browser that sends, how fast to start: a setting of its
// own, per video codec in the description of the other side.
export function withStartBitrate(sdp, bitrate) {
  const setting = `x-google-start-bitrate=${Math.round(bitrate / 1000)}`;
  return sdp
    .split(/(?=^m=)/m)
    .map(section => {
      if (!section.startsWith('m=video')) return section;
      const codecs = section.matchAll(
        /^a=rtpmap:(\d+) (?:VP8|VP9|H264|H265|AV1)\/.*\r\n/gm,
      );
      for (const [line, id] of codecs) {
        const options = new RegExp(`^(a=fmtp:${id} [^\\r\\n]*)`, 'm');
        section = options.test(section)
          ? section.replace(options, `$1;${setting}`)
          : section.replace(line, `${line}a=fmtp:${id} ${setting}\r\n`);
      }
      return section;
    })
    .join('');
}

// Waits for the addresses to be found: this browser's own on the network and
// the one on the internet. Other networks (of virtual machines, a VPN) may
// never answer, so it doesn't wait long for more after that.
const gathered = connection =>
  new Promise(resolve => {
    const check = () => {
      if (connection.iceGatheringState === 'complete') resolve();
    };
    connection.addEventListener('icegatheringstatechange', check);
    connection.addEventListener('icecandidate', ({ candidate }) => {
      if (candidate?.type === 'srflx') setTimeout(resolve, GATHERING_REST);
    });
    setTimeout(resolve, GATHERING_TIMEOUT);
    check();
  });
