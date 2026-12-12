// @ts-check

import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const PRIORITIES = ['high', 'medium', 'low'];
const PROBLEM = 'https://todo.example/problems/';
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function createStubBff({ origin = 'http://localhost:8081', items = [] } = {}) {
  let counter = 0;

  let store = new Map();

  let failures = [];

  const add = (fields) => {
    counter += 1;
    const now = new Date().toISOString();

    const item = {
      id: `id-${String(counter).padStart(4, '0')}`, title: '', description: null, priority: 'medium',
      isCompleted: false, dueDate: null, createdAt: now, updatedAt: now, ...fields,
    };
    store.set(item.id, item);
    return item;
  };

  const reset = (list) => {
    store = new Map();
    counter = 0;
    failures = [];
    list.forEach(add);
  };
  reset(items);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://stub');
    const requestId = String(req.headers['x-request-id'] ?? randomUUID());

    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Expose-Headers': 'X-Backend, X-Request-Id, Location, Retry-After',
      'X-Request-Id': requestId,
    };

    const send = (status, body, headers = {}) => {
      const type = status >= 400 ? 'application/problem+json' : 'application/json';
      res.writeHead(status, { ...cors, ...(body === undefined ? {} : { 'Content-Type': type }), ...headers });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };

    const problem = (status, kind, errors, headers) => send(status, {
      type: PROBLEM + kind, title: kind, status, detail: `Stub ${kind}.`, ...(errors ? { errors } : {}),
    }, headers);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...cors,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
        'Access-Control-Allow-Headers': 'Content-Type, X-Request-Id',
      });
      res.end();
      return;
    }

    const body = await readJson(req);
    if (url.pathname === '/__stub/fail' && req.method === 'POST') {
      failures.push({
        method: String(body?.method ?? 'ANY'),
        status: Number(body?.status ?? 503),
        errors: body?.errors,
        retryAfter: body?.retryAfter,
      });
      send(204);
      return;
    }
    if (url.pathname === '/__stub/reset' && req.method === 'POST') {
      reset(Array.isArray(body?.items) ? body.items : []);
      send(204);
      return;
    }

    const failure = failures.findIndex((f) => f.method === 'ANY' || f.method === req.method);
    if (failure !== -1 && url.pathname !== '/bff/health') {
      const { status, errors, retryAfter } = failures.splice(failure, 1)[0];
      const kinds = { 401: 'unauthorized', 404: 'not-found', 422: 'validation', 429: 'rate-limited', 500: 'internal' };
      const headers = retryAfter === undefined ? {} : { 'Retry-After': String(retryAfter) };
      problem(status, kinds[(status)] ?? 'service-unavailable', errors, headers);
      return;
    }

    const backend = { 'X-Backend': 'stub' };
    if (url.pathname === '/bff/health') return send(200, { status: 'ok' });
    if (url.pathname === '/bff/todos' && req.method === 'GET') {
      const result = viewPage([...store.values()], url.searchParams);
      return 'errors' in result ? problem(400, 'bad-request', result.errors) : send(200, result, backend);
    }
    if (url.pathname === '/api/v1/todos' && req.method === 'POST') {
      const errors = validate(body, true);
      if (errors) return problem(422, 'validation', errors);
      const item = add({ ...body, title: body.title.trim() });
      return send(201, item, { ...backend, Location: `/api/v1/todos/${item.id}` });
    }
    const match = /^\/api\/v1\/todos\/([^/]+)$/.exec(url.pathname);
    if (match) {
      const item = store.get(decodeURIComponent(match[1]));
      if (item === undefined) return problem(404, 'not-found');
      if (req.method === 'GET') return send(200, item, backend);
      if (req.method === 'DELETE') {
        store.delete(item.id);
        return send(204, undefined, backend);
      }
      if (req.method === 'PATCH') {
        const errors = validate(body, false);
        if (errors) return problem(422, 'validation', errors);
        const updated = { ...item, ...body, id: item.id, updatedAt: new Date().toISOString() };
        if (typeof body.title === 'string') updated.title = body.title.trim();
        store.set(item.id, updated);
        return send(200, updated, backend);
      }
    }
    problem(404, 'not-found');
  });

  return { server, reset };
}

function viewPage(all, params) {
  const view = params.get('view') ?? 'all';
  const show = params.get('show') ?? 'all';
  const today = params.get('today') ?? '';
  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('pageSize') ?? 20);

  const errors = {};
  if (!['all', 'today', 'upcoming', 'completed'].includes(view)) errors.view = ['must be one of: all, today, upcoming, completed'];
  if (!['all', 'todo', 'finished'].includes(show)) errors.show = ['must be one of: all, todo, finished'];
  if (!DATE.test(today)) errors.today = [today ? 'must be a valid date in YYYY-MM-DD format' : 'is required'];
  if (!Number.isInteger(page) || page < 1) errors.page = ['must be an integer greater than or equal to 1'];
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) errors.pageSize = ['must be an integer between 1 and 100'];
  if (Object.keys(errors).length > 0) return { errors };

  const inView = all.filter((item) => {
    if (view === 'today') return !item.isCompleted && item.dueDate === today;
    if (view === 'upcoming') return !item.isCompleted && item.dueDate !== null && item.dueDate > today;
    if (view === 'completed') return item.isCompleted;
    return true;
  });
  const counts = { total: inView.length, completed: inView.filter((item) => item.isCompleted).length };
  const shown = inView
    .filter((item) => show === 'all' || item.isCompleted === (show === 'finished'))
    .sort(compareItems);
  return {
    items: shown.slice((page - 1) * pageSize, page * pageSize),
    page, pageSize, totalItems: shown.length, totalPages: Math.ceil(shown.length / pageSize), counts,
  };
}

function compareItems(a, b) {
  if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  if (!a.isCompleted && a.priority !== b.priority) return PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function validate(body, creating) {

  const errors = {};
  if (body === null || typeof body !== 'object') return { body: ['must be a JSON object'] };
  if (creating || 'title' in body) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title === '') errors.title = ['must not be empty'];
    else if ([...title].length > 200) errors.title = ['must be at most 200 characters'];
  }
  if ('priority' in body && !PRIORITIES.includes(body.priority)) errors.priority = ['must be one of: low, medium, high'];
  if ('dueDate' in body && body.dueDate !== null && !DATE.test(body.dueDate)) {
    errors.dueDate = ['must be a valid date in YYYY-MM-DD format'];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

async function readJson(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function sampleItems(today = new Date()) {
  const day = (offset) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const items = [
    { title: 'Review API changes', description: 'Check the new endpoints.', priority: 'high', dueDate: day(0) },
    { title: 'Pay the electricity bill', priority: 'high', dueDate: day(-2) },
    { title: 'Water the plants', priority: 'low', dueDate: day(1) },
    { title: 'Read chapter four', priority: 'medium', dueDate: null },
    { title: 'Book dentist appointment', priority: 'medium', dueDate: day(5), isCompleted: true },
  ];
  for (let n = 1; n <= 20; n += 1) items.push({ title: `Practice kanji set ${n}`, priority: 'low', dueDate: day(n + 1) });
  return items;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv[2] ?? 3100);
  const origin = process.argv[3] ?? 'http://localhost:8081';
  const { server } = createStubBff({ origin, items: sampleItems() });
  server.listen(port, () => console.log(`Stub BFF on http://localhost:${port}, allowing ${origin}`));
}
