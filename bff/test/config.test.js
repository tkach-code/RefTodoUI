import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig } from '../src/config.js';

test('defaults', () => {
  assert.deepEqual(loadConfig({}), {
    port: 3000,
    gatewayUrl: 'http://localhost:8000',
    apiKey: 'demo-api-key',
    corsAllowedOrigins: [],
    gatewayTimeoutMs: 10000,
  });
});

test('reads every variable and trims list entries and the trailing slash', () => {
  const config = loadConfig({
    PORT: '4000',
    TODO_GATEWAY_URL: 'https://gw.example/',
    TODO_API_KEY: 'k',
    CORS_ALLOWED_ORIGINS: ' http://localhost:5173 , http://localhost:4200,',
    GATEWAY_TIMEOUT_MS: '2500',
  });
  assert.deepEqual(config, {
    port: 4000,
    gatewayUrl: 'https://gw.example',
    apiKey: 'k',
    corsAllowedOrigins: ['http://localhost:5173', 'http://localhost:4200'],
    gatewayTimeoutMs: 2500,
  });
});

test('reports every problem at once', () => {
  assert.throws(
    () => loadConfig({ PORT: 'x', TODO_GATEWAY_URL: 'ftp://gw', TODO_API_KEY: ' ', CORS_ALLOWED_ORIGINS: 'http://a.test/path', GATEWAY_TIMEOUT_MS: '0' }),
    (error) => error instanceof ConfigError
      && ['PORT', 'TODO_GATEWAY_URL', 'TODO_API_KEY', 'CORS_ALLOWED_ORIGINS', 'GATEWAY_TIMEOUT_MS'].every((name) => error.message.includes(name)),
  );
});
