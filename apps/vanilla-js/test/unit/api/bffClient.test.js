import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BffClient } from '../../../public/src/api/bffClient.js';
import { ApiError, kindForStatus, parseRetryAfter } from '../../../public/src/api/apiError.js';

const BASE = 'http://bff.test';
const ITEM = {
  id: '01a0f67a-3800-7287-b4be-8dc448864fa5',
  title: 'Buy milk',
  description: null,
  priority: 'medium',
  isCompleted: false,
  dueDate: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
};

function stubFetch(...responses) {

  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    if (next === undefined) throw new Error('unexpected fetch');
    return next;
  };
  return { fetch, calls };
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Backend': 'go', 'X-Request-Id': 'rid-from-server', ...headers },
  });
}

function problem(status, extra = {}, headers = {}) {
  return new Response(JSON.stringify({ type: 'x', title: 'T', status, detail: `detail ${status}`, ...extra }), {
    status,
    headers: { 'Content-Type': 'application/problem+json', 'X-Request-Id': 'rid-from-server', ...headers },
  });
}

function client(fetch) {
  return new BffClient({ baseUrl: BASE, fetch, newRequestId: () => 'rid-1' });
}

async function rejection(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail('expected a rejection');
}

test('getView: query, X-Request-Id, result and backend', async () => {
  const page = { items: [ITEM], page: 1, pageSize: 20, totalItems: 1, totalPages: 1, counts: { total: 1, completed: 0 } };
  const { fetch, calls } = stubFetch(json(200, page, { 'X-Backend': 'go, rust' }));
  const result = await client(fetch).getView({ view: 'today', show: 'all', page: 2, pageSize: 20, today: '2026-12-11' });

  assert.equal(calls[0].url, `${BASE}/bff/todos?view=today&show=all&page=2&pageSize=20&today=2026-12-11`);
  assert.equal(new Headers(calls[0].init.headers).get('X-Request-Id'), 'rid-1');
  assert.deepEqual(result, { data: page, backend: 'go, rust', requestId: 'rid-from-server' });
});

test('getItem: encodes the id', async () => {
  const { fetch, calls } = stubFetch(json(200, ITEM));
  await client(fetch).getItem('a/b');
  assert.equal(calls[0].url, `${BASE}/api/v1/todos/a%2Fb`);
  assert.equal(calls[0].init.method ?? 'GET', 'GET');
});

test('createItem: POST as application/json', async () => {
  const { fetch, calls } = stubFetch(json(201, ITEM));
  const body = { title: 'Buy milk', description: null, priority: 'medium', isCompleted: false, dueDate: null };
  const result = await client(fetch).createItem(body);
  assert.equal(calls[0].url, `${BASE}/api/v1/todos`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(new Headers(calls[0].init.headers).get('Content-Type'), 'application/json');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), body);
  assert.deepEqual(result.data, ITEM);
});

test('patchItem: PATCH as application/merge-patch+json', async () => {
  const { fetch, calls } = stubFetch(json(200, ITEM));
  await client(fetch).patchItem(ITEM.id, { isCompleted: true });
  assert.equal(calls[0].init.method, 'PATCH');
  assert.equal(new Headers(calls[0].init.headers).get('Content-Type'), 'application/merge-patch+json');
  assert.equal(calls[0].init.body, '{"isCompleted":true}');
});

test('deleteItem: 204 gives null data', async () => {
  const { fetch, calls } = stubFetch(new Response(null, { status: 204, headers: { 'X-Backend': 'node' } }));
  const result = await client(fetch).deleteItem(ITEM.id);
  assert.equal(calls[0].init.method, 'DELETE');
  assert.deepEqual(result, { data: null, backend: 'node', requestId: 'rid-1' });
});

test('a trailing slash on the base URL is not doubled', async () => {
  const { fetch, calls } = stubFetch(json(200, ITEM));
  await new BffClient({ baseUrl: `${BASE}/`, fetch, newRequestId: () => 'r' }).getItem('x');
  assert.equal(calls[0].url, `${BASE}/api/v1/todos/x`);
});

test('every response, errors included, is reported with its backend and request id', async () => {
  const { fetch } = stubFetch(json(200, ITEM), problem(404, {}, { 'X-Backend': 'rust' }));
  const api = client(fetch);

  const seen = [];
  api.addEventListener('response', (event) => seen.push((event).detail));
  await api.getItem('x');
  await rejection(api.getItem('y'));
  assert.deepEqual(seen, [
    { backend: 'go', requestId: 'rid-from-server' },
    { backend: 'rust', requestId: 'rid-from-server' },
  ]);
});

test('Problem Details become an ApiError of the matching kind', async () => {
  const cases = [
    [422, 'validation'],
    [404, 'notFound'],
    [429, 'rateLimited'],
    [401, 'unauthorized'],
    [502, 'unavailable'],
    [503, 'unavailable'],
    [400, 'bug'],
    [415, 'bug'],
    [500, 'bug'],
  ];
  for (const [status, kind] of cases) {
    const { fetch } = stubFetch(problem((status)));
    const error = await rejection(client(fetch).getItem('x'));
    assert.ok(error instanceof ApiError, `${status}`);
    assert.equal(error.status, status);
    assert.equal(error.kind, kind, `${status}`);
    assert.equal(error.detail, `detail ${status}`);
    assert.equal(error.requestId, 'rid-from-server');
  }
});

test('422 carries field errors', async () => {
  const errors = { priority: ['must be one of: low, medium, high'], title: ['must not be empty'] };
  const { fetch } = stubFetch(problem(422, { errors }));
  const error = await rejection(client(fetch).createItem({ title: '' }));
  assert.deepEqual(error.fieldErrors, errors);
});

test('429 carries Retry-After in seconds', async () => {
  const { fetch } = stubFetch(problem(429, {}, { 'Retry-After': '17' }));
  const error = await rejection(client(fetch).getItem('x'));
  assert.equal(error.retryAfter, 17);
});

test('an error body that is not JSON still gives an ApiError', async () => {
  const { fetch } = stubFetch(new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }));
  const error = await rejection(client(fetch).getItem('x'));
  assert.equal(error.kind, 'unavailable');
  assert.equal(error.detail, null);
  assert.deepEqual(error.fieldErrors, {});
  assert.equal(error.requestId, 'rid-1', 'falls back to the id that was sent');
});

test('a network failure is unavailable with status 0', async () => {
  const { fetch } = stubFetch(new TypeError('Failed to fetch'));
  const error = await rejection(client(fetch).getItem('x'));
  assert.ok(error instanceof ApiError);
  assert.equal(error.kind, 'unavailable');
  assert.equal(error.status, 0);
  assert.equal(error.requestId, 'rid-1');
});

test('an aborted request rejects with the AbortError, not an ApiError', async () => {
  const { fetch } = stubFetch(new DOMException('The operation was aborted.', 'AbortError'));
  const error = await rejection(client(fetch).getItem('x'));
  assert.equal(error.name, 'AbortError');
});

test('a success body that is not JSON is a bug', async () => {
  const { fetch } = stubFetch(new Response('nope', { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const error = await rejection(client(fetch).getItem('x'));
  assert.equal(error.kind, 'bug');
  assert.equal(error.status, 200);
});

test('kindForStatus: statuses outside the table are bugs', () => {
  assert.equal(kindForStatus(405), 'bug');
  assert.equal(kindForStatus(504), 'unavailable');
});

test('parseRetryAfter: seconds, HTTP date, or nothing', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  assert.equal(parseRetryAfter('30', now), 30);
  assert.equal(parseRetryAfter('Fri, 11 Dec 2026 12:00:45 GMT', now), 45);
  assert.equal(parseRetryAfter('Fri, 11 Dec 2026 11:00:00 GMT', now), 0);
  assert.equal(parseRetryAfter(null, now), null);
  assert.equal(parseRetryAfter('soon', now), null);
});
