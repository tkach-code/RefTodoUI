import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorModel } from '../../../public/src/models/editorModel.js';
import { ApiError } from '../../../public/src/api/apiError.js';

function item(overrides = {}) {
  return {
    id: 'id-1', title: 'Review API changes', description: 'Check the endpoints.', priority: 'high',
    isCompleted: false, dueDate: '2026-12-11', createdAt: '', updatedAt: '', ...overrides,
  };
}

class FakeClient {

  calls = [];

  #call(method, args, signal) {
    return new Promise((resolve, reject) => this.calls.push({ method, args, signal, resolve, reject }));
  }
  getItem(id, options = {}) { return this.#call('getItem', [id], options.signal); }
  createItem(body) { return this.#call('createItem', [body]); }
  patchItem(id, patch) { return this.#call('patchItem', [id, patch]); }
  deleteItem(id) { return this.#call('deleteItem', [id]); }

  answer(index, data) {
    this.calls[index].resolve({ data, backend: 'go', requestId: `r${index}` });
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

async function openedEditor(saved = item()) {
  const client = new FakeClient();
  const editor = new EditorModel(client);
  editor.open(saved.id);
  client.answer(0, saved);
  await settle();
  return { client, editor };
}

test('a new todo item starts as a blank draft, clean and not savable', () => {
  const editor = new EditorModel(new FakeClient());
  editor.openNew();
  assert.equal(editor.status, 'ready');
  assert.equal(editor.isNew, true);
  assert.equal(editor.saved, null);
  assert.deepEqual(editor.draft, { title: '', description: '', priority: 'medium', isCompleted: false, dueDate: '' });
  assert.equal(editor.dirty, false);
  assert.equal(editor.canSave, false);
});

test('opening loads the todo item by id (F-EDIT-1)', async () => {
  const client = new FakeClient();
  const editor = new EditorModel(client);
  editor.open('id-1');
  assert.equal(editor.status, 'loading');
  assert.deepEqual(client.calls[0].args, ['id-1']);
  client.answer(0, item());
  await settle();
  assert.equal(editor.status, 'ready');
  assert.equal(editor.itemId, 'id-1');
  assert.equal(editor.draft.title, 'Review API changes');
  assert.equal(editor.draft.description, 'Check the endpoints.');
  assert.equal(editor.dirty, false);
});

test('opening the same todo item again does not reload it', async () => {
  const { client, editor } = await openedEditor();
  editor.open('id-1');
  assert.equal(client.calls.length, 1);
  assert.equal(editor.status, 'ready');
});

test('a load for an item no longer open is ignored, and cancelled', async () => {
  const client = new FakeClient();
  const editor = new EditorModel(client);
  editor.open('id-1');
  editor.open('id-2');
  assert.equal(client.calls[0].signal?.aborted, true);
  client.answer(1, item({ id: 'id-2', title: 'Second' }));
  client.answer(0, item());
  await settle();
  assert.equal(editor.itemId, 'id-2');
  assert.equal(editor.draft.title, 'Second');
});

test('a failed load keeps the error; retry loads again', async () => {
  const client = new FakeClient();
  const editor = new EditorModel(client);
  editor.open('id-1');
  const error = new ApiError({ status: 404, requestId: 'r0' });
  client.calls[0].reject(error);
  await settle();
  assert.equal(editor.status, 'loadError');
  assert.equal(editor.loadError, error);
  editor.retry();
  assert.equal(editor.status, 'loading');
  client.answer(1, item());
  await settle();
  assert.equal(editor.status, 'ready');
  assert.equal(editor.loadError, null);
});

test('close forgets the todo item', async () => {
  const { editor } = await openedEditor();
  editor.close();
  assert.equal(editor.status, 'closed');
  assert.equal(editor.itemId, null);
  assert.equal(editor.dirty, false);
});

test('editing changes the draft and makes it dirty; editing back makes it clean', async () => {
  const { editor } = await openedEditor();
  const changes = [];
  editor.addEventListener('change', () => changes.push(editor.draft.priority));
  editor.edit('priority', 'low');
  assert.equal(editor.dirty, true);
  assert.equal(editor.canSave, true);
  editor.edit('priority', 'high');
  assert.equal(editor.dirty, false);
  assert.deepEqual(changes, ['low', 'high']);
});

test('field errors show for fields the person changed, and for every field after a save attempt', async () => {
  const editor = new EditorModel(new FakeClient());
  editor.openNew();
  editor.edit('priority', 'low');
  assert.deepEqual(editor.errors, {}, 'an untouched empty title is not flagged yet');
  assert.equal(editor.canSave, false, 'but the draft cannot be saved');
  assert.deepEqual(await editor.save(), { outcome: 'invalid' });
  assert.deepEqual(editor.errors, { title: ['must not be empty'] });

  const other = new EditorModel(new FakeClient());
  other.openNew();
  other.edit('title', 'x');
  other.edit('title', '   ');
  assert.deepEqual(other.errors, { title: ['must not be empty'] });
});

test('saving a new draft creates it with the full body (F-EDIT-2, F-EDIT-4)', async () => {
  const client = new FakeClient();
  const editor = new EditorModel(client);
  editor.openNew();
  editor.edit('title', '  Buy milk ');
  const done = editor.save();
  assert.equal(editor.status, 'saving');
  assert.equal(editor.canSave, false, 'not while saving');
  assert.equal(client.calls[0].method, 'createItem');
  assert.deepEqual(client.calls[0].args, [{ title: 'Buy milk', description: null, priority: 'medium', isCompleted: false, dueDate: null }]);
  const created = item({ id: 'id-9', title: 'Buy milk', description: null, priority: 'medium', dueDate: null });
  client.answer(0, created);
  assert.deepEqual(await done, { outcome: 'saved', item: created, created: true });
  assert.equal(editor.status, 'ready');
  assert.equal(editor.isNew, false);
  assert.equal(editor.itemId, 'id-9');
  assert.equal(editor.saved, created);
  assert.equal(editor.dirty, false);
});

test('saving an existing item sends only the changed fields, cleared ones as null (F-EDIT-2)', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('description', '');
  editor.edit('dueDate', '');
  editor.edit('isCompleted', true);
  const done = editor.save();
  assert.equal(client.calls[1].method, 'patchItem');
  assert.deepEqual(client.calls[1].args, ['id-1', { description: null, isCompleted: true, dueDate: null }]);
  const saved = item({ description: null, dueDate: null, isCompleted: true });
  client.answer(1, saved);
  assert.deepEqual(await done, { outcome: 'saved', item: saved, created: false });
  assert.equal(editor.saved, saved);
  assert.equal(editor.dirty, false);
});

test('save does nothing for a clean draft or while saving', async () => {
  const { client, editor } = await openedEditor();
  assert.deepEqual(await editor.save(), { outcome: 'ignored' });
  editor.edit('title', 'New title');
  editor.save();
  assert.deepEqual(await editor.save(), { outcome: 'ignored' });
  assert.equal(client.calls.length, 2);
});

test('edits made while saving are kept, and stay dirty', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('title', 'First');
  const done = editor.save();
  editor.edit('title', 'Second');
  client.answer(1, item({ title: 'First' }));
  await done;
  assert.equal(editor.saved?.title, 'First');
  assert.equal(editor.draft.title, 'Second');
  assert.equal(editor.dirty, true);
});

test('a failed save keeps the draft and the error; 422 errors show next to their fields', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('title', 'Changed');
  const done = editor.save();
  const error = new ApiError({ status: 422, requestId: 'r1', fieldErrors: { title: ['must be at most 200 characters'] } });
  client.calls[1].reject(error);
  assert.deepEqual(await done, { outcome: 'failed', error });
  assert.equal(editor.status, 'ready');
  assert.equal(editor.saveError, error);
  assert.equal(editor.draft.title, 'Changed');
  assert.deepEqual(editor.errors, { title: ['must be at most 200 characters'] });
  editor.edit('title', 'Changed again');
  assert.deepEqual(editor.errors, {}, 'a server error goes once its field is edited');
});

test('discard puts back the saved values; for a new draft, a blank draft', async () => {
  const { editor } = await openedEditor();
  editor.edit('title', '');
  editor.discard();
  assert.equal(editor.draft.title, 'Review API changes');
  assert.equal(editor.dirty, false);
  assert.deepEqual(editor.errors, {});

  const fresh = new EditorModel(new FakeClient());
  fresh.openNew();
  fresh.edit('title', 'Something');
  fresh.discard();
  assert.equal(fresh.dirty, false);
});

test('adoptSaved: a clean editor takes the new value of its item; a dirty one or another item is left alone (F-DONE-4)', async () => {
  const { editor } = await openedEditor();
  const completed = item({ isCompleted: true });
  assert.equal(editor.adoptSaved(completed), true);
  assert.equal(editor.draft.isCompleted, true);
  assert.equal(editor.saved, completed);

  editor.edit('title', 'Unsaved');
  assert.equal(editor.adoptSaved(item({ isCompleted: false })), false);
  assert.equal(editor.draft.isCompleted, true);
  assert.equal(editor.adoptSaved(item({ id: 'other' })), false);
});

test('delete asks first: askDelete opens the confirmation, cancelDelete closes it', async () => {
  const { client, editor } = await openedEditor();
  editor.askDelete();
  assert.equal(editor.confirmingDelete, true);
  editor.cancelDelete();
  assert.equal(editor.confirmingDelete, false);
  assert.equal(client.calls.length, 1, 'nothing sent');
});

test('delete is offered only for a saved todo item', () => {
  const editor = new EditorModel(new FakeClient());
  editor.openNew();
  editor.askDelete();
  assert.equal(editor.confirmingDelete, false);
});

test('confirmed delete sends DELETE; 204 deletes', async () => {
  const { client, editor } = await openedEditor();
  editor.askDelete();
  const done = editor.confirmDelete();
  assert.equal(editor.status, 'deleting');
  assert.equal(editor.canSave, false);
  assert.deepEqual(client.calls[1].args, ['id-1']);
  assert.equal(client.calls[1].method, 'deleteItem');
  client.answer(1, null);
  assert.deepEqual(await done, { outcome: 'deleted', id: 'id-1', title: 'Review API changes' });
});

test('a todo item already gone (404) counts as deleted', async () => {
  const { client, editor } = await openedEditor();
  editor.askDelete();
  const done = editor.confirmDelete();
  client.calls[1].reject(new ApiError({ status: 404, requestId: 'r1' }));
  assert.equal((await done).outcome, 'deleted');
});

test('a failed delete keeps the editor and the draft, and shows the error', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('title', 'Unsaved');
  editor.askDelete();
  const done = editor.confirmDelete();
  const error = new ApiError({ status: 503, requestId: 'r1' });
  client.calls[1].reject(error);
  assert.deepEqual(await done, { outcome: 'failed', error });
  assert.equal(editor.status, 'ready');
  assert.equal(editor.confirmingDelete, false);
  assert.equal(editor.saveError, error);
  assert.equal(editor.failedAction, 'delete');
  assert.equal(editor.draft.title, 'Unsaved');
});

test('confirmDelete without asking first does nothing', async () => {
  const { client, editor } = await openedEditor();
  assert.deepEqual(await editor.confirmDelete(), { outcome: 'ignored' });
  assert.equal(client.calls.length, 1);
});

test('editing or saving closes an open delete confirmation', async () => {
  const { editor } = await openedEditor();
  editor.askDelete();
  editor.edit('title', 'Changed');
  assert.equal(editor.confirmingDelete, false);
});

test('saveAsNew: after a 404 save, the draft is created as a new todo item', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('title', 'Rescued');
  const failed = editor.save();
  client.calls[1].reject(new ApiError({ status: 404, requestId: 'r1' }));
  await failed;
  assert.equal(editor.dirty, true, 'the draft is kept');
  const done = editor.saveAsNew();
  assert.equal(client.calls[2].method, 'createItem');
  assert.deepEqual(client.calls[2].args, [{ title: 'Rescued', description: 'Check the endpoints.', priority: 'high', isCompleted: false, dueDate: '2026-12-11' }]);
  const created = item({ id: 'id-7', title: 'Rescued' });
  client.answer(2, created);
  assert.deepEqual(await done, { outcome: 'saved', item: created, created: true });
  assert.equal(editor.itemId, 'id-7');
  assert.equal(editor.saveError, null);
  assert.equal(editor.dirty, false);
});

test('saveAsNew does nothing unless the last save found the todo item gone', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('title', 'Changed');
  assert.deepEqual(await editor.saveAsNew(), { outcome: 'ignored' });
  assert.equal(client.calls.length, 1);
});

test('unknown 422 keys are kept with the field errors, so they can be shown at the top', async () => {
  const { client, editor } = await openedEditor();
  editor.edit('title', 'Changed');
  const done = editor.save();
  client.calls[1].reject(new ApiError({ status: 422, requestId: 'r1', fieldErrors: { tags: ['must be an array'] } }));
  await done;
  assert.deepEqual(editor.errors, { tags: ['must be an array'] });
});
