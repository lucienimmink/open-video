// Audio Output Devices API: send the video's sound to a chosen device.
import { showDialog } from './dialog.js';

const STORAGE_KEY = 'audio-output';

export const audioOutputSupported = 'setSinkId' in HTMLMediaElement.prototype;

export function restoreAudioOutput(video) {
  const deviceId = localStorage.getItem(STORAGE_KEY);
  if (!deviceId || !audioOutputSupported) return;
  video.setSinkId(deviceId).catch(() => localStorage.removeItem(STORAGE_KEY));
}

const listOutputs = async () =>
  (await navigator.mediaDevices.enumerateDevices()).filter(
    device => device.kind === 'audiooutput',
  );

export async function chooseAudioOutput(video, dialog) {
  let deviceId;
  if ('selectAudioOutput' in navigator.mediaDevices) {
    // Browser-provided picker; no extra permission needed.
    ({ deviceId } = await navigator.mediaDevices.selectAudioOutput());
  } else {
    let outputs = await listOutputs();
    if (!outputs.some(device => device.label)) {
      // Chromium only reveals output devices after a microphone permission
      // grant. The stream is stopped straight away; nothing is recorded.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      outputs = await listOutputs();
    }
    const current = video.sinkId || 'default';
    const select = dialog.querySelector('select');
    select.replaceChildren(
      ...outputs.map(
        ({ label, deviceId }) =>
          new Option(label || 'Default', deviceId, false, deviceId === current),
      ),
    );
    if ((await showDialog(dialog)) !== 'ok') return;
    deviceId = select.value;
  }
  await video.setSinkId(deviceId);
  localStorage.setItem(STORAGE_KEY, deviceId);
}
