import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAppConfig } from '../../public/src/appConfig.js';

test('readAppConfig: uses TODO_BFF_URL without a trailing slash', () => {
  assert.deepEqual(readAppConfig({ TODO_BFF_URL: 'http://localhost:3000/' }), {
    bffUrl: 'http://localhost:3000',
  });
});

test('readAppConfig: defaults to http://localhost:3000', () => {
  assert.deepEqual(readAppConfig(undefined), { bffUrl: 'http://localhost:3000' });
  assert.deepEqual(readAppConfig({ TODO_BFF_URL: '' }), { bffUrl: 'http://localhost:3000' });
});

test('readAppConfig: rejects a value that is not an http(s) URL', () => {
  assert.throws(() => readAppConfig({ TODO_BFF_URL: 'bff:3000' }), /TODO_BFF_URL/);
  assert.throws(() => readAppConfig({ TODO_BFF_URL: 'not a url' }), /TODO_BFF_URL/);
});
