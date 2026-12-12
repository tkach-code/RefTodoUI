// @ts-check

import { isValidDate } from './dates.js';
import {
  DEFAULT_PRIORITY,
  DESCRIPTION_MAX_LENGTH,
  PRIORITIES,
  TITLE_MAX_LENGTH,
  codePointLength,
} from './todoItem.js';

const WRITABLE_FIELDS = Object.freeze(['title', 'description', 'priority', 'isCompleted', 'dueDate']);

export function blankDraft() {
  return { title: '', description: '', priority: DEFAULT_PRIORITY, isCompleted: false, dueDate: '' };
}

export function draftFromItem(item) {
  return {
    title: item.title,
    description: item.description ?? '',
    priority: item.priority,
    isCompleted: item.isCompleted,
    dueDate: item.dueDate ?? '',
  };
}

export function validateDraft(draft) {

  const errors = {};
  const title = draft.title.trim();
  if (title === '') {
    errors.title = ['must not be empty'];
  } else if (codePointLength(title) > TITLE_MAX_LENGTH) {
    errors.title = [`must be at most ${TITLE_MAX_LENGTH} characters`];
  }
  if (codePointLength(draft.description) > DESCRIPTION_MAX_LENGTH) {
    errors.description = [`must be at most ${DESCRIPTION_MAX_LENGTH} characters`];
  }
  if (!PRIORITIES.includes(draft.priority)) {
    errors.priority = [`must be one of: ${PRIORITIES.join(', ')}`];
  }
  if (draft.dueDate !== '' && !isValidDate(draft.dueDate)) {
    errors.dueDate = ['must be a valid date in YYYY-MM-DD format'];
  }
  return errors;
}

export function draftToCreate(draft) {
  return toWrite(draft);
}

export function draftToPatch(saved, draft) {
  return changedFields(saved, toWrite(draft));
}

export function isDirty(saved, draft) {
  const base = saved ?? toWrite(blankDraft());
  return Object.keys(changedFields(base, toWrite(draft))).length > 0;
}

function toWrite(draft) {
  return {
    title: draft.title.trim(),
    description: draft.description === '' ? null : draft.description,
    priority: draft.priority,
    isCompleted: draft.isCompleted,
    dueDate: draft.dueDate === '' ? null : draft.dueDate,
  };
}

function changedFields(base, next) {

  const patch = {};
  for (const field of WRITABLE_FIELDS) {
    if (next[field] !== base[field]) patch[field] = next[field];
  }
  return (patch);
}
