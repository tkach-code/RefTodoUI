// @ts-check

export class ApiError extends Error {

  constructor({ status, detail = null, fieldErrors = {}, retryAfter = null, requestId }) {
    super(detail ?? (status === 0 ? 'The BFF could not be reached.' : `The BFF answered ${status}.`));
    this.name = 'ApiError';
    this.status = status;

    this.kind = kindForStatus(status);
    this.detail = detail;
    this.fieldErrors = fieldErrors;
    this.retryAfter = retryAfter;
    this.requestId = requestId;
  }
}

export function kindForStatus(status) {
  switch (status) {
    case 422: return 'validation';
    case 404: return 'notFound';
    case 429: return 'rateLimited';
    case 401: return 'unauthorized';
    case 0:
    case 502:
    case 503:
    case 504: return 'unavailable';
    default: return 'bug';
  }
}

export function parseRetryAfter(value, now) {
  if (value === null) return null;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Number(text);
  const date = Date.parse(text);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - now) / 1000));
}
