import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';

export const APP_ORIGIN = 'http://localhost:5173';

export async function startBff(gatewayUrl, env = {}) {
  const config = loadConfig({
    PORT: '0',
    TODO_GATEWAY_URL: gatewayUrl,
    TODO_API_KEY: 'test-key',
    CORS_ALLOWED_ORIGINS: APP_ORIGIN,
    ...env,
  });
  const logs = [];
  const logger = { log: (line) => logs.push(line), error: (...args) => logs.push(args.join(' ')) };
  const server = createApp(config, { logger }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    logs,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}

export function todo(overrides) {
  return {
    title: 'A todo item',
    description: null,
    priority: 'medium',
    isCompleted: false,
    dueDate: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}
