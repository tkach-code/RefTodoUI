// @ts-check

import { PAGE_SIZE } from '../models/todoStore.js';
import { matchRoute, notebookHref } from './routes.js';
import { presentNotebook } from './notebookPresenter.js';

export class NotebookController {
  #store;
  #router;
  #view;
  #list;
  #editor;
  #announcer;
  #today;
  #locale;
  #window;
  #route = null;
  #listeners = null;
  #completionFailure = null;

  constructor({ store, router, view, list, editor, announcer, today, window, locale }) {
    this.#store = store;
    this.#router = router;
    this.#view = view;
    this.#list = list;
    this.#editor = editor(view);
    this.#announcer = announcer;
    this.#today = today;
    this.#window = window;
    this.#locale = locale;
  }

  mount(container, change) {
    this.#view.listPane.append(this.#list.root);
    this.#editor.mount(this.#view.editorPane);
    container.append(this.#view.root);

    this.#listeners = new AbortController();
    const signal = this.#listeners.signal;
    this.#store.addEventListener('change', () => this.#onStoreChange(), { signal });
    this.#list.addEventListener('retry', () => this.#store.refresh(), { signal });
    this.#list.addEventListener('dismiss-notice', () => {
      this.#completionFailure = null;
      this.#render();
      this.#list.heading.focus();
    }, { signal });
    this.#list.addEventListener('toggle-completed', (event) => {
      this.#toggleCompleted((event).detail);
    }, { signal });

    const checkToday = () => this.#reloadIfTodayChanged();
    this.#window.addEventListener('focus', checkToday, { signal });
    this.#window.document.addEventListener('visibilitychange', checkToday, { signal });
    this.#editor.addEventListener('deleted', (event) => {
      this.#afterDelete((event).detail.id);
    }, { signal });

    this.#router.setGuard((url) => this.#editor.canLeaveFor(matchRoute(url.pathname, url.search)));

    this.#applyRoute(change, true);
  }

  update(change) {
    this.#applyRoute(change, false);
  }

  unmount() {
    this.#listeners?.abort();
    this.#router.setGuard(null);
    this.#editor.unmount();
    this.#view.root.remove();
  }

  heading() {
    return this.#list.heading;
  }

  #applyRoute({ route, url }, firstTime) {
    if (route.name !== 'notebook') return;

    const canonical = notebookHref(route);
    if (canonical !== url.pathname + url.search) {
      this.#router.navigate(canonical, { replace: true });
      return;
    }
    const previous = this.#route;
    this.#route = route;
    const sameList = previous !== null && previous.view === route.view && previous.show === route.show;
    const listChanged = !sameList || previous.page !== route.page;
    if (listChanged) this.#completionFailure = null;

    if (firstTime || listChanged) this.#store.load(this.#query(route, this.#today()));
    this.#render();
    const closedId = this.#editor.show(route);

    if (!firstTime && sameList && previous.page !== route.page) this.#list.heading.focus();
    else if (closedId !== null) this.#restoreFocusAfterEditor(closedId);
  }

  async #afterDelete(id) {
    const route = this.#route;
    if (route === null) return;
    const index = this.#list.rowIndex(id);
    await this.#store.refresh();
    await this.#router.navigate(notebookHref({ ...route, itemId: null }), { force: true });
    this.#list.focusAt(index);
  }

  #restoreFocusAfterEditor(closedId) {
    const document = this.#window.document;
    const active = document.activeElement;
    const lost = active === null || active === document.body || active.getClientRects().length === 0
      || this.#view.editorPane.contains(active);
    if (!lost) return;
    if (closedId === 'new' || !this.#list.focusRowLink(closedId)) this.#view.newLink.focus();
  }

  #onStoreChange() {
    const route = this.#route;
    const page = this.#store.page;

    const lastPage = page === null ? 1 : Math.max(1, page.totalPages);
    if (route !== null && this.#store.status === 'ready' && route.page > lastPage) {
      this.#router.navigate(notebookHref({ ...route, page: lastPage }), { replace: true });
      return;
    }

    this.#render();
  }

  async #toggleCompleted({ id, isCompleted }) {
    const document = this.#window.document;
    const checkbox = this.#list.rowCheckbox(id);
    const hadFocus = checkbox !== null && document.activeElement === checkbox;
    const index = this.#list.rowIndex(id);
    const title = this.#store.page?.items.find((item) => item.id === id)?.title ?? 'Todo item';

    if (this.#editor.openItemId === id && this.#editor.dirty && !(await this.#editor.resolveDraft())) {
      this.#render();
      return;
    }
    const result = await this.#store.toggleCompleted(id, isCompleted);
    if (result.outcome === 'ignored') {
      this.#render();
      return;
    }
    if (result.outcome === 'saved') {
      this.#completionFailure = null;
      this.#editor.itemChanged(result.item);
      this.#announcer.announce(`"${result.item.title}" ${result.item.isCompleted ? 'completed' : 'reopened'}.`);
    } else {

      this.#completionFailure = { title, isCompleted, error: result.error };
      this.#render();
    }
    const active = document.activeElement;
    if (hadFocus && (active === null || active === document.body || active === checkbox)) {
      this.#list.focusRow(id, index);
    }
  }

  #reloadIfTodayChanged() {
    const query = this.#store.query;
    if (this.#window.document.visibilityState !== 'visible' || this.#route === null || query === null) return;
    const today = this.#today();
    if (today !== query.today) this.#store.load(this.#query(this.#route, today));
  }

  #render() {
    const route = this.#route;
    if (route === null) return;
    const model = presentNotebook({
      route,
      status: this.#store.status,
      page: this.#store.page,
      error: this.#store.error,
      backend: this.#store.backend,
      pending: this.#store.pending,
      completionFailure: this.#completionFailure,
      today: this.#store.query?.today ?? this.#today(),
      locale: this.#locale,
    });
    this.#window.document.title = model.documentTitle;
    this.#view.render({ nav: model.nav, newHref: model.newHref, servedBy: model.servedBy, hasItem: route.itemId !== null });
    this.#list.render(model.list);
  }

  #query(route, today) {
    return { view: route.view, show: route.show, page: route.page, pageSize: PAGE_SIZE, today };
  }
}
