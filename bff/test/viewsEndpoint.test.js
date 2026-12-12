import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { startBff, todo } from './helpers/bff.js';
import { pagedTodos, sendJson, startStubGateway } from './helpers/stubGateway.js';

const TODAY = '2026-12-11';
let gateway;
let bff;

before(async () => {
  gateway = await startStubGateway();
  bff = await startBff(gateway.url);
});
after(async () => { await bff.close(); await gateway.close(); });
beforeEach(() => { gateway.requests.length = 0; });

const many = (n, extra = () => ({})) => Array.from({ length: n }, (_, i) => todo({ id: `id-${String(i).padStart(4, '0')}`, ...extra(i) }));
const view = (query) => fetch(`${bff.url}/bff/todos?${new URLSearchParams({ today: TODAY, ...query })}`);

describe('GET /bff/todos', () => {
  test('reads every gateway page with pageSize 100 and the same request id', async () => {
    gateway.handler = pagedTodos(many(250));
    const response = await fetch(`${bff.url}/bff/todos?today=${TODAY}`, { headers: { 'X-Request-Id': 'one-id' } });
    assert.equal(response.status, 200);
    const urls = gateway.requests.map((r) => r.url).sort();
    assert.deepEqual(urls, [1, 2, 3].map((p) => `/api/v1/todos?page=${p}&pageSize=100`));
    assert.ok(gateway.requests.every((r) => r.headers['x-request-id'] === 'one-id' && r.headers['x-api-key'] === 'test-key'));
    const body = await response.json();
    assert.equal(body.totalItems, 250);
    assert.equal(body.totalPages, 13);
    assert.equal(body.items.length, 20);
  });

  test('reads at most 4 pages at a time', async () => {
    let inFlight = 0;
    let peak = 0;
    const serve = pagedTodos(many(1000));
    gateway.handler = (req, res) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      setTimeout(() => { inFlight--; serve(req, res); }, 20);
    };
    await view({});
    assert.equal(gateway.requests.length, 10);
    assert.ok(peak <= 4, `peak ${peak}`);
  });

  test('returns the requested page in view order with counts', async () => {
    gateway.handler = pagedTodos([
      todo({ id: 'u1', dueDate: '2026-12-20', priority: 'low' }),
      todo({ id: 'd1', isCompleted: true }),
      todo({ id: 't1', dueDate: TODAY }),
      todo({ id: 'n1' }),
    ]);
    const body = await (await view({ view: 'all', pageSize: '2', page: '2' })).json();
    assert.deepEqual(body.items.map((i) => i.id), ['n1', 'd1']);
    assert.deepEqual({ ...body, items: undefined }, {
      items: undefined, page: 2, pageSize: 2, totalItems: 4, totalPages: 2, counts: { total: 4, completed: 1 },
    });
  });

  test('items keep the contract shape, unchanged', async () => {
    const item = todo({ id: 'x1', description: 'Milk 😀', dueDate: '2026-12-24', priority: 'high' });
    gateway.handler = pagedTodos([item]);
    const body = await (await view({})).json();
    assert.deepEqual(body.items, [item]);
  });

  test('removes duplicates caused by pages shifting', async () => {
    const items = many(150);
    gateway.handler = (req, res) => {
      const page = Number(new URL(req.url, 'http://s').searchParams.get('page'));

      const slice = page === 1 ? items.slice(0, 100) : items.slice(99, 150);
      sendJson(res, 200, { items: slice, page, pageSize: 100, totalItems: 150, totalPages: 2 });
    };
    const body = await (await view({ pageSize: '100', page: '2' })).json();
    assert.equal(body.totalItems, 150);
  });

  test('lists the distinct backends that answered', async () => {
    const order = ['go', 'rust', 'go'];
    gateway.handler = pagedTodos(many(300), { backendFor: (page) => order[page - 1] });
    const response = await view({});
    const backends = response.headers.get('x-backend').split(', ').sort();
    assert.deepEqual(backends, ['go', 'rust']);
  });

  test('a failing gateway page is returned as the gateway sent it', async () => {
    const serve = pagedTodos(many(250));
    gateway.handler = (req, res) => {
      if (req.url.includes('page=2')) {
        res.writeHead(429, { 'Content-Type': 'application/problem+json', 'Retry-After': '5' });
        res.end(JSON.stringify({ status: 429, type: 'https://todo.example/problems/rate-limited' }));
        return;
      }
      serve(req, res);
    };
    const response = await view({});
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), '5');
    assert.equal((await response.json()).type, 'https://todo.example/problems/rate-limited');
  });

  test('a failing first page stops at once', async () => {
    gateway.handler = (req, res) => { res.writeHead(401, { 'Content-Type': 'application/problem+json' }); res.end('{"status":401}'); };
    const response = await view({});
    assert.equal(response.status, 401);
    assert.equal(gateway.requests.length, 1);
  });

  test('a page past the end is empty, like the contract', async () => {
    gateway.handler = pagedTodos(many(3));
    const body = await (await view({ page: '9' })).json();
    assert.deepEqual(body.items, []);
    assert.equal(body.totalPages, 1);
  });

  test('no todo items: one gateway call, zero pages', async () => {
    gateway.handler = pagedTodos([]);
    const body = await (await view({ view: 'today' })).json();
    assert.deepEqual(body, { items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0, counts: { total: 0, completed: 0 } });
    assert.equal(gateway.requests.length, 1);
  });

  test('invalid query → 400 with all errors and no gateway call', async () => {
    const response = await fetch(`${bff.url}/bff/todos?view=week&page=0`);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('content-type'), 'application/problem+json');
    assert.deepEqual(await response.json(), {
      type: 'https://todo.example/problems/bad-request',
      title: 'Bad Request',
      status: 400,
      detail: 'The request is malformed.',
      instance: '/bff/todos',
      errors: {
        page: ['must be an integer greater than or equal to 1'],
        today: ['is required'],
        view: ['must be one of: all, today, upcoming, completed'],
      },
    });
    assert.equal(gateway.requests.length, 0);
  });

  test('gateway returning a malformed page → 502', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, { nope: true });
    const response = await view({});
    assert.equal(response.status, 502);
  });
});
