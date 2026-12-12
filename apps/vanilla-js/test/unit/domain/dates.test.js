process.env.TZ = 'America/New_York';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localToday, formatDueDate, isValidDate } from '../../../public/src/domain/dates.js';
import { dueLabel } from '../../../public/src/domain/todoItem.js';

const TODAY = '2026-12-11';

function item(dueDate, isCompleted = false) {
  return {
    id: '01a0f67a-3800-7287-b4be-8dc448864fa5',
    title: 'x',
    description: null,
    priority: 'medium',
    isCompleted,
    dueDate,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  };
}

test('dueLabel: incomplete items are overdue, today or none', () => {
  assert.equal(dueLabel(item('2026-12-10'), TODAY), 'overdue');
  assert.equal(dueLabel(item('2026-12-11'), TODAY), 'today');
  assert.equal(dueLabel(item('2026-12-12'), TODAY), 'none');
  assert.equal(dueLabel(item(null), TODAY), 'none');
});

test('dueLabel: completed items are never overdue', () => {
  assert.equal(dueLabel(item('2026-12-10', true), TODAY), 'none');
  assert.equal(dueLabel(item('2026-12-11', true), TODAY), 'none');
});

test('localToday: uses the local calendar date, not the UTC one', () => {

  const lateEvening = new Date('2026-12-12T04:30:00Z');
  assert.equal(lateEvening.getTimezoneOffset(), 300, 'test must run in UTC−5');
  assert.equal(localToday(lateEvening), '2026-12-11');
});

test('localToday: pads month and day', () => {
  assert.equal(localToday(new Date(2027, 0, 5, 12)), '2027-01-05');
});

test('isValidDate: accepts real calendar dates in YYYY-MM-DD only', () => {
  assert.equal(isValidDate('2026-12-11'), true);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2026-02-29'), false);
  assert.equal(isValidDate('2026-13-01'), false);
  assert.equal(isValidDate('2026-1-5'), false);
  assert.equal(isValidDate('11/12/2026'), false);
  assert.equal(isValidDate(''), false);
});

test('formatDueDate: omits the year inside the current year', () => {
  assert.equal(formatDueDate('2026-12-11', TODAY, 'en-GB'), '11 Dec');
});

test('formatDueDate: includes the year outside the current year', () => {
  assert.equal(formatDueDate('2027-01-03', TODAY, 'en-GB'), '3 Jan 2027');
  assert.equal(formatDueDate('2025-12-31', TODAY, 'en-GB'), '31 Dec 2025');
});

test('formatDueDate: never shifts the day through UTC', () => {

  assert.equal(formatDueDate('2026-12-11', TODAY, 'en-US'), 'Dec 11');
});
