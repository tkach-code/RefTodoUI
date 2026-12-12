import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const PROBLEM = 'https://todo.example/problems/';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const RANK = { high: 0, medium: 1, low: 2 };
const FIELDS = ['title', 'description', 'priority', 'isCompleted', 'dueDate'];

export function createStubBff({ origin = 'http://localhost:8082', items = [] } = {}) {
  let counter = 0;
  let store = new Map();
  let failures = [];

  const add = (fields) => {
    counter += 1;
    const now = new Date().toISOString().replace(/(\.\d{3})\d*Z$/, '$1Z');
    const id = `01900000-0000-7000-8000-${String(counter).padStart(12, '0')}`;
    const item = { id, title: '', description: null, priority: 'medium', isCompleted: false, dueDate: null, createdAt: now, updatedAt: now, ...fields };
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
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Expose-Headers': 'X-Backend, X-Request-Id, Location, Retry-After',
      'X-Request-Id': requestId,
      Vary: 'Origin',
    };
    const send = (status, body, extra = {}) => {
      const type = status >= 400 ? 'application/problem+json' : 'application/json';
      res.writeHead(status, { ...headers, ...(body === undefined ? {} : { 'Content-Type': type }), ...extra });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const problem = (status, title, detail, errors) => send(status, {
      type: PROBLEM + title.toLowerCase().replace(/ /g, '-'), title, status, detail, instance: url.pathname, ...(errors ? { errors } : {}),
    });

    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...headers, 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE', 'Access-Control-Allow-Headers': 'Content-Type, X-Request-Id' });
      return res.end();
    }

    let text = '';
    for await (const chunk of req) text += chunk;
    const body = () => { try { return JSON.parse(text || 'null'); } catch { return undefined; } };

    if (url.pathname === '/__stub/reset') { reset(body()?.items ?? []); return send(204); }
    if (url.pathname === '/__stub/fail') { failures.push(body()); return send(204); }
    if (url.pathname === '/bff/health') return send(200, { status: 'ok' });

    const failure = failures.findIndex((f) => f.method === req.method && (!f.path || url.pathname.startsWith(f.path)));
    if (failure >= 0) {
      const [f] = failures.splice(failure, 1);

      if (f.status === 0) { res.writeHead(502); return res.end(); }
      if (f.status === 429) {
        res.writeHead(429, { ...headers, 'Content-Type': 'application/problem+json', ...(f.retryAfter ? { 'Retry-After': String(f.retryAfter) } : {}) });
        return res.end(JSON.stringify({ type: PROBLEM + 'too-many-requests', title: 'Too Many Requests', status: 429, detail: 'Slow down.', instance: url.pathname }));
      }
      return problem(f.status, f.status === 422 ? 'Validation Failed' : 'Stub Failure', 'Failure requested by the test.', f.errors);
    }

    headers['X-Backend'] = 'stub';

    if (url.pathname === '/bff/todos' && req.method === 'GET') {
      const q = url.searchParams;
      const view = q.get('view') ?? 'all';
      const show = q.get('show') ?? 'all';
      const today = q.get('today') ?? '';
      const page = Number(q.get('page') ?? 1);
      const pageSize = Number(q.get('pageSize') ?? 20);
      if (!DATE.test(today)) return problem(400, 'Bad Request', 'The request is malformed.', { today: ['is required'] });
      let list = [...store.values()].filter((i) => view === 'all'
        || (view === 'today' && !i.isCompleted && i.dueDate === today)
        || (view === 'upcoming' && !i.isCompleted && i.dueDate !== null && i.dueDate > today)
        || (view === 'completed' && i.isCompleted));
      const counts = { total: list.length, completed: list.filter((i) => i.isCompleted).length };
      if (show === 'todo') list = list.filter((i) => !i.isCompleted);
      if (show === 'finished') list = list.filter((i) => i.isCompleted);
      const due = (a, b) => (a.dueDate ?? '9999') < (b.dueDate ?? '9999') ? -1 : (a.dueDate ?? '9999') > (b.dueDate ?? '9999') ? 1 : 0;
      list.sort((a, b) => (a.isCompleted - b.isCompleted) || due(a, b)
        || (a.isCompleted ? 0 : RANK[a.priority] - RANK[b.priority]) || (a.id < b.id ? -1 : 1));
      const totalPages = Math.ceil(list.length / pageSize);
      return send(200, { items: list.slice((page - 1) * pageSize, page * pageSize), page, pageSize, totalItems: list.length, totalPages, counts });
    }

    const match = /^\/api\/v1\/todos(?:\/([^/]+))?$/.exec(url.pathname);
    if (!match) return problem(404, 'Not Found', 'No such route.');
    const id = match[1] && decodeURIComponent(match[1]);

    if (!id && req.method === 'POST') {
      const input = body();
      const errors = validate(input, true);
      if (errors) return problem(422, 'Validation Failed', 'The request body has invalid fields.', errors);
      const item = add({ ...input, title: input.title.trim() });
      return send(201, item, { Location: `/api/v1/todos/${item.id}` });
    }
    if (!id) return problem(405, 'Method Not Allowed', 'Not here.');
    const item = store.get(id);
    if (!item) return problem(404, 'Not Found', `Todo item '${id}' was not found.`);
    if (req.method === 'GET') return send(200, item);
    if (req.method === 'DELETE') { store.delete(id); return send(204); }
    if (req.method === 'PATCH') {
      if (req.headers['content-type'] !== 'application/merge-patch+json') return problem(415, 'Unsupported Media Type', 'Use merge patch.');
      const patch = body();
      const errors = validate(patch, false);
      if (errors) return problem(422, 'Validation Failed', 'The request body has invalid fields.', errors);
      const updated = { ...item, ...patch, ...(patch.title === undefined ? {} : { title: patch.title.trim() }), updatedAt: new Date(Date.now() + 1).toISOString() };
      store.set(id, updated);
      return send(200, updated);
    }
    return problem(405, 'Method Not Allowed', 'Not here.');
  });

  return { server, reset };
}

function validate(input, creating) {
  if (input === null || typeof input !== 'object') return { body: ['must be an object'] };
  const errors = {};
  for (const key of Object.keys(input)) if (!FIELDS.includes(key)) errors[key] = ['is not a known field'];
  if (creating || input.title !== undefined) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title) errors.title = ['must not be empty'];
    else if ([...title].length > 200) errors.title = ['must be at most 200 characters'];
  }
  if (input.dueDate != null && !DATE.test(input.dueDate)) errors.dueDate = ['must be a valid date'];
  if (input.priority !== undefined && !(input.priority in RANK)) errors.priority = ['must be one of: low, medium, high'];
  return Object.keys(errors).length ? Object.fromEntries(Object.entries(errors).sort()) : null;
}

export function sampleItems(count) {
  const day = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const priorities = ['high', 'medium', 'low'];
  return Array.from({ length: count }, (_, i) => ({
    title: `Sample todo item ${i + 1}`,
    description: i % 3 === 0 ? `A longer note for item ${i + 1}.\nIt has a second line.` : null,
    priority: priorities[i % 3],
    isCompleted: i % 5 === 4,
    dueDate: i % 4 === 3 ? null : day((i % 9) - 3),
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv[2] ?? 3100);
  const origin = process.argv[3] ?? 'http://localhost:8082';
  const count = Number(process.argv[4] ?? 25);
  const { server } = createStubBff({ origin, items: sampleItems(count) });
  server.listen(port, () => console.log(`Stub BFF on http://localhost:${port}, allowing ${origin}`));
}
