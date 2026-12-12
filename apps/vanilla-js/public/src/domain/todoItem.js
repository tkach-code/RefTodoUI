// @ts-check

export const PRIORITIES = Object.freeze(['low', 'medium', 'high']);

export const DEFAULT_PRIORITY = ('medium');

export const TITLE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 2000;

export function dueLabel(item, today) {
  if (item.isCompleted || item.dueDate === null) return 'none';
  if (item.dueDate < today) return 'overdue';
  if (item.dueDate === today) return 'today';
  return 'none';
}

export function codePointLength(text) {
  let length = 0;
  for (const _ of text) length += 1;
  return length;
}
