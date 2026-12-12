import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchRoute, notebookHref } from '../../../public/src/controllers/routes.js';

function notebook(overrides = {}) {
  return { name: 'notebook', view: 'all', show: 'all', page: 1, itemId: null, ...overrides };
}

test('matchRoute: / is the Welcome Page', () => {
  assert.deepEqual(matchRoute('/'), { name: 'welcome' });
});

test('matchRoute: /notebook is the All view, page 1', () => {
  assert.deepEqual(matchRoute('/notebook'), notebook());
});

test('matchRoute: each other view has its own path', () => {
  for (const view of ['today', 'upcoming', 'completed']) {
    assert.deepEqual(matchRoute(`/notebook/${view}`), notebook({ view }));
  }
});

test('matchRoute: /notebook/all is not a route (All lives at /notebook)', () => {
  assert.deepEqual(matchRoute('/notebook/all'), { name: 'notFound' });
});

test('matchRoute: show and page come from the query', () => {
  assert.deepEqual(matchRoute('/notebook', '?show=todo&page=3'), notebook({ show: 'todo', page: 3 }));
  assert.deepEqual(matchRoute('/notebook/today', '?page=2'), notebook({ view: 'today', page: 2 }));
});

test('matchRoute: the subfilter applies to the All view only', () => {
  assert.deepEqual(matchRoute('/notebook/today', '?show=finished'), notebook({ view: 'today' }));
});

test('matchRoute: invalid show or page fall back to the defaults', () => {
  assert.deepEqual(matchRoute('/notebook', '?show=nope&page=0'), notebook());
  assert.deepEqual(matchRoute('/notebook', '?page=2.5'), notebook());
  assert.deepEqual(matchRoute('/notebook', '?page=abc'), notebook());
});

test('matchRoute: editor routes carry the item id or "new", and the list state in the query', () => {
  assert.deepEqual(matchRoute('/notebook/items/new'), notebook({ itemId: 'new' }));
  assert.deepEqual(
    matchRoute('/notebook/items/01a0f67a-3800-7287-b4be-8dc448864fa5', '?view=today&page=2'),
    notebook({ view: 'today', page: 2, itemId: '01a0f67a-3800-7287-b4be-8dc448864fa5' }),
  );
  assert.deepEqual(matchRoute('/notebook/items/x', '?view=bogus&show=todo'), notebook({ show: 'todo', itemId: 'x' }));
});

test('matchRoute: ids are opaque and decoded', () => {
  assert.equal(matchRoute('/notebook/items/not%20a%20uuid').itemId, 'not a uuid');
});

test('matchRoute: a trailing slash is ignored', () => {
  assert.deepEqual(matchRoute('/notebook/'), notebook());
});

test('matchRoute: anything else is not found', () => {
  for (const path of ['/nope', '/notebook/items', '/notebook/items/a/b', '/notebook/today/x', '/notebook/items/%E0%A4%A']) {
    assert.deepEqual(matchRoute(path), { name: 'notFound' }, path);
  }
});

test('notebookHref: defaults are left out', () => {
  assert.equal(notebookHref(notebook()), '/notebook');
  assert.equal(notebookHref(notebook({ view: 'upcoming' })), '/notebook/upcoming');
});

test('notebookHref: show only in All, page only after 1', () => {
  assert.equal(notebookHref(notebook({ show: 'todo', page: 2 })), '/notebook?show=todo&page=2');
  assert.equal(notebookHref(notebook({ view: 'today', show: 'todo', page: 3 })), '/notebook/today?page=3');
});

test('notebookHref: editor routes keep the list state in the query', () => {
  assert.equal(notebookHref(notebook({ itemId: 'new' })), '/notebook/items/new');
  assert.equal(
    notebookHref(notebook({ view: 'completed', page: 2, itemId: 'a b' })),
    '/notebook/items/a%20b?view=completed&page=2',
  );
});

test('notebookHref and matchRoute round-trip', () => {
  const states = [
    notebook(),
    notebook({ view: 'today', page: 4 }),
    notebook({ show: 'finished', page: 2, itemId: '01a0f67a-3800-7287-b4be-8dc448864fa5' }),
    notebook({ view: 'upcoming', itemId: 'new' }),
  ];
  for (const state of states) {
    const url = new URL(notebookHref(state), 'http://localhost');
    assert.deepEqual(matchRoute(url.pathname, url.search), state);
  }
});
