import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankDraft,
  draftFromItem,
  validateDraft,
  draftToCreate,
  draftToPatch,
  isDirty,
} from '../../../public/src/domain/draft.js';

function savedItem(overrides = {}) {
  return {
    id: '01a0f67a-3800-7287-b4be-8dc448864fa5',
    title: 'Review API changes',
    description: 'Check the new endpoints.',
    priority: 'medium',
    isCompleted: false,
    dueDate: '2026-12-11',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

function draftWith(overrides = {}) {
  return { ...blankDraft(), ...overrides };
}

test('validateDraft: blank title is rejected after trimming', () => {
  assert.deepEqual(validateDraft(draftWith({ title: '   ' })), { title: ['must not be empty'] });
});

test('validateDraft: title of 200 code points passes, 201 fails', () => {
  assert.deepEqual(validateDraft(draftWith({ title: 'a'.repeat(200) })), {});
  assert.deepEqual(validateDraft(draftWith({ title: 'a'.repeat(201) })), {
    title: ['must be at most 200 characters'],
  });
});

test('validateDraft: a title of 200 emoji passes (code points, not UTF-16 units)', () => {
  assert.deepEqual(validateDraft(draftWith({ title: '😀'.repeat(200) })), {});
  assert.deepEqual(validateDraft(draftWith({ title: '😀'.repeat(201) })), {
    title: ['must be at most 200 characters'],
  });
});

test('validateDraft: length is checked on the trimmed title', () => {
  assert.deepEqual(validateDraft(draftWith({ title: `  ${'a'.repeat(200)}  ` })), {});
});

test('validateDraft: description of 2000 code points passes, 2001 fails', () => {
  assert.deepEqual(validateDraft(draftWith({ title: 'x', description: 'd'.repeat(2000) })), {});
  assert.deepEqual(validateDraft(draftWith({ title: 'x', description: 'd'.repeat(2001) })), {
    description: ['must be at most 2000 characters'],
  });
});

test('validateDraft: an invalid due date is rejected', () => {
  assert.deepEqual(validateDraft(draftWith({ title: 'x', dueDate: '2026-02-30' })), {
    dueDate: ['must be a valid date in YYYY-MM-DD format'],
  });
  assert.deepEqual(validateDraft(draftWith({ title: 'x', dueDate: '2026-02-28' })), {});
});

test('validateDraft: several invalid fields are reported together', () => {
  assert.deepEqual(validateDraft(draftWith({ title: '', description: 'd'.repeat(2001) })), {
    title: ['must not be empty'],
    description: ['must be at most 2000 characters'],
  });
});

test('draftToCreate: blank draft with a title gives the full create body', () => {
  assert.deepEqual(draftToCreate(draftWith({ title: 'Buy milk' })), {
    title: 'Buy milk',
    description: null,
    priority: 'medium',
    isCompleted: false,
    dueDate: null,
  });
});

test('draftToCreate: title is trimmed, description line breaks are preserved', () => {
  const body = draftToCreate(draftWith({ title: '  Buy milk  ', description: 'one\ntwo\n' }));
  assert.equal(body.title, 'Buy milk');
  assert.equal(body.description, 'one\ntwo\n');
});

test('draftToPatch: no changes gives {} and the draft is not dirty', () => {
  const saved = savedItem();
  const draft = draftFromItem(saved);
  assert.deepEqual(draftToPatch(saved, draft), {});
  assert.equal(isDirty(saved, draft), false);
});

test('draftToPatch: only priority changed', () => {
  const saved = savedItem();
  const draft = { ...draftFromItem(saved), priority: 'high' };
  assert.deepEqual(draftToPatch(saved, draft), { priority: 'high' });
  assert.equal(isDirty(saved, draft), true);
});

test('draftToPatch: cleared description is sent as null', () => {
  const saved = savedItem();
  assert.deepEqual(draftToPatch(saved, { ...draftFromItem(saved), description: '' }), {
    description: null,
  });
});

test('draftToPatch: cleared due date is sent as null', () => {
  const saved = savedItem();
  assert.deepEqual(draftToPatch(saved, { ...draftFromItem(saved), dueDate: '' }), { dueDate: null });
});

test('draftToPatch: title changed only by surrounding whitespace gives {}', () => {
  const saved = savedItem();
  const draft = { ...draftFromItem(saved), title: `  ${saved.title} ` };
  assert.deepEqual(draftToPatch(saved, draft), {});
  assert.equal(isDirty(saved, draft), false);
});

test('draftToPatch: changed title is sent trimmed', () => {
  const saved = savedItem();
  assert.deepEqual(draftToPatch(saved, { ...draftFromItem(saved), title: ' New title ' }), {
    title: 'New title',
  });
});

test('draftFromItem: null description and due date become empty strings', () => {
  const draft = draftFromItem(savedItem({ description: null, dueDate: null }));
  assert.equal(draft.description, '');
  assert.equal(draft.dueDate, '');
});

test('isDirty: a new draft is dirty only once it differs from a blank draft', () => {
  assert.equal(isDirty(null, blankDraft()), false);
  assert.equal(isDirty(null, draftWith({ title: '   ' })), false);
  assert.equal(isDirty(null, draftWith({ title: 'Buy milk' })), true);
  assert.equal(isDirty(null, draftWith({ priority: 'low' })), true);
});
