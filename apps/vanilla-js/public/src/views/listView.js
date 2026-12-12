// @ts-check

import { cloneTemplate, part } from './template.js';

export class ListView extends EventTarget {
  constructor() {
    super();
    this.root = cloneTemplate('tpl-list');

    this.heading = (part(this.root, '[data-part="title"]'));
    this.#month = part(this.root, '[data-part="month"]');
    this.#count = part(this.root, '[data-part="count"]');
    this.#subfilter = part(this.root, '[data-part="subfilter"]');
    this.#subfilterLinks = [...this.#subfilter.querySelectorAll('a')];
    this.#body = part(this.root, '[data-part="body"]');
    this.#rowList = part(this.root, '[data-part="rows"]');
    this.#loading = part(this.root, '[data-part="loading"]');
    this.#errorBox = part(this.root, '[data-part="error"]');
    this.#errorMessage = part(this.#errorBox, '[data-part="message"]');
    this.#errorRequestId = part(this.#errorBox, '[data-part="request-id"]');
    this.#emptyBox = part(this.root, '[data-part="empty"]');
    this.#notice = part(this.root, '[data-part="notice"]');
    this.#noticeMessage = part(this.#notice, '[data-part="message"]');
    this.#noticeRequestId = part(this.#notice, '[data-part="request-id"]');
    part(this.#notice, '[data-part="dismiss"]').addEventListener('click', () => {
      this.dispatchEvent(new Event('dismiss-notice'));
    });
    this.#emptyMessage = part(this.#emptyBox, '[data-part="message"]');
    this.#emptyAction = part(this.#emptyBox, '[data-part="action"]');
    this.#addLink = part(this.root, '[data-part="add"]');
    this.#pagination = part(this.root, '[data-part="pagination"]');
    this.#pageText = part(this.#pagination, '[data-part="position"]');
    this.#previous = part(this.#pagination, '[data-part="previous"]');
    this.#next = part(this.#pagination, '[data-part="next"]');

    part(this.#errorBox, '[data-part="retry"]').addEventListener('click', () => {
      this.dispatchEvent(new Event('retry'));
    });

    this.#rowList.addEventListener('click', (event) => {
      const target = (event.target);
      if (target.matches('[data-part="check"][aria-disabled="true"]')) event.preventDefault();
    });
    this.#rowList.addEventListener('change', (event) => {
      const box = (event.target);
      const id = box.closest('li')?.dataset.id;
      if (id === undefined) return;
      this.dispatchEvent(new CustomEvent('toggle-completed', { detail: { id, isCompleted: box.checked } }));
    });
  }

  #month;
  #count;
  #subfilter;
  #subfilterLinks;
  #body;
  #rowList;
  #loading;
  #errorBox;
  #errorMessage;
  #errorRequestId;
  #emptyBox;
  #notice;
  #noticeMessage;
  #noticeRequestId;
  #emptyMessage;
  #emptyAction;
  #addLink;
  #pagination;
  #pageText;
  #previous;
  #next;
  #rows = new Map();

  render(model) {
    this.#month.textContent = model.month;
    this.heading.textContent = model.title;
    this.#count.textContent = model.count;
    this.#renderSubfilter(model.subfilter);

    this.#body.setAttribute('aria-busy', String(model.state === 'loading'));
    this.#loading.hidden = model.state !== 'loading';
    this.#errorBox.hidden = model.state !== 'error';
    this.#emptyBox.hidden = model.state !== 'empty';
    this.#rowList.hidden = model.state !== 'items';

    if (model.error) {
      this.#errorMessage.textContent = model.error.message;
      this.#errorRequestId.textContent = model.error.requestId;
    }
    if (model.empty) {
      this.#emptyMessage.textContent = model.empty.message;
      setLink(this.#emptyAction, model.empty.actionHref, model.empty.actionText ?? '');
      this.#emptyAction.hidden = model.empty.actionHref === null;
    }
    this.#renderRows(model.rows);
    this.#notice.hidden = model.notice === null;
    this.#noticeMessage.textContent = model.notice?.message ?? '';
    this.#noticeRequestId.textContent = model.notice?.requestId ?? '';

    this.#addLink.href = model.addHref;
    this.#addLink.hidden = model.state !== 'items';
    this.#pagination.hidden = model.pagination === null;
    if (model.pagination) {
      this.#pageText.textContent = model.pagination.text;
      setLink(this.#previous, model.pagination.previousHref);
      setLink(this.#next, model.pagination.nextHref);
    }
  }

  rowCheckbox(id) {
    return this.#rows.get(id)?.checkbox ?? null;
  }

  rowIndex(id) {
    const row = this.#rows.get(id);
    return row === undefined ? -1 : [...this.#rowList.children].indexOf(row.root);
  }

  focusRow(id, index) {
    const rows = this.#rowList.hidden ? [] : [...this.#rowList.children];
    const row = this.#rows.get(id)?.root ?? rows[Math.min(index, rows.length - 1)];
    const box = row?.querySelector('[data-part="check"]');
    if (box instanceof HTMLElement && row?.isConnected && !this.#rowList.hidden) box.focus();
    else this.heading.focus();
  }

  focusRowLink(id) {
    const row = this.#rows.get(id);
    if (row === undefined || this.#rowList.hidden) return false;
    row.link.focus();
    return true;
  }

  focusAt(index) {
    const rows = this.#rowList.hidden ? [] : [...this.#rowList.children];
    const row = rows[Math.max(0, Math.min(index, rows.length - 1))];
    const link = row?.querySelector('[data-part="link"]');
    if (link instanceof HTMLElement) link.focus();
    else if (!this.#emptyBox.hidden) this.#emptyBox.focus();
    else this.heading.focus();
  }

  #renderSubfilter(links) {
    this.#subfilter.hidden = links === null;
    links?.forEach((link, index) => {
      const anchor = this.#subfilterLinks[index];
      anchor.href = link.href;
      anchor.textContent = link.label;
      if (link.current) anchor.setAttribute('aria-current', 'page');
      else anchor.removeAttribute('aria-current');
    });
  }

  #renderRows(rows) {
    const keep = new Set(rows.map((row) => row.id));
    for (const [id, row] of this.#rows) {
      if (!keep.has(id)) {
        row.root.remove();
        this.#rows.delete(id);
      }
    }
    rows.forEach((model, index) => {
      let row = this.#rows.get(model.id);
      if (row === undefined) {
        row = new RowView();
        this.#rows.set(model.id, row);
      }
      row.render(model);

      const current = this.#rowList.children[index];
      if (current !== row.root) this.#rowList.insertBefore(row.root, current ?? null);
    });
  }
}

class RowView {
  constructor() {
    this.root = (cloneTemplate('tpl-row'));

    this.checkbox = part(this.root, '[data-part="check"]');

    this.link = part(this.root, '[data-part="link"]');
    this.#title = part(this.root, '[data-part="title"]');
    this.#description = part(this.root, '[data-part="description"]');
    this.#priority = part(this.root, '[data-part="priority"]');
    this.#priorityText = part(this.root, '[data-part="priority-text"]');
    this.#due = part(this.root, '[data-part="due"]');
    this.#dueText = part(this.root, '[data-part="due-text"]');
    this.#dueLabel = part(this.root, '[data-part="due-label"]');
    this.#edit = part(this.root, '[data-part="edit"]');
  }

  #title;
  #description;
  #priority;
  #priorityText;
  #due;
  #dueText;
  #dueLabel;
  #edit;

  render(model) {
    this.root.dataset.id = model.id;
    this.root.classList.toggle('row--completed', model.isCompleted);
    this.root.classList.toggle('row--selected', model.selected);

    this.checkbox.checked = model.isCompleted;
    if (model.pending) this.checkbox.setAttribute('aria-disabled', 'true');
    else this.checkbox.removeAttribute('aria-disabled');
    this.checkbox.setAttribute('aria-label', model.checkLabel);

    this.link.href = model.href;
    if (model.selected) this.link.setAttribute('aria-current', 'true');
    else this.link.removeAttribute('aria-current');
    this.#edit.href = model.href;

    this.#title.textContent = model.title;
    this.#description.textContent = model.description ?? '';
    this.#description.hidden = model.description === null;
    this.#priority.dataset.priority = model.priority;
    this.#priorityText.textContent = model.priorityText;
    this.#due.dataset.due = model.dueLabel;
    this.#dueText.textContent = model.dueText;
    this.#dueLabel.textContent = model.dueLabelText;
    this.#dueLabel.hidden = model.dueLabelText === '';
  }
}

function setLink(anchor, href, text) {
  if (href === null) {
    anchor.removeAttribute('href');
    anchor.setAttribute('aria-disabled', 'true');
  } else {
    anchor.href = href;
    anchor.removeAttribute('aria-disabled');
  }
  if (text !== undefined) anchor.textContent = text;
}
