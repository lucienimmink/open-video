// Timing that goes on while the page is hidden, for playing in a background
// tab, in picture-in-picture or to someone who watches along. Browsers then
// stop animation frames, and slow the page's own timers to one per second.
const HIDDEN_FRAME_TIME = 16;

let worker = null;
let lastId = 0;
const callbacks = new Map();

function startWorker() {
  worker = new Worker(new URL('./ticker.worker.js', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = ({ data: id }) => {
    const callback = callbacks.get(id);
    callbacks.delete(id);
    callback?.();
  };
}

// Like setTimeout; returns a function that cancels it.
function after(delay, callback) {
  if (!worker) startWorker();
  const id = ++lastId;
  callbacks.set(id, callback);
  worker.postMessage({ id, delay });
  return () => callbacks.delete(id);
}

export const wait = delay => new Promise(resolve => after(delay, resolve));

// Calls back once, for the next frame to draw. Returns a function that
// cancels it.
export function nextFrame(callback) {
  let cancel;
  const request = () => {
    if (document.hidden) {
      cancel = after(HIDDEN_FRAME_TIME, run);
    } else {
      const id = requestAnimationFrame(run);
      cancel = () => cancelAnimationFrame(id);
    }
  };
  const onVisibilityChange = () => {
    cancel();
    request();
  };
  const stop = () => {
    cancel();
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
  function run() {
    stop();
    callback();
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  request();
  return stop;
}
