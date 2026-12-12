// @ts-check

import { cloneTemplate, part } from './template.js';

const FIELDS = (['title', 'description', 'priority', 'dueDate', 'isCompleted']);

export class EditorView extends EventTarget {
  constructor() {
    super();
    this.root = cloneTemplate('tpl-editor');

    this.heading = (part(this.root, '[data-part="heading"]'));
    this.#kicker = part(this.heading, '[data-part="kicker"]');
    this.#shortId = part(this.heading, '[data-part="short-id"]');
    this.#fullId = part(this.heading, '[data-part="full-id"]');
    this.#stamp = part(this.root, '[data-part="stamp"]');
    this.#stampText = part(this.root, '[data-part="stamp-text"]');
    this.#stampJa = part(this.root, '[data-part="stamp-ja"]');
    this.#close = part(this.root, '[data-part="close"]');
    this.#loading = part(this.root, '[data-part="loading"]');
    this.#loadError = part(this.root, '[data-part="load-error"]');
    this.#loadErrorMessage = part(this.#loadError, '[data-part="message"]');
    this.#loadErrorRequestId = part(this.#loadError, '[data-part="request-id"]');
    this.#retry = part(this.#loadError, '[data-part="retry"]');
    this.#back = part(this.#loadError, '[data-part="back"]');
    this.form = (part(this.root, '[data-part="form"]'));
    this.#formError = part(this.form, '[data-part="form-error"]');
    this.#formErrorMessage = part(this.#formError, '[data-part="message"]');
    this.#formErrorRequestId = part(this.#formError, '[data-part="request-id"]');
    this.#formErrorDetails = part(this.#formError, '[data-part="details"]');
    this.#saveRetry = part(this.#formError, '[data-part="save-retry"]');
    this.#saveAsNew = part(this.#formError, '[data-part="save-as-new"]');
    this.#save = part(this.form, '[data-part="save"]');
    this.#discard = part(this.form, '[data-part="discard"]');
    this.#deleteButton = part(this.form, '[data-part="delete"]');
    this.#deleteConfirm = part(this.form, '[data-part="delete-confirm"]');
    this.#deleteYes = part(this.#deleteConfirm, '[data-part="delete-yes"]');
    this.#deleteNo = part(this.#deleteConfirm, '[data-part="delete-no"]');
    this.#controls = (this.form.elements);

    this.form.addEventListener('input', (event) => this.#onInput(event));

    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.dispatchEvent(new Event('save'));
    });
    this.#discard.addEventListener('click', () => this.dispatchEvent(new Event('discard')));
    this.#retry.addEventListener('click', () => this.dispatchEvent(new Event('retry')));
    this.#saveRetry.addEventListener('click', () => this.dispatchEvent(new Event('save')));
    this.#saveAsNew.addEventListener('click', () => this.dispatchEvent(new Event('save-as-new')));
    this.#deleteButton.addEventListener('click', () => this.dispatchEvent(new Event('delete-request')));
    this.#deleteYes.addEventListener('click', () => this.dispatchEvent(new Event('delete-confirm')));
    this.#deleteNo.addEventListener('click', () => this.dispatchEvent(new Event('delete-cancel')));
    part(this.form, '[data-part="clear-date"]').addEventListener('click', () => {
      this.#emitEdit('dueDate', '');
      this.#input('dueDate').focus();
    });
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();

        this.dispatchEvent(new Event(this.#deleteConfirm.hidden ? 'close' : 'delete-cancel'));
      }
    });
  }

  #kicker;
  #shortId;
  #fullId;
  #stamp;
  #stampText;
  #stampJa;
  #close;
  #loading;
  #loadError;
  #loadErrorMessage;
  #loadErrorRequestId;
  #retry;
  #back;
  #formErrorDetails;
  #saveRetry;
  #saveAsNew;
  #formError;
  #formErrorMessage;
  #formErrorRequestId;
  #save;
  #discard;
  #controls;
  #deleteButton;
  #deleteConfirm;
  #deleteYes;
  #deleteNo;

  render(model) {
    this.root.hidden = model.state === 'hidden';
    if (model.state === 'hidden') return;

    this.#kicker.textContent = model.kicker;
    this.#shortId.textContent = model.shortId === '' ? '' : ` / ${model.shortId}`;

    this.#fullId.textContent = model.fullId === '' ? '' : `, id ${model.fullId}`;
    if (model.fullId === '') this.heading.removeAttribute('title');
    else this.heading.title = `Todo item id: ${model.fullId}`;
    this.#close.href = model.closeHref;
    this.#back.href = model.closeHref;

    this.#stamp.hidden = model.state !== 'form';
    this.#stamp.classList.toggle('stamp--done', model.stamp.done);
    this.#stampText.textContent = model.stamp.text;
    this.#stampJa.textContent = `/ ${model.stamp.ja}`;

    this.#loading.hidden = model.state !== 'loading';
    this.#loadError.hidden = model.state !== 'loadError';
    if (model.loadError) {
      this.#loadErrorMessage.textContent = model.loadError.message;
      this.#loadErrorRequestId.textContent = model.loadError.requestId;
      this.#retry.hidden = !model.loadError.canRetry;
      this.#back.hidden = model.loadError.canRetry;
    }

    this.form.hidden = model.state !== 'form';
    if (model.state !== 'form') return;
    this.#renderDraft(model.draft);
    this.#renderErrors(model.fieldErrors);
    this.#formError.hidden = model.formError === null;
    this.#formErrorMessage.textContent = model.formError?.message ?? '';
    this.#formErrorRequestId.textContent = model.formError?.requestId ?? '';
    this.#formErrorDetails.replaceChildren(...(model.formError?.details ?? []).map((text) => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    this.#formErrorDetails.hidden = this.#formErrorDetails.children.length === 0;
    this.#saveRetry.hidden = !model.formError?.retry;
    this.#saveRetry.disabled = model.saving;
    this.#saveAsNew.hidden = !model.formError?.saveAsNew;
    this.#saveAsNew.disabled = model.saving;
    this.form.setAttribute('aria-busy', String(model.saving));
    this.#save.disabled = model.saveDisabled;
    this.#save.textContent = model.saving ? 'Saving…' : 'Save';
    this.#discard.disabled = model.discardDisabled;

    this.#deleteButton.hidden = model.deleteState !== 'offer';
    this.#deleteButton.disabled = model.saving;
    this.#deleteConfirm.hidden = model.deleteState !== 'confirm' && model.deleteState !== 'deleting';
    this.#deleteYes.disabled = model.deleteState === 'deleting';
    this.#deleteNo.disabled = model.deleteState === 'deleting';
    this.#deleteYes.textContent = model.deleteState === 'deleting' ? 'Deleting…' : 'Delete';
  }

  focusDeleteKeep() {
    this.#deleteNo.focus();
  }

  focusDeleteAction() {
    this.#deleteButton.focus();
  }

  focusFormError() {
    this.#formError.focus();
  }

  focusTitle() {
    this.#input('title').focus();
  }

  focusFirstInvalid(fieldErrors) {
    const field = FIELDS.find((name) => fieldErrors[name] !== undefined);
    if (field === undefined) return false;
    const control = field === 'priority'
      ? (this.form.querySelector('input[name="priority"]:checked') ?? this.form.querySelector('input[name="priority"]'))
      : this.#input(field);
    control.focus();
    return true;
  }

  #renderDraft(draft) {
    setValue(this.#input('title'), draft.title);
    setValue(this.#input('description'), draft.description);
    setValue(this.#input('dueDate'), draft.dueDate);
    this.#input('isCompleted').checked = draft.isCompleted;
    for (const radio of this.form.querySelectorAll('input[name="priority"]')) {
      const input = (radio);
      input.checked = input.value === draft.priority;
    }
  }

  #renderErrors(fieldErrors) {
    for (const box of this.form.querySelectorAll('[data-error]')) {
      const field = ((box).dataset.error);
      const message = fieldErrors[field] ?? '';
      box.textContent = message;
      (box).hidden = message === '';
      const controls = field === 'priority'
        ? [...this.form.querySelectorAll('input[name="priority"]')]
        : [this.#input(field)];
      for (const control of controls) {
        if (message === '') control.removeAttribute('aria-invalid');
        else control.setAttribute('aria-invalid', 'true');
      }
    }
  }

  #onInput(event) {
    const control = (event.target);
    const field = (control.name);
    if (field === '') return;
    if (field === 'isCompleted') this.#emitEdit(field, control.checked);
    else if (field === 'priority') {
      if (control.checked) this.#emitEdit(field, control.value);
    } else this.#emitEdit(field, control.value);
  }

  #emitEdit(field, value) {
    this.dispatchEvent(new CustomEvent('edit', { detail: { field, value } }));
  }

  #input(name) {
    return (this.#controls.namedItem(name));
  }
}

function setValue(control, value) {
  if (control.value !== value) control.value = value;
}
