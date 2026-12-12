const PAGE_SIZE = 100;
const PAGE_CONCURRENCY = 4;

export class GatewayUnavailableError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'GatewayUnavailableError';
  }
}

export function createGatewayClient({ gatewayUrl, apiKey, gatewayTimeoutMs, fetch: fetchFn = fetch }) {

  async function send({ method, pathAndQuery, body, context }) {
    const headers = { 'X-API-Key': apiKey, 'X-Request-Id': context.requestId };
    if (context.contentType !== undefined) headers['Content-Type'] = context.contentType;
    if (context.forwardedFor !== undefined) headers['X-Forwarded-For'] = context.forwardedFor;

    const canHaveBody = method !== 'GET' && method !== 'HEAD';
    try {
      const response = await fetchFn(gatewayUrl + pathAndQuery, {
        method,
        headers,
        body: canHaveBody ? body : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(gatewayTimeoutMs),
      });
      const responseBody = Buffer.from(await response.arrayBuffer());
      return { status: response.status, headers: response.headers, body: responseBody };
    } catch (error) {
      const reason = error?.name === 'TimeoutError' ? `timed out after ${gatewayTimeoutMs} ms` : 'could not be reached';
      throw new GatewayUnavailableError(`Gateway ${reason}: ${method} ${pathAndQuery}`, { cause: error });
    }
  }

  async function readAllItems(context) {
    const backends = [];
    const readPage = async (page) => {
      const response = await send({ method: 'GET', pathAndQuery: `/api/v1/todos?page=${page}&pageSize=${PAGE_SIZE}`, context });
      const backend = response.headers.get('x-backend');
      if (backend && !backends.includes(backend)) backends.push(backend);
      return response;
    };

    const first = await readPage(1);
    if (first.status !== 200) return { ok: false, response: first };
    const firstPage = parsePage(first);

    const pages = [firstPage];
    const remaining = Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, i) => i + 2);
    const failure = await runPool(remaining, PAGE_CONCURRENCY, async (page) => {
      const response = await readPage(page);
      if (response.status !== 200) return response;
      pages.push(parsePage(response));
      return undefined;
    });
    if (failure) return { ok: false, response: failure };

    pages.sort((a, b) => a.page - b.page);
    const seen = new Set();
    const items = [];
    for (const page of pages) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
    }
    return { ok: true, items, backends };
  }

  return { send, readAllItems };
}

function parsePage(response) {
  let page;
  try {
    page = JSON.parse(response.body.toString('utf8'));
  } catch (error) {
    throw new GatewayUnavailableError('Gateway returned a todo item page that is not JSON', { cause: error });
  }
  if (!Array.isArray(page?.items) || !Number.isInteger(page?.totalPages) || !Number.isInteger(page?.page)) {
    throw new GatewayUnavailableError('Gateway returned a todo item page in an unexpected shape');
  }
  return page;
}

async function runPool(inputs, limit, worker) {
  let next = 0;
  let failure;
  const lane = async () => {
    while (failure === undefined && next < inputs.length) {
      const result = await worker(inputs[next++]);
      if (result !== undefined && failure === undefined) failure = result;
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, inputs.length) }, lane));
  return failure;
}
