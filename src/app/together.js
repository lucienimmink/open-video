// Watching together: inviting someone to what plays here, and watching along
// with someone else. Loaded when it's first used.
import { controls, dialogs, video } from './dom.js';
import { session } from './session.js';
import { APP_NAME, setWindowTitle } from './page.js';
import { sharingSupported } from './invitations.js';
import { flash, hideMessage, showInfo, showMessage } from './messages.js';
import { HOST, createHost, joinHost } from '../lib/peer.js';
import { loadConfiguration } from '../lib/ice.js';
import { relayState, signIn, signOut } from '../lib/account.js';
import { loadDirectOnly, saveDirectOnly } from './preferences.js';
import { createSecret, inviteLink, openChannel } from '../lib/invite.js';
import { showDialog } from '../lib/dialog.js';
import { videoTitle } from '../shared/video-types.js';

// `?relay` sends everything through the relay server, to check that it works.
const relayOnly = () => new URLSearchParams(location.search).has('relay');
const configure = () => loadConfiguration({ relayOnly: relayOnly() });

// --- Sharing -------------------------------------------------------------------

const invite = {
  link: dialogs.together.querySelector('.together-link'),
  status: dialogs.together.querySelector('.together-status'),
  copy: dialogs.together.querySelector('.together-copy'),
  share: dialogs.together.querySelector('.together-share'),
  stop: dialogs.together.querySelector('.together-stop'),
};

const relay = {
  row: dialogs.together.querySelector('.together-relay'),
  text: dialogs.together.querySelector('.together-relay span'),
  button: dialogs.together.querySelector('.together-account'),
};
const account = {
  form: dialogs.account.querySelector('form'),
  name: dialogs.account.querySelector('.account-name'),
  password: dialogs.account.querySelector('.account-password'),
  problem: dialogs.account.querySelector('.account-problem'),
  signIn: dialogs.account.querySelector('.account-sign-in'),
  skip: dialogs.account.querySelector('.account-skip'),
};

// While sharing: { host, channel, link }.
let sharing = null;
// The video track made for sharing what a WebCodecsPlayer plays. The audio track
// is the player's own.
let captured = null;

let inviting = false;

// Starts sharing, if that wasn't on yet, and shows the link.
export async function inviteViewer() {
  if (!session.file || inviting) return;
  inviting = true;
  try {
    await openInvitation();
  } finally {
    inviting = false;
  }
}

async function openInvitation() {
  if (!sharingSupported) throw new Error("This browser can't share videos");
  let state = await relayState();
  // Asks once; after that there is a button for it next to the link.
  if (state === 'signed-out' && !sharing && (!loadDirectOnly() || relayOnly()))
    state = await askToSignIn();
  if (!session.file) return; // closed in the meantime
  showRelay(state);
  if (!sharing) await startSharing();
  sharing.channel.hurry();
  invite.link.value = sharing.link;
  await showDialog(dialogs.together);
}

// The relay server is only for who has an account, as its traffic costs money.
// Each viewer who joins gets what applies at that moment.
async function askToSignIn() {
  account.problem.textContent = '';
  account.password.value = '';
  const signedIn = (await showDialog(dialogs.account)) === 'signed-in';
  return signedIn ? 'signed-in' : 'signed-out';
}

account.form.addEventListener('submit', async event => {
  event.preventDefault(); // it stays open until the password is right
  account.signIn.disabled = true;
  account.problem.textContent = '';
  try {
    if (await signIn(account.name.value.trim(), account.password.value)) {
      saveDirectOnly(false);
      dialogs.account.close('signed-in');
    } else {
      account.problem.textContent = 'Wrong user name or password';
      account.password.select();
    }
  } catch (error) {
    account.problem.textContent = error.message;
  } finally {
    account.signIn.disabled = false;
  }
});
account.skip.addEventListener('click', () => {
  saveDirectOnly(true);
  dialogs.account.close();
});

function showRelay(state) {
  relay.row.hidden = state === 'none';
  relay.state = state;
  relay.text.textContent =
    state === 'signed-in'
      ? 'Any network, with the relay server'
      : 'Direct connections only';
  relay.button.textContent = state === 'signed-in' ? 'Sign out' : 'Sign in…';
}

relay.button.addEventListener('click', async () => {
  try {
    if (relay.state === 'signed-in') {
      await signOut();
      showRelay('signed-out');
    } else showRelay(await askToSignIn());
  } catch (error) {
    invite.status.textContent = error.message;
  }
});

async function startSharing() {
  const secret = createSecret();
  const channel = await openChannel(secret, HOST, {
    onProblem: () => showMessage("Can't reach the server for invitations"),
  });
  const host = createHost(channel, {
    configure,
    onChange: showViewers,
    onNoAddress: () =>
      showMessage(
        relayOnly()
          ? "The relay server doesn't work: sign in, or check its settings"
          : "Can't connect: no network found",
      ),
  });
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

// The element's stream, made once and kept: Chromium adds the tracks of each
// next video to it. With a second captureStream() both would do that, and only
// one of them gets the sound.
let elementStream = null;

function captureElement() {
  if (!elementStream) {
    elementStream = video.captureStream();
    // Tracks of the previous video would stay, and keep capturing.
    video.addEventListener('emptied', () => {
      for (const track of elementStream.getTracks()) {
        track.stop();
        elementStream.removeTrack(track);
      }
    });
    // Added after captureStream(), so its tracks are there by now.
    video.addEventListener('loadedmetadata', () => {
      if (!session.usesWebCodecs) shareNext();
    });
  }
  // Where a first captureStream() throws, a next video gets ended tracks.
  if (elementStream.getTracks().some(track => track.readyState === 'ended'))
    throw new Error("The video can't be captured");
  return elementStream;
}

// Sends what plays now: the player's stream, or the element's.
async function shareCurrent() {
  if (!sharing || !session.file) return;
  const old = captured;
  const { usesWebCodecs } = session;
  let stream;
  try {
    stream = usesWebCodecs ? session.media.stream : captureElement();
  } catch {
    // Video from another site that doesn't let the page read it.
    throw new Error("This video can't be shared: its site doesn't allow it");
  }
  const [picture = null] = stream.getVideoTracks();
  // The element's own track is needed again when sharing starts again.
  captured = usesWebCodecs ? picture : null;
  sendInfo();
  await sharing.host.setTracks(picture, stream.getAudioTracks()[0]);
  old?.stop();
}

// How often to tell the time, while nothing else changes.
const INFO_INTERVAL = 1000;
let lastInfo = 0;

// Tells viewers what they see; without a file, that there is nothing to see.
function sendInfo() {
  if (!sharing) return;
  lastInfo = Date.now();
  const { file, media } = session;
  sharing.host.setInfo(
    file
      ? {
          title: file.name,
          paused: media.paused,
          time: media.currentTime,
          duration: session.isLive ? null : media.duration || 0,
          hasSubtitles: session.hasSubtitles,
          subtitle: session.subtitle,
        }
      : { title: null },
  );
}

session.on(
  'play pause seeked durationchange subtitle subtitleschange',
  sendInfo,
);
session.on('stop', sendInfo);
session.on('timeupdate', () => {
  if (Date.now() - lastInfo >= INFO_INTERVAL) sendInfo();
});

let viewerCount = 0;

const viewersLabel = count =>
  count === 1 ? '1 person is' : `${count} people are`;

function showViewers(count, relayed = 0) {
  const route = relayed ? ` (${relayed} through the relay server)` : '';
  invite.status.textContent = count
    ? `${viewersLabel(count)} watching along${route}`
    : 'Nobody is watching along yet';
  if (count > viewerCount)
    showInfo(`${viewersLabel(count)} watching along`, 3000);
  if (count < viewerCount && sharing) showInfo('A viewer left', 3000);
  viewerCount = count;
}

const shareNext = () =>
  shareCurrent().catch(error => showMessage(error.message));
session.on('loadedmetadata', () => {
  // Once there is a stream of the element, that tells when it's ready.
  if (session.usesWebCodecs || !elementStream) shareNext();
});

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
  failed: "Couldn't connect. One of the networks may not allow it.",
  ended: 'The other side stopped sharing',
  full: 'There is no room for more viewers',
  gone: 'The connection was lost',
  unanswered: 'No answer. The video may not be open anymore.',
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
  const [channel, configuration] = await Promise.all([
    openChannel(secret, viewer, {
      onProblem: () => showMessage("Can't reach the server for invitations"),
    }),
    configure(),
  ]);
  if (watching !== current) {
    channel.close();
    return;
  }
  current.connection = joinHost(channel, viewer, {
    configuration,
    onStream(stream) {
      if (watching !== current) return;
      video.srcObject = stream;
      video.play().catch(() => {});
    },
    onInfo(info) {
      if (watching === current) showRemote(info);
    },
    onState(state) {
      if (watching !== current) return;
      clearTimeout(current.timer);
      if (state === 'connected') hideMessage();
      else if (state === 'lost') showInfo('Connection lost, trying again…');
      else {
        leave();
        showMessage(ENDINGS[state]);
      }
    },
  });
}

function showRemote(info) {
  const before = session.remote;
  session.setRemote(info);
  setWindowTitle(info.title ? videoTitle(info.title) : APP_NAME);
  // Shows why the picture stops or moves again.
  if (before?.title === info.title && before.paused !== info.paused)
    flash(info.paused ? 'pause' : 'play');
}

// Closes the connection. The page stays as it is.
function stopWatching() {
  if (!watching) return;
  clearTimeout(watching.timer);
  watching.connection?.close();
  watching = null;
  video.srcObject = null;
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
