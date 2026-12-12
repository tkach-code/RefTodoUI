// @ts-check

export class AppController {

  #router;

  #container;

  #screens;

  #current = null;

  constructor({ router, container, screens }) {
    this.#router = router;
    this.#container = container;
    this.#screens = screens;
  }

  start() {
    this.#router.addEventListener('route-change', (event) => {
      this.#show((event).detail);
    });
    this.#router.start();
  }

  #show(change) {
    const name = change.route.name;
    if (this.#current?.name === name && this.#current.screen.update) {
      this.#current.screen.update(change);
      return;
    }
    const isFirstScreen = this.#current === null;
    this.#current?.screen.unmount();
    this.#container.replaceChildren();

    const screen = this.#screens[name](change);
    this.#current = { name, screen };
    screen.mount(this.#container, change);

    if (!isFirstScreen) screen.heading()?.focus();
  }
}
