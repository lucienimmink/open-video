// Watching together: sends what plays from one browser straight to another
// with WebRTC.
//
// The browsers first exchange a few messages through a `channel` (see
// ./invite.js), which has send(to, message), close() and calls its onmessage:
//   viewer → host  { type: 'join', viewer }
//   host → viewer  { type: 'offer', sdp } or { type: 'full' }
//   viewer → host  { type: 'answer', viewer, sdp }
// The offer and answer hold everything needed to connect.
//
// Once connected, a data channel tells the viewer what plays, and tells both
// when the other leaves.
export const HOST = 'host';
const MAX_VIEWERS = 1;
const MAX_VIDEO_BITRATE = 8_000_000;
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

  function drop(id) {
    const viewer = viewers.get(id);
    viewers.delete(id);
    viewer?.connection.close();
    countViewers();
  }

  async function join(id) {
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
      if (connection.connectionState === 'failed') dropThis();
      countViewers();
    };
    await connection.setLocalDescription();
    await gathered(connection);
    const { sdp } = connection.localDescription;
    await channel.send(id, { type: 'offer', sdp });
  }

  channel.onmessage = async ({ type, viewer, sdp }) => {
    try {
      if (type === 'join') await join(viewer);
      if (type === 'answer')
        await viewers
          .get(viewer)
          ?.connection.setRemoteDescription({ type, sdp });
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
      // Smooth motion matters more than sharp stills.
      if (video) video.contentHint = 'motion';
      await Promise.all(
        [...viewers.values()].flatMap(viewer => [
          viewer.video.replaceTrack(tracks.video),
          viewer.audio.replaceTrack(tracks.audio),
        ]),
      );
    },
    // What to tell viewers about the video: { title }.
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
// with the stream, which keeps its tracks for every video; with what plays;
// and with the state: 'connected', 'disconnected' (it may come back), or for
// good 'failed', 'ended' or 'full'.
export async function joinHost(channel, viewer, { onStream, onInfo, onState }) {
  const connection = new RTCPeerConnection(CONFIGURATION);
  const stream = new MediaStream();
  let finished = false;

  function close() {
    finished = true;
    connection.close();
    channel.close();
  }
  function finish(state) {
    if (finished) return;
    close();
    onState(state);
  }

  connection.ontrack = ({ track }) => {
    stream.addTrack(track);
    if (stream.getTracks().length === 2) onStream(stream);
  };
  connection.ondatachannel = ({ channel: data }) => {
    data.onmessage = event => onInfo(JSON.parse(event.data));
    data.onclose = () => finish('ended');
  };
  connection.onconnectionstatechange = () => {
    const { connectionState: state } = connection;
    if (state === 'failed') finish('failed');
    else if (state === 'connected' || state === 'disconnected') onState(state);
  };
  channel.onmessage = async ({ type, sdp }) => {
    if (type === 'full') finish('full');
    if (type !== 'offer' || connection.remoteDescription) return;
    try {
      await connection.setRemoteDescription({ type, sdp });
      const answer = await connection.createAnswer();
      await connection.setLocalDescription({
        type: 'answer',
        sdp: withStereo(answer.sdp),
      });
      await gathered(connection);
      await channel.send(HOST, {
        type: 'answer',
        viewer,
        sdp: connection.localDescription.sdp,
      });
      channel.close(); // All that is needed was said.
    } catch {
      finish('failed');
    }
  };
  await channel.send(HOST, { type: 'join', viewer }).catch(() => {
    finish('failed');
  });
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
