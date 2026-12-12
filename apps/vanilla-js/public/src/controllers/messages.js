// @ts-check

export function errorMessage(error) {
  switch (error.kind) {
    case 'validation':
      return 'Some fields need attention.';
    case 'notFound':
      return 'This todo item no longer exists.';
    case 'rateLimited':
      return error.retryAfter === null
        ? 'Too many requests. Try again in a moment.'
        : `Too many requests. Try again in ${error.retryAfter} ${error.retryAfter === 1 ? 'second' : 'seconds'}.`;
    case 'unauthorized':
      return 'The API key is missing or invalid. Check the BFF configuration.';
    case 'unavailable':
      return "The notebook can't be reached right now. Check your connection, then try again.";
    default:
      return 'Something went wrong.';
  }
}

export const ITEM_MISSING = "This todo item doesn't exist.";

export function requestIdText(error) {
  return `Request id: ${error.requestId}`;
}
