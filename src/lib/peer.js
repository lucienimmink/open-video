// Watching together: sends what plays from one browser straight to others
// with WebRTC.
//
// The browsers first exchange a few messages through a `channel`, which has
// send(message), close() and calls its onmessage:
//   viewer → host  { type: 'join', viewer }
//   host → viewer  { type: 'offer', viewer, sdp }
//   viewer → host  { type: 'answer', viewer, sdp }
// The offer and answer hold everything needed to connect, so a channel can
// be as simple as a mailbox.
const MAX_VIDEO_BITRATE = 8_000_000;
// Finding addresses can wait long for a network that doesn't answer.
const GATHERING_TIMEOUT = 3000;

// A channel between windows of the same browser, for trying it out.
export function localChannel(id) {
  const broadcast = new BroadcastChannel(`watch-${id}`);
  const channel = {
    onmessage: null,
    send: message => broadcast.postMessage(message),
    close: () => broadcast.close(),
  };
  broadcast.onmessage = ({ data }) => channel.onmessage?.(data);
  return channel;
}

// Sends the current tracks to everyone who joins. `onChange` is called with
// the number of connected viewers.
export function createHost(channel, { onChange = () => {} } = {}) {
  const viewers = new Map();
  let tracks = { video: null, audio: null };

  const countConnected = () =>
    [...viewers.values()].filter(
      ({ connection }) => connection.connectionState === 'connected',
    ).length;

  function drop(id) {
    viewers.get(id)?.connection.close();
    viewers.delete(id);
  }

  async function join(id) {
    drop(id);
    const connection = new RTCPeerConnection();
    const sender = (kind, options) =>
      connection.addTransceiver(tracks[kind] ?? kind, {
        direction: 'sendonly',
        ...options,
      }).sender;
    viewers.set(id, {
      connection,
      video: sender('video', {
        sendEncodings: [{ maxBitrate: MAX_VIDEO_BITRATE }],
      }),
      audio: sender('audio'),
    });
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') drop(id);
      onChange(countConnected());
    };
    await connection.setLocalDescription();
    await gathered(connection);
    const { sdp } = connection.localDescription;
    channel.send({ type: 'offer', viewer: id, sdp });
  }

  channel.onmessage = async ({ type, viewer, sdp }) => {
    if (type === 'join') await join(viewer);
    if (type === 'answer')
      await viewers.get(viewer)?.connection.setRemoteDescription({ type, sdp });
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
    close() {
      for (const id of [...viewers.keys()]) drop(id);
      channel.close();
    },
  };
}

// Joins a host. `onChange` is called with the connection's state. The stream
// has its tracks from the start; they stay the same for every video.
export function joinHost(channel, { onStream, onChange = () => {} }) {
  const viewer = crypto.randomUUID();
  const connection = new RTCPeerConnection();
  const stream = new MediaStream();
  connection.ontrack = ({ track }) => {
    stream.addTrack(track);
    if (stream.getTracks().length === 2) onStream(stream);
  };
  connection.onconnectionstatechange = () =>
    onChange(connection.connectionState);
  channel.onmessage = async ({ type, viewer: to, sdp }) => {
    if (type !== 'offer' || to !== viewer) return;
    await connection.setRemoteDescription({ type, sdp });
    const answer = await connection.createAnswer();
    await connection.setLocalDescription({
      type: 'answer',
      sdp: withStereo(answer.sdp),
    });
    await gathered(connection);
    channel.send({
      type: 'answer',
      viewer,
      sdp: connection.localDescription.sdp,
    });
  };
  channel.send({ type: 'join', viewer });
  return {
    close() {
      connection.close();
      channel.close();
    },
  };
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

const gathered = connection =>
  new Promise(resolve => {
    const check = () => {
      if (connection.iceGatheringState === 'complete') resolve();
    };
    connection.addEventListener('icegatheringstatechange', check);
    setTimeout(resolve, GATHERING_TIMEOUT);
    check();
  });
