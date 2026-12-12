// @ts-check

import { ITEM_MISSING, errorMessage, requestIdText } from './messages.js';

const FIELD_LABELS = { title: 'Title', description: 'Description', priority: 'Priority', isCompleted: 'Completion', dueDate: 'Due date' };
const SHORT_ID_LENGTH = 8;

export function presentEditor({ status, itemId, isNew, draft, dirty, canSave, errors, loadError, saveError, failedAction = 'save', confirmingDelete, closeHref }) {

  const fieldErrors = {};

  const unknownKeys = [];
  for (const [field, messages] of Object.entries(errors)) {
    if (messages.length === 0) continue;
    if (field in FIELD_LABELS) {
      fieldErrors[(field)] = `${FIELD_LABELS[(field)]} ${messages.join('; ')}.`;
    } else {
      unknownKeys.push(`${field} ${messages.join('; ')}.`);
    }
  }
  const itemGone = saveError?.kind === 'notFound';
  return {
    state: status === 'closed' ? 'hidden' : status === 'loading' ? 'loading' : status === 'loadError' ? 'loadError' : 'form',
    deleteState: isNew || itemId === null || itemGone ? 'hidden' : status === 'deleting' ? 'deleting' : confirmingDelete ? 'confirm' : 'offer',
    loadError: loadError === null ? null : {
      message: loadError.kind === 'notFound' ? ITEM_MISSING : errorMessage(loadError),
      requestId: requestIdText(loadError),
      canRetry: loadError.kind !== 'notFound',
    },
    kicker: isNew || itemId === null ? 'New todo item' : 'Todo item',
    shortId: isNew || itemId === null ? '' : itemId.slice(0, SHORT_ID_LENGTH),
    fullId: isNew || itemId === null ? '' : itemId,
    stamp: draft.isCompleted ? { done: true, text: 'Done', ja: '完了' } : { done: false, text: 'Open', ja: '未完' },
    draft,
    fieldErrors,
    formError: formError(saveError, unknownKeys, failedAction),
    saving: status === 'saving',
    saveDisabled: !canSave,
    discardDisabled: status !== 'ready' || (!dirty && !isNew),
    closeHref,
  };
}

function formError(error, unknownKeys, action) {
  if (error === null) return null;

  if (error.kind === 'validation' && unknownKeys.length === 0) return null;
  return {
    message: errorMessage(error),
    details: error.kind === 'validation' ? unknownKeys : [],
    requestId: requestIdText(error),

    retry: error.kind === 'unavailable' && action === 'save',
    saveAsNew: error.kind === 'notFound' && action === 'save',
  };
}
