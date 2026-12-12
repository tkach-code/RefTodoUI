// @ts-check

import { blankDraft, draftFromItem, draftToCreate, draftToPatch, isDirty, validateDraft } from '../domain/draft.js';

export class EditorModel extends EventTarget {
  #client;
  #status = 'closed';
  #itemId = null;
  #isNew = false;
  #saved = null;
  #draft = blankDraft();
  #loadError = null;
  #saveError = null;
  #touched = new Set();
  #attempted = false;
  #serverErrors = {};
  #loading = null;
  #confirmingDelete = false;
  #failedAction = 'save';

  constructor(client) {
    super();
    this.#client = client;
  }

  get status() { return this.#status; }

  get itemId() { return this.#itemId; }
  get isNew() { return this.#isNew; }
  get saved() { return this.#saved; }
  get draft() { return this.#draft; }
  get loadError() { return this.#loadError; }

  get saveError() { return this.#saveError; }
  get confirmingDelete() { return this.#confirmingDelete; }

  get failedAction() { return this.#saveError === null ? null : this.#failedAction; }

  get dirty() {
    if (this.#status !== 'ready' && this.#status !== 'saving') return false;
    return isDirty(this.#saved, this.#draft);
  }

  get valid() {
    return Object.keys(validateDraft(this.#draft)).length === 0;
  }

  get canSave() {
    return this.#status === 'ready' && this.dirty && this.valid;
  }

  get errors() {

    const shown = {};
    const own = validateDraft(this.#draft);
    for (const [field, messages] of Object.entries(own)) {
      if (this.#attempted || this.#touched.has((field))) shown[field] = messages;
    }
    for (const [field, messages] of Object.entries(this.#serverErrors)) {
      if (!(field in shown)) shown[field] = messages;
    }
    return shown;
  }

  openNew() {
    this.#reset({ itemId: null, isNew: true, status: 'ready' });
    this.#changed();
  }

  open(id) {
    if (this.#itemId === id && this.#status !== 'closed') return;
    this.#reset({ itemId: id, isNew: false, status: 'loading' });
    this.#load(id);
  }

  retry() {
    if (this.#status !== 'loadError' || this.#itemId === null) return;
    this.#status = 'loading';
    this.#loadError = null;
    this.#load(this.#itemId);
  }

  close() {
    if (this.#status === 'closed') return;
    this.#reset({ itemId: null, isNew: false, status: 'closed' });
    this.#changed();
  }

  edit(field, value) {
    if (this.#status !== 'ready' && this.#status !== 'saving') return;
    this.#draft = { ...this.#draft, [field]: value };
    this.#touched.add(field);
    this.#confirmingDelete = false;
    if (field in this.#serverErrors) {
      const { [field]: _gone, ...rest } = this.#serverErrors;
      this.#serverErrors = rest;
    }
    this.#changed();
  }

  async save() {
    if (this.#status !== 'ready' || !this.dirty) return { outcome: 'ignored' };
    if (!this.valid) {
      this.#attempted = true;
      this.#changed();
      return { outcome: 'invalid' };
    }
    return this.#persist(this.#saved === null || this.#itemId === null ? 'create' : 'patch');
  }

  async saveAsNew() {
    if (this.#status !== 'ready' || this.#saveError?.kind !== 'notFound') return { outcome: 'ignored' };
    if (!this.valid) {
      this.#attempted = true;
      this.#changed();
      return { outcome: 'invalid' };
    }
    return this.#persist('create');
  }

  async #persist(mode) {
    const draft = this.#draft;
    const saved = this.#saved;
    const itemId = this.#itemId;
    this.#confirmingDelete = false;
    this.#status = 'saving';
    this.#saveError = null;
    this.#changed();

    try {
      const { data } = mode === 'create' || saved === null || itemId === null
        ? await this.#client.createItem(draftToCreate(draft))
        : await this.#client.patchItem(itemId, draftToPatch(saved, draft));
      if (this.#status !== 'saving') return { outcome: 'ignored' };
      const created = mode === 'create';
      this.#saved = data;
      this.#itemId = data.id;
      this.#isNew = false;
      if (this.#draft === draft) {
        this.#draft = draftFromItem(data);
        this.#touched.clear();
      }
      this.#attempted = false;
      this.#serverErrors = {};
      this.#status = 'ready';
      this.#changed();
      return { outcome: 'saved', item: data, created };
    } catch (error) {
      const apiError = (error);
      if (this.#status !== 'saving') return { outcome: 'ignored' };
      this.#status = 'ready';
      this.#saveError = apiError;
      this.#failedAction = 'save';
      this.#serverErrors = apiError.kind === 'validation' ? apiError.fieldErrors : {};
      this.#changed();
      return { outcome: 'failed', error: apiError };
    }
  }

  askDelete() {
    if (this.#status !== 'ready' || this.#saved === null || this.#confirmingDelete) return;
    this.#confirmingDelete = true;
    this.#changed();
  }

  cancelDelete() {
    if (!this.#confirmingDelete) return;
    this.#confirmingDelete = false;
    this.#changed();
  }

  async confirmDelete() {
    const saved = this.#saved;
    if (!this.#confirmingDelete || this.#status !== 'ready' || saved === null) return { outcome: 'ignored' };
    this.#confirmingDelete = false;
    this.#status = 'deleting';
    this.#saveError = null;
    this.#changed();
    try {
      await this.#client.deleteItem(saved.id);
    } catch (error) {
      const apiError = (error);
      if (apiError.kind !== 'notFound') {
        if (this.#status === 'deleting') {
          this.#status = 'ready';
          this.#saveError = apiError;
          this.#failedAction = 'delete';
          this.#changed();
        }
        return { outcome: 'failed', error: apiError };
      }
    }
    return { outcome: 'deleted', id: saved.id, title: saved.title };
  }

  discard() {
    if (this.#status !== 'ready') return;
    this.#draft = this.#saved === null ? blankDraft() : draftFromItem(this.#saved);
    this.#touched.clear();
    this.#attempted = false;
    this.#serverErrors = {};
    this.#saveError = null;
    this.#changed();
  }

  adoptSaved(item) {
    if (this.#status !== 'ready' || this.#itemId !== item.id || this.dirty) return false;
    this.#saved = item;
    this.#draft = draftFromItem(item);
    this.#changed();
    return true;
  }

  async #load(id) {
    this.#loading?.abort();
    const controller = new AbortController();
    this.#loading = controller;
    this.#changed();
    try {
      const { data } = await this.#client.getItem(id, { signal: controller.signal });
      if (this.#loading !== controller) return;
      this.#saved = data;
      this.#draft = draftFromItem(data);
      this.#status = 'ready';
    } catch (error) {
      if (this.#loading !== controller) return;
      this.#loadError = (error);
      this.#status = 'loadError';
    }
    this.#loading = null;
    this.#changed();
  }

  #reset({ itemId, isNew, status }) {
    this.#loading?.abort();
    this.#loading = null;
    this.#itemId = itemId;
    this.#isNew = isNew;
    this.#status = status;
    this.#saved = null;
    this.#draft = blankDraft();
    this.#loadError = null;
    this.#saveError = null;
    this.#touched.clear();
    this.#attempted = false;
    this.#serverErrors = {};
    this.#confirmingDelete = false;
  }

  #changed() {
    this.dispatchEvent(new Event('change'));
  }
}
