import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Announcer } from '../../../public/src/views/announcer.js';

const later = () => new Promise((resolve) => setTimeout(resolve, 80));

test('announce clears the region, then writes the message', async () => {
  const region = { textContent: 'old' };
  const announcer = new Announcer((region));
  announcer.announce('Saved.');
  assert.equal(region.textContent, '');
  await later();
  assert.equal(region.textContent, 'Saved.');
});

test('a quick second message replaces the first one', async () => {
  const region = { textContent: '' };
  const announcer = new Announcer((region));
  announcer.announce('First.');
  announcer.announce('Second.');
  await later();
  assert.equal(region.textContent, 'Second.');
});
