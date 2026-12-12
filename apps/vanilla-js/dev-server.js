import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const PORT = Number(process.env.PORT || 8081);
const BFF_URL = process.env.TODO_BFF_URL || 'http://localhost:3000';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

const HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': [
    "default-src 'self'",
    `connect-src ${BFF_URL}`,
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const CONFIG_JS = `window.__CONFIG__ = ${JSON.stringify({ TODO_BFF_URL: BFF_URL })};\n`;

const server = createServer(async (request, response) => {
  const started = Date.now();
  const { status, type, body } = await handle(request);
  response.writeHead(status, { ...HEADERS, 'Content-Type': type });
  response.end(request.method === 'HEAD' ? undefined : body);
  console.log(`${request.method} ${request.url} ${status} ${Date.now() - started}ms`);
});

async function handle(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return text(405, 'Method not allowed');
  }
  const pathname = decodePath(new URL(request.url ?? '/', 'http://localhost').pathname);
  if (pathname === null) return text(400, 'Bad request');
  if (pathname === '/config.js') return { status: 200, type: CONTENT_TYPES['.js'], body: CONFIG_JS };

  const file = await readPublicFile(pathname);
  if (file !== null) return file;

  if (extname(pathname) === '') return (await readPublicFile('/index.html')) ?? text(500, 'index.html missing');
  return text(404, 'Not found');
}

async function readPublicFile(pathname) {
  const path = resolve(join(PUBLIC_DIR, pathname));
  if (path !== PUBLIC_DIR && !path.startsWith(PUBLIC_DIR + sep)) return null;
  try {
    if (!(await stat(path)).isFile()) return null;
    const type = CONTENT_TYPES[extname(path)] ?? 'application/octet-stream';
    return { status: 200, type, body: await readFile(path) };
  } catch {
    return null;
  }
}

function decodePath(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

function text(status, message) {
  return { status, type: CONTENT_TYPES['.txt'], body: `${message}\n` };
}

server.listen(PORT, () => {
  console.log(`todo. (plain JavaScript) on http://localhost:${PORT}  →  BFF ${BFF_URL}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
