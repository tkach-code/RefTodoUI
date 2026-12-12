import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TodoStore } from '../../../public/src/models/todoStore.js';
import { ApiError } from '../../../public/src/api/apiError.js';

const QUERY = { view: 'all', show: 'all', page: 1, pageSize: 20, today: '2026-12-11' };

function viewPage(title) {
  return {
    items: [{ id: title, title, description: null, priority: 'medium', isCompleted: false, dueDate: null, createdAt: '', updatedAt: '' }],
    page: 1, pageSize: 20, totalItems: 1, totalPages: 1, counts: { total: 1, completed: 0 },
  };
}

class FakeClient extends EventTarget {

  calls = [];

  getView(query, options = {}) {
    return new Promise((resolve, reject) => {
      this.calls.push({ query, signal: options.signal, resolve, reject });
    });
  }

  answer(index, title, backend = 'go') {
    this.dispatchEvent(new CustomEvent('response', { detail: { backend, requestId: `r${index}` } }));
    this.calls[index].resolve({ data: viewPage(title), backend, requestId: `r${index}` });
  }
}

test('load: loading, then ready with the page', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  const done = store.load(QUERY);
  assert.equal(store.status, 'loading');
  assert.equal(store.page, null);
  assert.deepEqual(client.calls[0].query, QUERY);
  client.answer(0, 'a');
  await done;
  assert.equal(store.status, 'ready');
  assert.equal(store.page?.items[0].title, 'a');
  assert.deepEqual(store.query, QUERY);
});

test('load: announces every state change', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  const statuses = [];
  store.addEventListener('change', () => statuses.push(store.status));
  const done = store.load(QUERY);
  client.answer(0, 'a');
  await done;
  assert.deepEqual(statuses.filter((s, i) => s !== statuses[i - 1]), ['loading', 'ready']);
});

test('a response for an older query never replaces a newer one (F-LIST-7)', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  const first = store.load(QUERY);
  const second = store.load({ ...QUERY, page: 2 });
  assert.equal(client.calls[0].signal?.aborted, true, 'the older request is cancelled');
  client.answer(1, 'newer');
  client.answer(0, 'older');
  await Promise.all([first, second]);
  assert.equal(store.page?.items[0].title, 'newer');
  assert.equal(store.query.page, 2);
});

test('a different query clears the page; reloading the same query keeps it on screen', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  const first = store.load(QUERY);
  client.answer(0, 'a');
  await first;

  const again = store.refresh();
  assert.equal(store.status, 'loading');
  assert.equal(store.page?.items[0].title, 'a', 'kept while refreshing');
  client.answer(1, 'b');
  await again;

  const other = store.load({ ...QUERY, view: 'today' });
  assert.equal(store.page, null, 'cleared for a different view');
  client.answer(2, 'c');
  await other;
});

test('a failed load keeps the error for the view to show', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  const done = store.load(QUERY);
  const error = new ApiError({ status: 503, requestId: 'r0' });
  client.calls[0].reject(error);
  await done;
  assert.equal(store.status, 'error');
  assert.equal(store.error, error);
});

test('refresh after an error tries again and clears the error', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  const failed = store.load(QUERY);
  client.calls[0].reject(new ApiError({ status: 0, requestId: 'r0' }));
  await failed;
  const retry = store.refresh();
  assert.equal(store.error, null);
  client.answer(1, 'a');
  await retry;
  assert.equal(store.status, 'ready');
});

test('refresh does nothing before the first load', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  await store.refresh();
  assert.equal(client.calls.length, 0);
});

test('backend follows the most recent response of any call (F-LIST-8)', async () => {
  const client = new FakeClient();
  const store = new TodoStore(client);
  assert.equal(store.backend, null);
  client.dispatchEvent(new CustomEvent('response', { detail: { backend: 'rust', requestId: 'x' } }));
  assert.equal(store.backend, 'rust');
  client.dispatchEvent(new CustomEvent('response', { detail: { backend: null, requestId: 'y' } }));
  assert.equal(store.backend, 'rust', 'a response without X-Backend keeps the last known one');
});

class PatchingClient extends FakeClient {

  patches = [];

  patchItem(id, patch) {
    return new Promise((resolve, reject) => {
      this.patches.push({ id, patch, resolve, reject });
    });
  }
}

async function loadedStore() {
  const client = new PatchingClient();
  const store = new TodoStore(client);
  const done = store.load(QUERY);
  client.answer(0, 'a');
  await done;
  return { client, store };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('toggleCompleted: sends PATCH { isCompleted } and shows the new value at once (F-DONE-1)', async () => {
  const { client, store } = await loadedStore();
  const changes = [];
  store.addEventListener('change', () => changes.push(store.pending.get('a')));
  store.toggleCompleted('a', true);
  assert.deepEqual(client.patches.map(({ id, patch }) => ({ id, patch })), [{ id: 'a', patch: { isCompleted: true } }]);
  assert.equal(store.pending.get('a'), true);
  assert.deepEqual(changes, [true], 'views hear about it before the response');
});

test('toggleCompleted: a second toggle of a pending item is ignored (F-DONE-2)', async () => {
  const { client, store } = await loadedStore();
  store.toggleCompleted('a', true);
  const second = await store.toggleCompleted('a', false);
  assert.equal(client.patches.length, 1);
  assert.deepEqual(second, { outcome: 'ignored' });
  assert.equal(store.pending.get('a'), true);
});

test('toggleCompleted: on success the row takes the saved item in place, then the page reloads (F-DONE-2, F-LIST-5)', async () => {
  const { client, store } = await loadedStore();
  const done = store.toggleCompleted('a', true);
  const saved = { ...store.page.items[0], isCompleted: true, updatedAt: 'later' };
  client.patches[0].resolve({ data: saved, backend: 'go', requestId: 'p0' });
  await settle();
  assert.equal(store.pending.has('a'), false);
  assert.equal(store.page?.items[0], saved, 'same position, saved value');
  assert.equal(client.calls.length, 2, 'the current page is reloaded');
  assert.deepEqual(client.calls[1].query, QUERY);
  client.answer(1, 'b');
  assert.deepEqual(await done, { outcome: 'saved', item: saved });
  assert.equal(store.page?.items[0].title, 'b');
});

test('toggleCompleted: on failure the value rolls back and the error is returned (F-DONE-3)', async () => {
  const { client, store } = await loadedStore();
  const done = store.toggleCompleted('a', true);
  const error = new ApiError({ status: 503, requestId: 'p0' });
  client.patches[0].reject(error);
  assert.deepEqual(await done, { outcome: 'failed', error });
  assert.equal(store.pending.has('a'), false);
  assert.equal(store.page?.items[0].isCompleted, false);
  assert.equal(client.calls.length, 1, 'no reload for a failure that changed nothing');
});

test('toggleCompleted: a todo item that no longer exists fails and the page reloads', async () => {
  const { client, store } = await loadedStore();
  const done = store.toggleCompleted('a', true);
  client.patches[0].reject(new ApiError({ status: 404, requestId: 'p0' }));
  await settle();
  assert.equal(client.calls.length, 2);
  client.answer(1, 'b');
  const result = await done;
  assert.equal(result.outcome, 'failed');
  assert.equal(result.outcome === 'failed' && result.error.kind, 'notFound');
});

test('toggleCompleted: a reload while pending keeps the pending value until the response', async () => {
  const { client, store } = await loadedStore();
  store.toggleCompleted('a', true);
  const reload = store.refresh();
  client.answer(1, 'a');
  await reload;
  assert.equal(store.pending.get('a'), true);
});
