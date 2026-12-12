import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../../../public/src/controllers/router.js';

function fakeWindow(start = 'http://app.test/notebook') {
  const listeners = new EventTarget();
  const entries = [start];
  let index = 0;
  const win = {
    location: { get href() { return entries[index]; }, get origin() { return 'http://app.test'; } },
    history: {
      pushState(_s, _t, url) { entries.splice(index + 1, Infinity, String(new URL(url, entries[index]))); index += 1; },
      replaceState(_s, _t, url) { entries[index] = String(new URL(url, entries[index])); },
    },
    addEventListener: (type, fn) => listeners.addEventListener(type, fn),
    document: { addEventListener() {} },

    back() { index -= 1; listeners.dispatchEvent(new Event('popstate')); },
    entries,
  };
  return win;
}

function startedRouter(win) {
  const router = new Router((win));
  const seen = [];
  router.addEventListener('route-change', (event) => seen.push(event.detail.url.pathname + event.detail.url.search));
  router.start();
  return { router, seen };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('navigate pushes and reports the route', async () => {
  const win = fakeWindow();
  const { router, seen } = startedRouter(win);
  assert.equal(await router.navigate('/notebook/today'), true);
  assert.deepEqual(seen, ['/notebook', '/notebook/today']);
});

test('a guard that says no keeps the current URL', async () => {
  const win = fakeWindow();
  const { router, seen } = startedRouter(win);
  const asked = [];
  router.setGuard((url) => { asked.push(url.pathname); return false; });
  assert.equal(await router.navigate('/notebook/today'), false);
  assert.deepEqual(asked, ['/notebook/today']);
  assert.equal(win.location.href, 'http://app.test/notebook');
  assert.deepEqual(seen, ['/notebook']);
});

test('force skips the guard; an async guard that says yes lets it through', async () => {
  const win = fakeWindow();
  const { router, seen } = startedRouter(win);
  router.setGuard(() => false);
  assert.equal(await router.navigate('/notebook/today', { force: true }), true);
  router.setGuard(async () => true);
  assert.equal(await router.navigate('/notebook/upcoming'), true);
  router.setGuard(null);
  assert.deepEqual(seen, ['/notebook', '/notebook/today', '/notebook/upcoming']);
});

test('Back past a guard that says no puts the URL back', async () => {
  const win = fakeWindow();
  const { router, seen } = startedRouter(win);
  await router.navigate('/notebook/items/a');
  router.setGuard(() => false);
  win.back();
  await settle();
  assert.equal(win.location.href, 'http://app.test/notebook/items/a');
  assert.deepEqual(seen, ['/notebook', '/notebook/items/a']);
});

test('Back with a guard that says yes reports the new route', async () => {
  const win = fakeWindow();
  const { router, seen } = startedRouter(win);
  await router.navigate('/notebook/items/a');
  router.setGuard(() => true);
  win.back();
  await settle();
  assert.deepEqual(seen, ['/notebook', '/notebook/items/a', '/notebook']);
});
