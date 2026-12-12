// @ts-check

import { cloneTemplate, part } from './template.js';

export class StaticPageView {

  constructor(templateId) {
    this.root = cloneTemplate(templateId);

    this.heading = part(this.root, 'h1');
  }
}
