// @ts-check

import { cloneTemplate, part } from './template.js';

export class NotebookView {
  constructor() {
    this.root = cloneTemplate('tpl-notebook');

    this.listPane = part(this.root, '[data-part="list-pane"]');

    this.editorPane = part(this.root, '[data-part="editor-pane"]');

    this.unsavedDialog = part(this.root, '[data-part="unsaved-dialog"]');

    this.newLink = part(this.root, '[data-part="new-link"]');

    this.#editorPrompt = part(this.root, '[data-part="editor-prompt"]');

    this.#servedBy = part(this.root, '[data-part="served-by"]');

    this.#navLinks = [...this.root.querySelectorAll('[data-part="nav"] a')].map((a) => (a));
  }

  #editorPrompt;
  #servedBy;
  #navLinks;

  render({ nav, newHref, servedBy, hasItem }) {
    nav.forEach((link, index) => {
      const anchor = this.#navLinks[index];
      anchor.href = link.href;
      anchor.textContent = link.label;
      if (link.current) anchor.setAttribute('aria-current', 'page');
      else anchor.removeAttribute('aria-current');
    });
    this.newLink.href = newHref;
    this.#servedBy.hidden = servedBy === null;
    this.#servedBy.textContent = servedBy ?? '';
    this.root.toggleAttribute('data-has-item', hasItem);
    this.#editorPrompt.hidden = hasItem;
  }
}
