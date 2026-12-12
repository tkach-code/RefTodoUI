// @ts-check

import { ApiError, parseRetryAfter } from './apiError.js';

export class BffClient extends EventTarget {

  #baseUrl;

  #fetch;

  #newRequestId;

  #now;

  constructor({ baseUrl, fetch = globalThis.fetch.bind(globalThis), newRequestId = randomId, now = Date.now }) {
    super();
    this.#baseUrl = baseUrl.replace(/\/+$/, '');
    this.#fetch = fetch;
    this.#newRequestId = newRequestId;
    this.#now = now;
  }

  getView({ view, show, page, pageSize, today }, options) {
    const search = new URLSearchParams({ view, show, page: String(page), pageSize: String(pageSize), today });
    return this.#send('GET', `/bff/todos?${search}`, undefined, options);
  }

  getItem(id, options) {
    return this.#send('GET', itemPath(id), undefined, options);
  }

  createItem(body) {
    return this.#send('POST', '/api/v1/todos', { type: 'application/json', body });
  }

  patchItem(id, patch) {
    return this.#send('PATCH', itemPath(id), { type: 'application/merge-patch+json', body: patch });
  }

  deleteItem(id) {
    return this.#send('DELETE', itemPath(id));
  }

  async #send(method, path, content, options = {}) {
    const sentId = this.#newRequestId();

    const headers = { 'X-Request-Id': sentId, Accept: 'application/json' };
    if (content) headers['Content-Type'] = content.type;

    let response;
    try {
      response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        body: content ? JSON.stringify(content.body) : undefined,
        signal: options.signal,
      });
    } catch (error) {
      if (isAbort(error)) throw error;
      throw new ApiError({ status: 0, requestId: sentId });
    }

    const requestId = response.headers.get('X-Request-Id') ?? sentId;
    const backend = response.headers.get('X-Backend');

    const info = { backend, requestId };
    this.dispatchEvent(new CustomEvent('response', { detail: info }));

    const text = await readText(response);
    if (!response.ok) throw this.#toError(response, text, requestId);
    if (response.status === 204 || text === '') return { data: null, backend, requestId };
    try {
      return { data: JSON.parse(text), backend, requestId };
    } catch {
      throw new ApiError({ status: response.status, detail: 'The response was not valid JSON.', requestId });
    }
  }

  #toError(response, text, requestId) {
    let problem = null;
    try {
      problem = JSON.parse(text);
    } catch {

    }
    const isObject = problem !== null && typeof problem === 'object';
    return new ApiError({
      status: response.status,
      detail: isObject && typeof problem.detail === 'string' ? problem.detail : null,
      fieldErrors: isObject && problem.errors && typeof problem.errors === 'object' ? problem.errors : {},
      retryAfter: parseRetryAfter(response.headers.get('Retry-After'), this.#now()),
      requestId,
    });
  }
}

function itemPath(id) {
  return `/api/v1/todos/${encodeURIComponent(id)}`;
}

async function readText(response) {
  try {
    return await response.text();
  } catch (error) {
    if (isAbort(error)) throw error;
    return '';
  }
}

function isAbort(error) {
  return error instanceof Error && error.name === 'AbortError';
}

function randomId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
