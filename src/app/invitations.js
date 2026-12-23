// Starts watching together. The code for it (./together.js) is only loaded
// when it's used.
import { video } from './dom.js';
import { report } from './messages.js';

export const sharingSupported =
  'captureStream' in video && 'RTCPeerConnection' in window;

const load = () => import('./together.js');

export const inviteViewer = () => report(load().then(m => m.inviteViewer()));
export const watchAlong = secret =>
  report(load().then(m => m.watchAlong(secret)));
export const leave = () => report(load().then(m => m.leave()));
