// Audio Output Devices API: send the video's sound to a chosen device.
import { showDialog } from './dialog.js';
import { icon } from './icons.js';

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
    // A list of rows, the current output marked with a check.
    const current = video.sinkId || 'default';
    dialog.querySelector('.output-list').replaceChildren(
      ...outputs.map(output => {
        const button = document.createElement('button');
        button.value = output.deviceId;
        const label = document.createElement('span');
        label.textContent = output.label || 'Default';
        button.append(label);
        if (output.deviceId === current) button.append(icon('check'));
        return button;
      }),
    );
    const choice = await showDialog(dialog);
    if (!outputs.some(output => output.deviceId === choice)) return;
    deviceId = choice;
  }
  await video.setSinkId(deviceId);
  localStorage.setItem(STORAGE_KEY, deviceId);
}
