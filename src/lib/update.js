// Gets the newest version of the app. The service worker serves the page from
// its cache, so a reload alone can still show the version before it.
export async function updateApp() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration) {
    await registration.update();
    const worker = registration.installing ?? registration.waiting;
    if (worker) await activated(worker);
  }
  // Also when there is nothing new: this page can be older than the worker.
  location.reload();
}

// A new worker takes over by itself once it's installed (see ../sw.js).
const activated = worker =>
  new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === 'activated') resolve();
      if (worker.state === 'redundant')
        reject(new Error('The new version could not be installed'));
    };
    worker.addEventListener('statechange', check);
    check();
  });
