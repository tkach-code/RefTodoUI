// @ts-check

import { notebookHref } from './routes.js';
import { presentEditor } from './editorPresenter.js';

const SINGLE_PANE_QUERY = '(max-width: 959px)';

export class EditorController extends EventTarget {
  #editor;
  #view;
  #dialog;
  #router;
  #store;
  #announcer;
  #window;
  #route = null;
  #listeners = null;

  constructor({ editor, view, dialog, router, store, announcer, window }) {
    super();
    this.#editor = editor;
    this.#view = view;
    this.#dialog = dialog;
    this.#router = router;
    this.#store = store;
    this.#announcer = announcer;
    this.#window = window;
  }

  mount(pane) {
    pane.append(this.#view.root);
    this.#listeners = new AbortController();
    const signal = this.#listeners.signal;
    this.#editor.addEventListener('change', () => this.#render(), { signal });
    this.#view.addEventListener('edit', (event) => {
      const { field, value } = (event).detail;
      this.#editor.edit(field, value);
    }, { signal });
    this.#view.addEventListener('save', () => this.#save(), { signal });
    this.#view.addEventListener('save-as-new', () => this.#save({ asNew: true }), { signal });
    this.#view.addEventListener('discard', () => this.#discard(), { signal });
    this.#view.addEventListener('retry', () => this.#editor.retry(), { signal });
    this.#view.addEventListener('close', () => this.#close(), { signal });
    this.#view.addEventListener('delete-request', () => {
      this.#editor.askDelete();
      this.#view.focusDeleteKeep();
    }, { signal });
    this.#view.addEventListener('delete-cancel', () => {
      this.#editor.cancelDelete();
      this.#view.focusDeleteAction();
    }, { signal });
    this.#view.addEventListener('delete-confirm', () => this.#delete(), { signal });
    this.#window.document.addEventListener('keydown', (event) => this.#onKeyDown(event), { signal });

    this.#window.addEventListener('beforeunload', (event) => {
      if (!this.#editor.dirty) return;
      event.preventDefault();
      event.returnValue = '';
    }, { signal });
  }

  unmount() {
    this.#listeners?.abort();
    this.#editor.close();
    this.#view.root.remove();
  }

  get openItemId() {
    return this.#editor.status === 'closed' ? null : this.#editor.itemId;
  }

  get dirty() {
    return this.#editor.dirty;
  }

  show(route) {
    const previous = this.#route;
    this.#route = route;
    const document = this.#window.document;

    if (route.itemId === null) {
      this.#editor.close();
      this.#render();
      return previous?.itemId ?? null;
    }
    if (route.itemId === 'new') {
      if (!(this.#editor.isNew && this.#editor.status !== 'closed')) this.#editor.openNew();
      this.#render();
      if (previous?.itemId !== 'new') this.#view.focusTitle();
      return null;
    }
    this.#editor.open(route.itemId);
    this.#render();

    const active = document.activeElement;
    if (previous?.itemId !== route.itemId && (active === null || active === document.body || active.getClientRects().length === 0)) {
      this.#view.heading.focus();
    }
    return null;
  }

  async canLeaveFor(target) {
    if (!this.#editor.dirty) return true;
    if (target.name === 'notebook' && target.itemId === this.#route?.itemId) return true;
    return this.resolveDraft();
  }

  async resolveDraft() {
    if (!this.#editor.dirty) return true;
    const choice = await this.#dialog.ask({ canSave: this.#editor.canSave });
    if (choice === 'discard') {
      this.#editor.discard();
      return true;
    }
    if (choice === 'save') return (await this.#save({ leaving: true })) === 'saved';
    return false;
  }

  itemChanged(item) {
    this.#editor.adoptSaved(item);
  }

  async #save({ leaving = false, asNew = false } = {}) {
    const result = asNew ? await this.#editor.saveAsNew() : await this.#editor.save();
    if (result.outcome === 'invalid') {
      this.#view.focusFirstInvalid(this.#presented().fieldErrors);
      this.#announcer.announce('The todo item was not saved. Some fields need attention.');
      return 'not-saved';
    }
    if (result.outcome === 'failed') {

      if (!this.#view.focusFirstInvalid(this.#presented().fieldErrors)) this.#view.focusFormError();
      if (result.error.kind === 'notFound') this.#store.refresh();
      return 'not-saved';
    }
    if (result.outcome !== 'saved') return 'not-saved';

    this.#announcer.announce(result.created ? `"${result.item.title}" added.` : `"${result.item.title}" saved.`);
    this.#store.refresh();
    if (!leaving && this.#route !== null) {
      if (this.#window.matchMedia(SINGLE_PANE_QUERY).matches) {
        await this.#router.navigate(notebookHref({ ...this.#route, itemId: null }), { force: true });
      } else if (result.created) {
        await this.#router.navigate(notebookHref({ ...this.#route, itemId: result.item.id }), { replace: true, force: true });
      }
    }
    return 'saved';
  }

  async #delete() {
    const result = await this.#editor.confirmDelete();
    if (result.outcome === 'deleted') {
      this.#announcer.announce(`"${result.title}" deleted.`);
      this.dispatchEvent(new CustomEvent('deleted', { detail: { id: result.id } }));
    } else if (result.outcome === 'failed') {
      this.#view.focusFormError();
    }
  }

  #discard() {
    const wasNew = this.#editor.isNew;
    this.#editor.discard();
    if (wasNew) this.#close();
    else {
      this.#announcer.announce('Changes discarded.');
      this.#view.focusTitle();
    }
  }

  #close() {
    if (this.#route === null) return;
    this.#router.navigate(notebookHref({ ...this.#route, itemId: null }));
  }

  #onKeyDown(event) {
    if (event.key.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (this.#dialog.isOpen || !this.#editor.dirty) return;
    event.preventDefault();
    this.#save();
  }

  #presented() {
    const editor = this.#editor;
    const route = this.#route;
    return presentEditor({
      status: editor.status,
      itemId: editor.itemId,
      isNew: editor.isNew,
      draft: editor.draft,
      dirty: editor.dirty,
      canSave: editor.canSave,
      errors: editor.errors,
      loadError: editor.loadError,
      saveError: editor.saveError,
      failedAction: editor.failedAction,
      confirmingDelete: editor.confirmingDelete,
      closeHref: route === null ? '/notebook' : notebookHref({ ...route, itemId: null }),
    });
  }

  #render() {
    this.#view.render(this.#presented());
  }
}
