import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../dist/', import.meta.url));
const port = Number(process.argv[2] ?? 8092);
const bffUrl = process.argv[3] ?? 'http://localhost:3100';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://app').pathname;
  if (path === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
    return res.end(`window.__CONFIG__ = ${JSON.stringify({ TODO_BFF_URL: bffUrl })};`);
  }
  const file = extname(path) ? normalize(join(root, path)) : join(root, 'index.html');
  if (!file.startsWith(normalize(root))) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, () => console.log(`dist/ on http://localhost:${port}, BFF ${bffUrl}`));
