import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { applyShow, buildViewPage, countView, filterView, parseViewQuery, slicePage, sortItems } from '../src/views.js';
import { todo } from './helpers/bff.js';

const TODAY = '2026-12-11';
const ids = (items) => items.map((i) => i.id);

const overdue = todo({ id: 'a1', dueDate: '2026-12-10' });
const dueToday = todo({ id: 'a2', dueDate: TODAY });
const upcoming = todo({ id: 'a3', dueDate: '2026-12-20' });
const undated = todo({ id: 'a4' });
const doneOverdue = todo({ id: 'a5', dueDate: '2026-12-01', isCompleted: true });
const doneUndated = todo({ id: 'a6', isCompleted: true });
const all = [overdue, dueToday, upcoming, undated, doneOverdue, doneUndated];

describe('filterView', () => {
  test('all keeps every item', () => assert.deepEqual(ids(filterView(all, 'all', TODAY)), ids(all)));
  test('today keeps incomplete items due today only', () => assert.deepEqual(ids(filterView(all, 'today', TODAY)), ['a2']));
  test('upcoming keeps incomplete items due after today only', () => assert.deepEqual(ids(filterView(all, 'upcoming', TODAY)), ['a3']));
  test('completed keeps completed items whatever their date', () => assert.deepEqual(ids(filterView(all, 'completed', TODAY)), ['a5', 'a6']));
  test('overdue and undated incomplete items appear only in all', () => {
    for (const view of ['today', 'upcoming', 'completed']) {
      const found = ids(filterView(all, view, TODAY));
      assert.ok(!found.includes('a1') && !found.includes('a4'), view);
    }
  });
});

describe('applyShow and countView', () => {
  test('todo and finished split by completion', () => {
    assert.deepEqual(ids(applyShow(all, 'todo')), ['a1', 'a2', 'a3', 'a4']);
    assert.deepEqual(ids(applyShow(all, 'finished')), ['a5', 'a6']);
  });
  test('show changes items but not counts', () => {
    const page = buildViewPage(all, { view: 'all', show: 'finished', today: TODAY, page: 1, pageSize: 20 });
    assert.deepEqual(page.counts, { total: 6, completed: 2 });
    assert.equal(page.totalItems, 2);
  });
  test('counts describe the view', () => assert.deepEqual(countView(filterView(all, 'completed', TODAY)), { total: 2, completed: 2 }));
});

describe('sortItems', () => {
  test('incomplete first, by due date with undated last, then priority, then id', () => {
    const items = [
      todo({ id: 'b9', isCompleted: true, dueDate: '2026-01-01' }),
      todo({ id: 'b1' }),
      todo({ id: 'b2', dueDate: '2026-12-12', priority: 'low' }),
      todo({ id: 'b3', dueDate: '2026-12-12', priority: 'high' }),
      todo({ id: 'b4', dueDate: '2026-12-11' }),
      todo({ id: 'b0', dueDate: '2026-12-12', priority: 'high' }),
    ];
    assert.deepEqual(ids(sortItems(items)), ['b4', 'b0', 'b3', 'b2', 'b1', 'b9']);
  });
  test('completed items ignore priority: due date with undated last, then id', () => {
    const items = [
      todo({ id: 'c3', isCompleted: true, priority: 'high' }),
      todo({ id: 'c2', isCompleted: true, dueDate: '2026-12-05', priority: 'low' }),
      todo({ id: 'c1', isCompleted: true, dueDate: '2026-12-05', priority: 'high' }),
      todo({ id: 'c0', isCompleted: true, priority: 'low' }),
    ];
    assert.deepEqual(ids(sortItems(items)), ['c1', 'c2', 'c0', 'c3']);
  });
  test('does not change its input', () => {
    const items = [todo({ id: 'z' }), todo({ id: 'a' })];
    sortItems(items);
    assert.deepEqual(ids(items), ['z', 'a']);
  });
});

describe('slicePage', () => {
  const nine = Array.from({ length: 9 }, (_, i) => todo({ id: `p${i}` }));
  test('last page can be partial', () => {
    assert.deepEqual(slicePage(nine, 3, 4), { items: [nine[8]], page: 3, pageSize: 4, totalItems: 9, totalPages: 3 });
  });
  test('a page past the end is empty', () => assert.deepEqual(slicePage(nine, 4, 4).items, []));
  test('no items means zero pages', () => assert.equal(slicePage([], 1, 20).totalPages, 0));
});

describe('parseViewQuery', () => {
  test('defaults everything but today', () => {
    assert.deepEqual(parseViewQuery({ today: TODAY }), {
      ok: true, value: { view: 'all', show: 'all', today: TODAY, page: 1, pageSize: 20 },
    });
  });
  test('accepts every valid value', () => {
    const r = parseViewQuery({ view: 'upcoming', show: 'todo', today: TODAY, page: '3', pageSize: '100' });
    assert.deepEqual(r.value, { view: 'upcoming', show: 'todo', today: TODAY, page: 3, pageSize: 100 });
  });
  test('missing today is required', () => {
    assert.deepEqual(parseViewQuery({}).errors, { today: ['is required'] });
  });
  for (const bad of ['', '2026-2-1', '2026-02-30', '2026-13-01', '11.12.2026', '2026-12-11T00:00']) {
    test(`today "${bad}" is not a valid date`, () => {
      assert.deepEqual(parseViewQuery({ today: bad }).errors, { today: ['must be a valid date in YYYY-MM-DD format'] });
    });
  }
  test('reports every invalid parameter together, keys sorted', () => {
    const r = parseViewQuery({ view: 'week', show: 'done', today: 'x', page: '0', pageSize: '101' });
    assert.equal(r.ok, false);
    assert.deepEqual(Object.keys(r.errors), ['page', 'pageSize', 'show', 'today', 'view']);
    assert.deepEqual(r.errors, {
      page: ['must be an integer greater than or equal to 1'],
      pageSize: ['must be an integer between 1 and 100'],
      show: ['must be one of: all, todo, finished'],
      today: ['must be a valid date in YYYY-MM-DD format'],
      view: ['must be one of: all, today, upcoming, completed'],
    });
  });
  for (const bad of ['-1', '1.5', 'abc', '', '99999999999999999999']) {
    test(`page "${bad}" is invalid`, () => assert.ok('page' in parseViewQuery({ today: TODAY, page: bad }).errors));
  }
  test('a repeated parameter is invalid', () => {
    assert.ok('view' in parseViewQuery({ today: TODAY, view: ['all', 'today'] }).errors);
  });
});
