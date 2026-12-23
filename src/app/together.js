// Watching together: a prototype, for two windows of the same browser. Open
// the app with ?together to share what plays, and the address it shows then
// (?watch=<id>) in another window to watch along.
import { video } from './dom.js';
import { session } from './session.js';
import { showInfo, showMessage } from './messages.js';
import { createHost, joinHost, localChannel } from '../lib/peer.js';
import { showDialog } from '../lib/dialog.js';

export function setupTogether() {
  const params = new URLSearchParams(location.search);
  if (params.has('watch')) watch(params.get('watch'));
  else if (params.has('together')) share();
}

// --- Sharing -------------------------------------------------------------------

function share() {
  if (!('captureStream' in video)) {
    showMessage("This browser can't share videos");
    return;
  }
  const id = crypto.randomUUID();
  const host = createHost(localChannel(id), {
    onChange: count => showInfo(`Watching along: ${count}`, 3000),
  });
  let announced = false;
  let captured = null;

  session.on('loadedmetadata', async () => {
    // Made for this only, unlike the audio track, which the player uses too.
    captured?.stop();
    try {
      const stream = session.usesWebCodecs
        ? session.media.stream
        : video.captureStream();
      const [track] = stream.getVideoTracks();
      captured = track;
      await host.setTracks(track, stream.getAudioTracks()[0]);
    } catch (error) {
      // Video from another site that doesn't let the page read it.
      showMessage(`This video can't be shared: ${error.message}`);
      return;
    }
    if (announced) return;
    announced = true;
    showInfo(`To watch along, open ${location.origin}/?watch=${id}`);
  });
}

// --- Watching ------------------------------------------------------------------

const STATES = {
  disconnected: 'Connection lost, trying again…',
  failed: "Couldn't connect",
  closed: 'The other side stopped sharing',
};

async function watch(id) {
  document.body.classList.replace('idle', 'watching');
  // Browsers only play sound after a click.
  const dialog = watchDialog();
  document.body.append(dialog);
  const answer = await showDialog(dialog);
  dialog.remove();
  if (answer !== 'watch') {
    document.body.classList.replace('watching', 'idle');
    return;
  }
  showInfo('Connecting…');
  joinHost(localChannel(id), {
    onStream(stream) {
      video.srcObject = stream;
      video.play().catch(() => {});
    },
    onChange(state) {
      if (state === 'connected') showInfo('Connected', 2000);
      else if (STATES[state]) showMessage(STATES[state]);
    },
  });
}

function watchDialog() {
  const dialog = document.createElement('dialog');
  const form = document.createElement('form');
  form.method = 'dialog';
  const heading = document.createElement('h2');
  heading.className = 'title-2';
  heading.textContent = 'Watch along?';
  const responses = document.createElement('menu');
  responses.className = 'responses';
  const button = document.createElement('button');
  button.value = 'watch';
  button.className = 'suggested-action';
  button.textContent = 'Watch';
  responses.append(button);
  form.append(heading, responses);
  dialog.append(form);
  return dialog;
}
