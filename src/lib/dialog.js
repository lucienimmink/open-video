// Opens a modal <dialog> and resolves with its returnValue when it closes.
export const showDialog = dialog =>
  new Promise(resolve => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => resolve(dialog.returnValue), {
      once: true,
    });
    dialog.showModal();
  });
