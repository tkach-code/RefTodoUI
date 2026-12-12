const RELAYED_HEADERS = ['content-type', 'x-backend', 'x-request-id', 'location', 'retry-after', 'allow'];

export function relayResponse(res, { status, headers, body }) {
  res.status(status);
  for (const [name, value] of headers) {
    if (RELAYED_HEADERS.includes(name) || name.startsWith('ratelimit-')) res.setHeader(name, value);
  }
  if (status === 204 || status === 304 || body.length === 0) res.end();
  else res.end(body);
}
