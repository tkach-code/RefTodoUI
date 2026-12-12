import http from 'node:http';

export async function startStubGateway() {
  const stub = {
    requests: [],

    handler: (req, res) => sendJson(res, 200, {}),
  };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const recorded = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) };
      stub.requests.push(recorded);
      stub.handler(recorded, res);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  stub.url = `http://127.0.0.1:${server.address().port}`;
  stub.close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return stub;
}

export function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

export function pagedTodos(items, { backendFor = () => 'go', onPage } = {}) {
  return (req, res) => {
    const url = new URL(req.url, 'http://stub');
    if (req.method !== 'GET' || url.pathname !== '/api/v1/todos') return sendJson(res, 404, {});
    const page = Number(url.searchParams.get('page'));
    const pageSize = Number(url.searchParams.get('pageSize'));
    onPage?.(page);
    sendJson(res, 200, {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      totalItems: items.length,
      totalPages: Math.ceil(items.length / pageSize),
    }, { 'X-Backend': backendFor(page), 'X-Request-Id': req.headers['x-request-id'] });
  };
}
