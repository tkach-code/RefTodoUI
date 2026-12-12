import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presentNotebook } from '../../../public/src/controllers/notebookPresenter.js';
import { ApiError } from '../../../public/src/api/apiError.js';

const TODAY = '2026-12-11';

function route(overrides = {}) {
  return { name: 'notebook', view: 'all', show: 'all', page: 1, itemId: null, ...overrides };
}

function item(overrides = {}) {
  return {
    id: 'id-1', title: 'Review API changes', description: 'Check the endpoints.', priority: 'high',
    isCompleted: false, dueDate: '2026-12-11', createdAt: '', updatedAt: '', ...overrides,
  };
}

function page(items, overrides = {}) {
  return {
    items, page: 1, pageSize: 20, totalItems: items.length, totalPages: items.length ? 1 : 0,
    counts: { total: items.length, completed: items.filter((i) => i.isCompleted).length }, ...overrides,
  };
}

function present(overrides = {}) {
  return presentNotebook({
    route: route(), status: 'ready', page: page([item()]), error: null, backend: 'go', today: TODAY, locale: 'en-GB',
    ...overrides,
  });
}

test('header: month, title and count', () => {
  const model = present({ page: page([item(), item({ id: 'id-2', isCompleted: true })]) });
  assert.equal(model.list.month, 'December / 2026');
  assert.equal(model.list.title, 'My notebook');
  assert.equal(model.list.count, '1 of 2 complete');
  assert.equal(model.documentTitle, 'My notebook — todo.');
  assert.equal(present({ route: route({ view: 'upcoming' }) }).list.title, 'Upcoming');
});

test('count is hidden until a page has loaded', () => {
  assert.equal(present({ status: 'loading', page: null }).list.count, '');
});

test('navigation marks the current view and keeps the open item out of view links', () => {
  const model = present({ route: route({ view: 'today', itemId: 'id-1' }) });
  assert.deepEqual(model.nav.map((n) => [n.label, n.href, n.current]), [
    ['All', '/notebook', false],
    ['Today', '/notebook/today', true],
    ['Upcoming', '/notebook/upcoming', false],
    ['Completed', '/notebook/completed', false],
  ]);
});

test('subfilter links exist only in All and go to page 1', () => {
  const model = present({ route: route({ show: 'todo', page: 3 }) });
  assert.deepEqual(model.list.subfilter?.map((s) => [s.label, s.href, s.current]), [
    ['All', '/notebook', false],
    ['To do', '/notebook?show=todo', true],
    ['Finished', '/notebook?show=finished', false],
  ]);
  assert.equal(present({ route: route({ view: 'completed' }) }).list.subfilter, null);
});

test('new todo item links keep the list state', () => {
  const model = present({ route: route({ view: 'today', page: 2 }) });
  assert.equal(model.newHref, '/notebook/items/new?view=today&page=2');
  assert.equal(model.list.addHref, '/notebook/items/new?view=today&page=2');
});

test('rows: text, priority, due date, labels and the link to the editor', () => {
  const [row] = present({ route: route({ view: 'today' }) }).list.rows;
  assert.deepEqual(row, {
    id: 'id-1',
    title: 'Review API changes',
    description: 'Check the endpoints.',
    priority: 'high',
    priorityText: 'High',
    dueText: '11 Dec',
    dueLabel: 'today',
    dueLabelText: 'Today',
    isCompleted: false,
    pending: false,
    href: '/notebook/items/id-1?view=today',
    selected: false,
    checkLabel: 'Mark "Review API changes" as completed',
  });
});

test('rows: overdue, undated, completed and selected', () => {
  const model = present({
    route: route({ itemId: 'id-3' }),
    page: page([
      item({ id: 'id-1', dueDate: '2026-12-01' }),
      item({ id: 'id-2', dueDate: null, description: null }),
      item({ id: 'id-3', dueDate: '2026-12-01', isCompleted: true }),
    ]),
  });
  const [overdue, undated, done] = model.list.rows;
  assert.equal(overdue.dueLabel, 'overdue');
  assert.equal(overdue.dueLabelText, 'Overdue');
  assert.equal(undated.dueText, 'No date');
  assert.equal(undated.description, null);
  assert.equal(done.dueLabel, 'none', 'completed items are never overdue');
  assert.equal(done.selected, true);
  assert.equal(done.checkLabel, 'Mark "Review API changes" as not completed');
  assert.equal(overdue.selected, false);
});

test('state: loading shows placeholders until the first page of this query arrives', () => {
  assert.equal(present({ status: 'loading', page: null }).list.state, 'loading');
  assert.equal(present({ status: 'loading' }).list.state, 'items', 'a reload keeps the rows on screen');
});

test('state: a failed load shows the message, request id and Retry', () => {
  const model = present({ status: 'error', page: null, error: new ApiError({ status: 503, requestId: 'rid-9' }) });
  assert.equal(model.list.state, 'error');
  assert.equal(model.list.error?.message, "The notebook can't be reached right now. Check your connection, then try again.");
  assert.equal(model.list.error?.requestId, 'Request id: rid-9');
});

test('empty: a fresh notebook invites the first todo item', () => {
  const model = present({ page: page([]) });
  assert.equal(model.list.state, 'empty');
  assert.deepEqual(model.list.empty, {
    message: 'A fresh page.',
    actionText: 'Add your first todo item',
    actionHref: '/notebook/items/new',
  });
  assert.equal(model.list.pagination, null);
});

test('empty: everything finished in To do', () => {
  const model = present({
    route: route({ show: 'todo' }),
    page: page([], { counts: { total: 3, completed: 3 } }),
  });
  assert.deepEqual(model.list.empty, { message: 'All done. Enjoy a little quiet.', actionText: null, actionHref: null });
});

test('empty: any other empty view leads back to All', () => {
  const model = present({ route: route({ view: 'today' }), page: page([], { counts: { total: 0, completed: 0 } }) });
  assert.deepEqual(model.list.empty, { message: 'Nothing here yet.', actionText: 'Back to All', actionHref: '/notebook' });
});

test('pagination: previous and next links, disabled at the ends', () => {
  const items = [item()];
  const middle = present({ route: route({ show: 'todo', page: 2 }), page: page(items, { page: 2, totalPages: 3, totalItems: 45 }) });
  assert.deepEqual(middle.list.pagination, {
    text: 'Page 2 of 3',
    previousHref: '/notebook?show=todo',
    nextHref: '/notebook?show=todo&page=3',
  });
  const first = present({ page: page(items, { totalPages: 2, totalItems: 25 }) });
  assert.equal(first.list.pagination?.previousHref, null);
  const last = present({ route: route({ page: 2 }), page: page(items, { page: 2, totalPages: 2, totalItems: 25 }) });
  assert.equal(last.list.pagination?.nextHref, null);
});

test('pagination links keep the open todo item', () => {
  const model = present({ route: route({ itemId: 'id-1' }), page: page([item()], { totalPages: 2, totalItems: 25 }) });
  assert.equal(model.list.pagination?.nextHref, '/notebook/items/id-1?page=2');
});

test('served by appears only once a backend is known', () => {
  assert.equal(present().servedBy, 'served by: go');
  assert.equal(present({ backend: null }).servedBy, null);
});

test('rows: a pending completion shows its new value, and its checkbox is busy (F-DONE-1/2)', () => {
  const pending = new Map([['id-1', true]]);
  const [row] = present({ pending }).list.rows;
  assert.equal(row.isCompleted, true);
  assert.equal(row.pending, true);
  assert.equal(row.checkLabel, 'Mark "Review API changes" as not completed');
  assert.equal(row.dueLabelText, '', 'a completed item shows no due warning');
  const [idle] = present().list.rows;
  assert.equal(idle.pending, false);
  assert.equal(idle.isCompleted, false);
});

test('a failed completion stays on screen with its request id until dismissed (DESIGN.md §9)', () => {
  assert.equal(present().list.notice, null);
  const model = present({
    completionFailure: { title: 'Review API changes', isCompleted: true, error: new ApiError({ status: 429, requestId: 'r1', retryAfter: 5 }) },
  });
  assert.deepEqual(model.list.notice, {
    message: '"Review API changes" was not completed. Too many requests. Try again in 5 seconds.',
    requestId: 'Request id: r1',
  });
});
