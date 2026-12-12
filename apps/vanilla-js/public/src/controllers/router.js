// @ts-check

import { matchRoute } from './routes.js';

export class Router extends EventTarget {

  #window;

  #guard = null;

  #currentHref = '';

  constructor(win) {
    super();
    this.#window = win;
  }

  get url() {
    return new URL(this.#window.location.href);
  }

  start() {
    this.#window.addEventListener('popstate', () => this.#onPopState());
    this.#window.document.addEventListener('click', (event) => this.#onClick(event));
    this.#emit();
  }

  setGuard(guard) {
    this.#guard = guard;
  }

  async navigate(target, { replace = false, force = false } = {}) {
    const url = new URL(target, this.#window.location.href);
    if (url.href === this.#window.location.href) return true;
    if (!force && this.#guard !== null && !(await this.#guard(url))) return false;
    if (url.href === this.#window.location.href) return true;
    const history = this.#window.history;
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    this.#emit();
    return true;
  }

  async #onPopState() {
    const url = this.url;
    if (this.#guard !== null && url.href !== this.#currentHref && !(await this.#guard(url))) {

      this.#window.history.pushState(null, '', this.#currentHref);
      return;
    }
    this.#emit();
  }

  #emit() {
    const url = this.url;
    this.#currentHref = url.href;

    const detail = { route: matchRoute(url.pathname, url.search), url };
    this.dispatchEvent(new CustomEvent('route-change', { detail }));
  }

  #onClick(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = (event.target);
    const link = target?.closest('a[href]');
    if (!(link instanceof HTMLAnchorElement)) return;
    if ((link.target !== '' && link.target !== '_self') || link.hasAttribute('download')) return;
    if (link.origin !== this.#window.location.origin) return;
    event.preventDefault();
    this.navigate(link.pathname + link.search + link.hash);
  }
}
