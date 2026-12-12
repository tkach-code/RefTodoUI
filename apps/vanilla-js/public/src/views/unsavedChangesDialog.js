// @ts-check

export class UnsavedChangesDialog {
  #dialog;
  #save;
  #stay;
  #open = null;

  constructor(dialog) {
    this.#dialog = dialog;
    this.#save = (dialog.querySelector('[data-part="save"]'));
    this.#stay = (dialog.querySelector('[data-part="stay"]'));
  }

  get isOpen() {
    return this.#dialog.open;
  }

  ask({ canSave }) {
    if (this.#open !== null) return this.#open;
    this.#save.disabled = !canSave;
    this.#dialog.returnValue = '';
    this.#open = new Promise((resolve) => {

      const listeners = new AbortController();

      const answer = (value) => {
        listeners.abort();
        this.#open = null;
        resolve(value === 'save' || value === 'discard' ? value : 'stay');
      };
      const { signal } = listeners;
      this.#dialog.addEventListener('submit', (event) => {
        answer(((event).submitter)?.value ?? '');
      }, { signal });
      this.#dialog.addEventListener('cancel', () => answer('stay'), { signal });
      this.#dialog.addEventListener('close', () => answer(this.#dialog.returnValue), { signal });
    });
    this.#dialog.showModal();
    (canSave ? this.#save : this.#stay).focus();
    return this.#open;
  }
}
