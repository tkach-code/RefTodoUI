import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { startBff } from './helpers/bff.js';
import { sendJson, startStubGateway } from './helpers/stubGateway.js';

const ID = '01a0f67a-3800-7287-b4be-8dc448864fa5';
let gateway;
let bff;

before(async () => {
  gateway = await startStubGateway();
  bff = await startBff(gateway.url);
});
after(async () => { await bff.close(); await gateway.close(); });
beforeEach(() => { gateway.requests.length = 0; });

describe('request to the gateway', () => {
  test('adds the configured API key and drops the browser key', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, {});
    await fetch(`${bff.url}/api/v1/todos`, { headers: { 'X-API-Key': 'from-browser' } });
    assert.equal(gateway.requests[0].headers['x-api-key'], 'test-key');
  });

  test('forwards path, query, method, Content-Type and X-Request-Id', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, {});
    await fetch(`${bff.url}/api/v1/todos/${ID}?x=1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/merge-patch+json', 'X-Request-Id': 'req-123' },
      body: '{"isCompleted":true}',
    });
    const seen = gateway.requests[0];
    assert.equal(seen.method, 'PATCH');
    assert.equal(seen.url, `/api/v1/todos/${ID}?x=1`);
    assert.equal(seen.headers['content-type'], 'application/merge-patch+json');
    assert.equal(seen.headers['x-request-id'], 'req-123');
    assert.ok(seen.headers['x-forwarded-for']);
  });

  test('generates an X-Request-Id when the browser sends none, and returns it', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, {});
    const response = await fetch(`${bff.url}/api/v1/todos`);
    const sent = gateway.requests[0].headers['x-request-id'];
    assert.match(sent, /^[0-9a-f-]{36}$/);
    assert.equal(response.headers.get('x-request-id'), sent);
  });

  test('relays the body byte for byte, even when it is not valid JSON', async () => {
    gateway.handler = (req, res) => sendJson(res, 400, { status: 400 });
    const body = '{"title": "Buy milk", broken';
    await fetch(`${bff.url}/api/v1/todos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(gateway.requests[0].body.toString('utf8'), body);
  });

  test('sends no Content-Type when the browser sent none', async () => {
    gateway.handler = (req, res) => sendJson(res, 415, {});
    await fetch(`${bff.url}/api/v1/todos`, { method: 'POST', body: new Uint8Array([123, 125]) });
    assert.equal(gateway.requests[0].headers['content-type'], undefined);
  });
});

describe('response to the browser', () => {
  const cases = [
    { name: '200 list', status: 200, body: { items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } },
    { name: '201 created', status: 201, body: { id: ID }, headers: { Location: `/api/v1/todos/${ID}` } },
    { name: '400 bad request', status: 400, body: { type: 'https://todo.example/problems/bad-request' }, problem: true },
    { name: '404 not found', status: 404, body: { type: 'https://todo.example/problems/not-found' }, problem: true },
    { name: '405 not allowed', status: 405, body: {}, problem: true, headers: { Allow: 'GET, POST' } },
    { name: '415 media type', status: 415, body: {}, problem: true },
    { name: '422 validation', status: 422, body: { errors: { title: ['must not be empty'] } }, problem: true },
    { name: '429 rate limited', status: 429, body: {}, problem: true, headers: { 'Retry-After': '7', 'RateLimit-Remaining': '0' } },
    { name: '503 unavailable', status: 503, body: {}, problem: true },
  ];
  for (const c of cases) {
    test(`${c.name}: status, body and contract headers unchanged`, async () => {
      const contentType = c.problem ? 'application/problem+json' : 'application/json; charset=utf-8';
      gateway.handler = (req, res) => {
        res.writeHead(c.status, { 'Content-Type': contentType, 'X-Backend': 'rust', 'X-Request-Id': 'gw-id', 'X-Internal': 'secret', ...c.headers });
        res.end(JSON.stringify(c.body));
      };
      const response = await fetch(`${bff.url}/api/v1/todos`);
      assert.equal(response.status, c.status);
      assert.deepEqual(await response.json(), c.body);
      assert.equal(response.headers.get('content-type'), contentType);
      assert.equal(response.headers.get('x-backend'), 'rust');
      assert.equal(response.headers.get('x-request-id'), 'gw-id');
      assert.equal(response.headers.get('x-internal'), null);
      for (const [name, value] of Object.entries(c.headers ?? {})) assert.equal(response.headers.get(name), value);
    });
  }

  test('204 has no body', async () => {
    gateway.handler = (req, res) => { res.writeHead(204, { 'X-Backend': 'node' }); res.end(); };
    const response = await fetch(`${bff.url}/api/v1/todos/${ID}`, { method: 'DELETE' });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('x-backend'), 'node');
    assert.equal(await response.text(), '');
  });

  test('a trailing-slash path still reaches the gateway, which decides', async () => {
    gateway.handler = (req, res) => sendJson(res, 404, {});
    const response = await fetch(`${bff.url}/api/v1/todos/`);
    assert.equal(gateway.requests[0].url, '/api/v1/todos/');
    assert.equal(response.status, 404);
  });
});

describe('BFF-produced errors', () => {
  test('gateway not reachable → 502 Problem Details without X-Backend', async () => {
    const down = await startBff('http://127.0.0.1:9');
    try {
      const response = await fetch(`${down.url}/api/v1/todos?page=2`);
      assert.equal(response.status, 502);
      assert.equal(response.headers.get('content-type'), 'application/problem+json');
      assert.equal(response.headers.get('x-backend'), null);
      assert.deepEqual(await response.json(), {
        type: 'https://todo.example/problems/service-unavailable',
        title: 'Service Unavailable',
        status: 502,
        detail: 'No backend is available to handle the request.',
        instance: '/api/v1/todos',
      });
    } finally {
      await down.close();
    }
  });

  test('gateway too slow → 502', async () => {
    const slow = await startBff(gateway.url, { GATEWAY_TIMEOUT_MS: '100' });
    gateway.handler = (req, res) => setTimeout(() => sendJson(res, 200, {}), 500);
    try {
      const response = await fetch(`${slow.url}/api/v1/todos`);
      assert.equal(response.status, 502);
    } finally {
      await slow.close();
    }
  });

  test('unknown route → 404 Problem Details', async () => {
    const response = await fetch(`${bff.url}/nope?x=1`);
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.equal(body.type, 'https://todo.example/problems/not-found');
    assert.equal(body.instance, '/nope');
    assert.equal(gateway.requests.length, 0);
  });

  test('/bff/health is ok and does not call the gateway', async () => {
    const response = await fetch(`${bff.url}/bff/health`);
    assert.deepEqual(await response.json(), { status: 'ok' });
    assert.equal(gateway.requests.length, 0);
  });

  test('wrong method on a /bff route → 405 with Allow', async () => {
    const response = await fetch(`${bff.url}/bff/health`, { method: 'POST' });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET');
  });

  test('logs one line per request without the API key', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, {}, { 'X-Backend': 'go' });
    await fetch(`${bff.url}/api/v1/todos`, { headers: { 'X-Request-Id': 'log-me' } });
    const line = bff.logs.find((l) => l.includes('log-me'));
    assert.match(line, /log-me GET \/api\/v1\/todos 200 backend=go [\d.]+ms$/);
    assert.ok(!bff.logs.some((l) => l.includes('test-key')));
  });
});

describe('CORS', () => {
  test('preflight from an allowed origin is answered', async () => {
    const response = await fetch(`${bff.url}/api/v1/todos`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'content-type,x-request-id' },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.match(response.headers.get('access-control-allow-methods'), /PATCH/);
    assert.equal(response.headers.get('access-control-allow-headers'), 'Content-Type,X-Request-Id');
    assert.equal(gateway.requests.length, 0);
  });

  test('actual response exposes the contract headers', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, {});
    const response = await fetch(`${bff.url}/api/v1/todos`, { headers: { Origin: 'http://localhost:5173' } });
    const exposed = response.headers.get('access-control-expose-headers');
    for (const name of ['X-Backend', 'X-Request-Id', 'Location', 'Retry-After', 'RateLimit-Remaining']) {
      assert.ok(exposed.includes(name), name);
    }
  });

  test('an origin not on the list gets no CORS headers', async () => {
    gateway.handler = (req, res) => sendJson(res, 200, {});
    const response = await fetch(`${bff.url}/api/v1/todos`, { headers: { Origin: 'http://evil.test' } });
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  });
});
