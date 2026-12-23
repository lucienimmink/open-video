// Timers for a hidden page (see ./ticker.js): those of a worker aren't slowed
// down.
self.onmessage = ({ data: { id, delay } }) =>
  setTimeout(() => self.postMessage(id), delay);
