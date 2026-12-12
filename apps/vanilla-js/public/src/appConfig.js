// @ts-check

const DEFAULT_BFF_URL = 'http://localhost:3000';

export function readAppConfig(raw) {
  const value = raw?.TODO_BFF_URL || DEFAULT_BFF_URL;
  let url;
  try {
    url = new URL(value);
  } catch {
    url = null;
  }
  if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    throw new Error(`TODO_BFF_URL must be an http(s) URL, got "${value}"`);
  }
  return { bffUrl: value.replace(/\/+$/, '') };
}
