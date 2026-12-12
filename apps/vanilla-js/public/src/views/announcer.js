// @ts-check

export class Announcer {

  #region;

  #pending;

  constructor(region) {
    this.#region = region;
  }

  announce(message) {

    this.#region.textContent = '';
    clearTimeout(this.#pending);
    this.#pending = setTimeout(() => {
      this.#region.textContent = message;
    }, 50);
  }
}
