// Watching together: inviting someone to what plays here, and watching along
// with someone else. Loaded when it's first used.
import { controls, dialogs, video } from './dom.js';
import { session } from './session.js';
import { hideMessage, showInfo, showMessage } from './messages.js';
import { HOST, createHost, joinHost } from '../lib/peer.js';
import { createSecret, inviteLink, openChannel } from '../lib/invite.js';
import { showDialog } from '../lib/dialog.js';

// --- Sharing -------------------------------------------------------------------

const invite = {
  link: dialogs.together.querySelector('.together-link'),
  status: dialogs.together.querySelector('.together-status'),
  copy: dialogs.together.querySelector('.together-copy'),
  share: dialogs.together.querySelector('.together-share'),
  stop: dialogs.together.querySelector('.together-stop'),
};

// While sharing: { host, channel, link }.
let sharing = null;
// The video track made for sharing. The audio track is the player's own.
let captured = null;

// Starts sharing, if that wasn't on yet, and shows the link.
export async function inviteViewer() {
  if (!session.file) return;
  if (!('captureStream' in video) || !('RTCPeerConnection' in window))
    throw new Error("This browser can't share videos");
  if (!sharing) await startSharing();
  sharing.channel.hurry();
  invite.link.value = sharing.link;
  await showDialog(dialogs.together);
}

async function startSharing() {
  const secret = createSecret();
  const channel = await openChannel(secret, HOST, {
    onProblem: () => showMessage("Can't reach the server for invitations"),
  });
  const host = createHost(channel, { onChange: showViewers });
  sharing = { host, channel, link: inviteLink(secret) };
  try {
    await shareCurrent();
  } catch (error) {
    stopSharing();
    throw error;
  }
  showViewers(0);
  controls.together.classList.add('checked');
}

export function stopSharing() {
  sharing?.host.close();
  sharing = null;
  invite.link.value = ''; // it doesn't work anymore
  captured?.stop();
  captured = null;
  controls.together.classList.remove('checked');
}

// Sends what plays now: the player's stream, or the element's.
async function shareCurrent() {
  if (!sharing || !session.file) return;
  const old = captured;
  let stream;
  try {
    stream = session.usesWebCodecs
      ? session.media.stream
      : video.captureStream();
  } catch {
    // Video from another site that doesn't let the page read it.
    throw new Error("This video can't be shared: its site doesn't allow it");
  }
  [captured = null] = stream.getVideoTracks();
  sharing.host.setInfo({ title: session.file.name });
  await sharing.host.setTracks(captured, stream.getAudioTracks()[0]);
  old?.stop();
}

let viewerCount = 0;

function showViewers(count) {
  invite.status.textContent = count
    ? 'Someone is watching along'
    : 'Nobody is watching along yet';
  if (count > viewerCount) showInfo('Someone is watching along', 3000);
  if (count < viewerCount && sharing) showInfo('Your viewer left', 3000);
  viewerCount = count;
}

session.on('loadedmetadata', () =>
  shareCurrent().catch(error => showMessage(error.message)),
);

invite.link.addEventListener('focus', () => invite.link.select());
invite.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(invite.link.value);
    invite.status.textContent = 'Link copied';
  } catch {
    invite.link.focus(); // selects it, to copy by hand
  }
});
invite.share.hidden = !navigator.share;
invite.share.addEventListener('click', () =>
  navigator
    .share({ title: 'Watch along in Open Video', url: invite.link.value })
    .catch(() => {}),
);
invite.stop.addEventListener('click', () => {
  stopSharing();
  dialogs.together.close();
  showInfo('Stopped sharing', 2000);
});

// --- Watching ------------------------------------------------------------------

const NO_ANSWER_AFTER = 20_000;
const ENDINGS = {
  failed: "Couldn't connect. Some networks don't allow a direct connection.",
  ended: 'The other side stopped sharing',
  full: 'Someone else is watching along already',
};

dialogs.watch
  .querySelector('.watch-cancel')
  .addEventListener('click', () => dialogs.watch.close());

// While watching: { connection, timer }.
let watching = null;

export async function watchAlong(secret) {
  if (dialogs.watch.open) return;
  // Asks first: browsers only play sound after a click.
  if ((await showDialog(dialogs.watch)) !== 'watch') {
    forgetInvitation();
    return;
  }
  stopWatching();
  stopSharing();
  const current = { connection: null, timer: null };
  watching = current;
  session.startWatching();
  showInfo('Connecting…');
  current.timer = setTimeout(
    () => showInfo('No answer yet. Is the video still open on the other side?'),
    NO_ANSWER_AFTER,
  );

  const viewer = crypto.randomUUID();
  const channel = await openChannel(secret, viewer, {
    onProblem: () => showMessage("Can't reach the server for invitations"),
  });
  const connection = await joinHost(channel, viewer, {
    onStream(stream) {
      if (watching !== current) return;
      video.srcObject = stream;
      video.play().catch(() => {});
    },
    onInfo({ title }) {
      if (watching !== current) return;
      controls.watching.textContent = title;
      document.title = title;
    },
    onState(state) {
      if (watching !== current) return;
      clearTimeout(current.timer);
      if (state === 'connected') hideMessage();
      else if (state === 'disconnected')
        showInfo('Connection lost, trying again…');
      else {
        leave();
        showMessage(ENDINGS[state]);
      }
    },
  });
  // It may be over before it began.
  if (watching === current) current.connection = connection;
  else connection.close();
}

// Closes the connection. The page stays as it is.
function stopWatching() {
  if (!watching) return;
  clearTimeout(watching.timer);
  watching.connection?.close();
  watching = null;
  video.srcObject = null;
  controls.watching.textContent = '';
  forgetInvitation();
  session.stopWatching();
}

// Back to the start screen.
export function leave() {
  if (!watching) return;
  stopWatching();
  hideMessage();
  session.emit('stop');
}

// So a reload doesn't ask again.
function forgetInvitation() {
  if (location.hash.startsWith('#watch='))
    history.replaceState(null, '', location.pathname + location.search);
}

// Opening a video here ends watching along.
session.on('load', stopWatching);
window.addEventListener('pagehide', () => {
  watching?.connection?.close();
  sharing?.host.close();
});
