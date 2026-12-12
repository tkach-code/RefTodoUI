// @ts-check

export class StaticPageController {

  #view;

  #title;

  constructor(view, title) {
    this.#view = view;
    this.#title = title;
  }

  mount(container) {
    document.title = this.#title;
    container.append(this.#view.root);
  }

  unmount() {
    this.#view.root.remove();
  }

  heading() {
    return this.#view.heading;
  }
}
