import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presentEditor } from '../../../public/src/controllers/editorPresenter.js';
import { ApiError } from '../../../public/src/api/apiError.js';

const DRAFT = { title: 'Review API changes', description: '', priority: 'high', isCompleted: false, dueDate: '' };

function present(overrides = {}) {
  return presentEditor({
    status: 'ready', itemId: '0193a7c2-1111-7000-8000-000000000001', isNew: false, draft: DRAFT, dirty: false,
    canSave: false, errors: {}, loadError: null, saveError: null, confirmingDelete: false, closeHref: '/notebook?page=2', ...overrides,
  });
}

test('header: short id with the full id kept, or NEW TODO ITEM', () => {
  const model = present();
  assert.equal(model.kicker, 'Todo item');
  assert.equal(model.shortId, '0193a7c2', 'ids are shown as they are, never upper-cased');
  assert.equal(model.fullId, '0193a7c2-1111-7000-8000-000000000001');
  const fresh = present({ isNew: true, itemId: null });
  assert.equal(fresh.kicker, 'New todo item');
  assert.equal(fresh.shortId, '');
  assert.equal(fresh.fullId, '');
});

test('stamp follows the draft: OPEN / 未完 or DONE / 完了', () => {
  assert.deepEqual(present().stamp, { done: false, text: 'Open', ja: '未完' });
  assert.deepEqual(present({ draft: { ...DRAFT, isCompleted: true } }).stamp, { done: true, text: 'Done', ja: '完了' });
});

test('states: hidden when closed, loading, load error with or without Retry', () => {
  assert.equal(present({ status: 'closed' }).state, 'hidden');
  assert.equal(present({ status: 'loading' }).state, 'loading');
  const gone = present({ status: 'loadError', loadError: new ApiError({ status: 404, requestId: 'r1' }) });
  assert.equal(gone.state, 'loadError');
  assert.deepEqual(gone.loadError, { message: "This todo item doesn't exist.", requestId: 'Request id: r1', canRetry: false });
  const down = present({ status: 'loadError', loadError: new ApiError({ status: 0, requestId: 'r2' }) });
  assert.equal(down.loadError?.canRetry, true);
});

test('field errors read as sentences next to their fields', () => {
  const model = present({ errors: { title: ['must not be empty'], dueDate: ['must be a valid date in YYYY-MM-DD format'] } });
  assert.deepEqual(model.fieldErrors, {
    title: 'Title must not be empty.',
    dueDate: 'Due date must be a valid date in YYYY-MM-DD format.',
  });
});

test('Save: disabled unless savable; Saving while saving (F-EDIT-3)', () => {
  assert.equal(present().saveDisabled, true);
  assert.equal(present({ canSave: true, dirty: true }).saveDisabled, false);
  const saving = present({ status: 'saving', dirty: true });
  assert.equal(saving.saving, true);
  assert.equal(saving.saveDisabled, true);
});

test('Discard: only for a changed draft, but always for a new one (it closes the editor)', () => {
  assert.equal(present().discardDisabled, true);
  assert.equal(present({ dirty: true }).discardDisabled, false);
  assert.equal(present({ isNew: true, itemId: null }).discardDisabled, false);
  assert.equal(present({ status: 'saving', dirty: true }).discardDisabled, true);
});

test('a failed save shows its message and request id at the top, with Retry for connection problems', () => {
  const down = present({ saveError: new ApiError({ status: 503, requestId: 'r3' }) });
  assert.deepEqual(down.formError, {
    message: "The notebook can't be reached right now. Check your connection, then try again.",
    details: [],
    requestId: 'Request id: r3',
    retry: true,
    saveAsNew: false,
  });
  const limited = present({ saveError: new ApiError({ status: 429, requestId: 'r5', retryAfter: 30 }) });
  assert.equal(limited.formError?.message, 'Too many requests. Try again in 30 seconds.');
  assert.equal(limited.formError?.retry, false, 'no Retry for rate limits: no automatic or prompted retry');
  assert.equal(present({ saveError: new ApiError({ status: 401, requestId: 'r6' }) }).formError?.message,
    'The API key is missing or invalid. Check the BFF configuration.');
  assert.equal(present({ saveError: new ApiError({ status: 500, requestId: 'r7' }) }).formError?.message, 'Something went wrong.');
});

test('422: known fields show next to the fields; unknown keys at the top of the form', () => {
  const known = present({
    saveError: new ApiError({ status: 422, requestId: 'r4', fieldErrors: { title: ['must not be empty'] } }),
    errors: { title: ['must not be empty'] },
  });
  assert.equal(known.formError, null);
  assert.equal(known.fieldErrors.title, 'Title must not be empty.');

  const unknown = present({
    saveError: new ApiError({ status: 422, requestId: 'r8', fieldErrors: { tags: ['must be an array'], title: ['must not be empty'] } }),
    errors: { tags: ['must be an array'], title: ['must not be empty'] },
  });
  assert.deepEqual(unknown.formError, {
    message: 'Some fields need attention.', details: ['tags must be an array.'], requestId: 'Request id: r8', retry: false, saveAsNew: false,
  });
  assert.deepEqual(Object.keys(unknown.fieldErrors), ['title']);
});

test('save of a todo item that no longer exists keeps the draft and offers Save as new', () => {
  const gone = present({ saveError: new ApiError({ status: 404, requestId: 'r9' }), dirty: true });
  assert.deepEqual(gone.formError, {
    message: 'This todo item no longer exists.', details: [], requestId: 'Request id: r9', retry: false, saveAsNew: true,
  });
  assert.equal(gone.deleteState, 'hidden', 'nothing left to delete');
});

test('delete: offered for saved todo items only, then the inline confirmation (F-EDIT-6)', () => {
  assert.equal(present().deleteState, 'offer');
  assert.equal(present({ isNew: true, itemId: null }).deleteState, 'hidden');
  assert.equal(present({ confirmingDelete: true }).deleteState, 'confirm');
  const deleting = present({ status: 'deleting' });
  assert.equal(deleting.deleteState, 'deleting');
  assert.equal(deleting.saveDisabled, true);
  assert.equal(deleting.discardDisabled, true);
  assert.equal(deleting.state, 'form');
});

test('a failed delete shows its error without Retry; the Delete action is still there', () => {
  const model = present({ saveError: new ApiError({ status: 503, requestId: 'r10' }), failedAction: 'delete' });
  assert.equal(model.formError?.retry, false);
  assert.equal(model.deleteState, 'offer');
});
