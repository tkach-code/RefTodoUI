// @ts-check

import { test, expect } from '@playwright/test';
import { sampleItems } from './stub-bff.js';
import { STUB_PORT } from '../../playwright.config.js';

test.beforeEach(async ({ request }) => {

  const reset = await request.post(`http://localhost:${STUB_PORT}/__stub/reset`, { data: { items: sampleItems() } });
  expect(reset.ok()).toBe(true);
});

test('Welcome → add → complete → edit → paginate → delete', async ({ page }) => {
  const list = page.locator('[data-part="list-pane"]');
  const editor = page.getByRole('region', { name: 'Todo item editor' });
  const row = (title) => list.getByRole('listitem').filter({ has: page.getByRole('link', { name: new RegExp(`^${title}`) }) });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'todo.' })).toBeVisible();
  await page.getByRole('link', { name: 'Open my notebook' }).click();

  await expect(page).toHaveURL('/notebook');
  await expect(page.getByRole('heading', { level: 1, name: 'My notebook' })).toBeVisible();
  await expect(page.getByText('1 of 25 complete')).toBeVisible();
  await expect(page.getByText('served by: stub')).toBeVisible();

  await page.getByRole('link', { name: 'New todo item' }).click();
  await expect(page).toHaveURL('/notebook/items/new');
  const title = editor.getByLabel('Title');
  await expect(title).toBeFocused();
  await title.fill('Buy oat milk');
  await editor.getByRole('radio', { name: /High/ }).check();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/\/notebook\/items\/id-\d+$/);
  await expect(editor.getByRole('heading', { name: /Todo item/ })).toBeVisible();
  await expect(page.getByText('1 of 26 complete')).toBeVisible();

  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  const bill = row('Pay the electricity bill');
  await bill.getByRole('checkbox', { name: 'Mark "Pay the electricity bill" as completed' }).check();
  await expect(page.getByText('2 of 26 complete')).toBeVisible();
  await expect(bill).toHaveCount(0);

  await row('Water the plants').getByRole('link', { name: /^Water the plants/ }).click();
  await expect(editor.getByLabel('Title')).toHaveValue('Water the plants');
  await editor.getByLabel('Description').fill('Both windowsills.');
  await page.keyboard.press('Control+s');
  await expect(row('Water the plants')).toContainText('Both windowsills.');
  await expect(editor.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();

  await page.getByRole('link', { name: 'Next ›' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(row('Buy oat milk')).toBeVisible();
  await expect(row('Pay the electricity bill')).toBeVisible();

  await row('Buy oat milk').getByRole('link', { name: /^Buy oat milk/ }).click();
  await expect(editor.getByLabel('Title')).toHaveValue('Buy oat milk');
  await editor.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(editor.getByText('Delete this todo item?')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Keep' })).toBeFocused();
  await editor.getByRole('group', { name: 'Delete this todo item?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(row('Buy oat milk')).toHaveCount(0);
  await expect(page).not.toHaveURL(/items/);
  await expect(page.getByText('2 of 25 complete')).toBeVisible();
  await expect(page.getByText('Choose a todo item, or add a new one.')).toBeVisible();
});

async function tabTo(page, target, { back = false, max = 80 } = {}) {
  for (let presses = 0; presses < max; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
  }
  throw new Error(`Not reachable with ${back ? 'Shift+Tab' : 'Tab'}: ${target}`);
}

test('the same flow with the keyboard only (PLAN.md §3.11)', async ({ page }) => {
  const list = page.locator('[data-part="list-pane"]');
  const editor = page.getByRole('region', { name: 'Todo item editor' });
  const row = (title) => list.getByRole('listitem').filter({ has: page.getByRole('link', { name: new RegExp(`^${title}`) }) });
  const dialog = page.getByRole('dialog', { name: 'Save your changes?' });

  await page.goto('/');
  await tabTo(page, page.getByRole('link', { name: 'Open my notebook' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'My notebook' })).toBeFocused();

  await tabTo(page, page.getByRole('link', { name: 'New todo item' }), { back: true });
  await page.keyboard.press('Enter');
  await expect(editor.getByLabel('Title')).toBeFocused();
  await page.keyboard.type('Call the plumber');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/notebook\/items\/id-\d+$/);
  await expect(page.getByText('1 of 26 complete')).toBeVisible();

  await page.keyboard.type(' today');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(editor.getByLabel('Title')).toHaveValue('Call the plumber today');

  await page.keyboard.press('Control+s');
  await expect(editor.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(editor.getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/notebook');

  const checkbox = row('Pay the electricity bill').getByRole('checkbox');
  await tabTo(page, checkbox);
  await page.keyboard.press('Space');
  await expect(page.getByText('2 of 26 complete')).toBeVisible();

  const water = row('Water the plants').getByRole('link', { name: /^Water the plants/ });
  await tabTo(page, water);
  await page.keyboard.press('Enter');
  await expect(editor.getByLabel('Title')).toHaveValue('Water the plants');
  await tabTo(page, editor.getByRole('radio', { name: /Low/ }));
  await page.keyboard.press('ArrowRight');
  await expect(editor.getByRole('radio', { name: /Medium/ })).toBeChecked();
  await page.keyboard.press('Control+s');
  await expect(row('Water the plants')).toContainText('Medium');

  await tabTo(page, page.getByRole('link', { name: 'Next ›' }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'My notebook' })).toBeFocused();

  await tabTo(page, row('Call the plumber today').getByRole('link', { name: /^Call the plumber today/ }));
  await page.keyboard.press('Enter');
  await tabTo(page, editor.getByRole('button', { name: 'Delete', exact: true }));
  await page.keyboard.press('Enter');
  await expect(editor.getByRole('button', { name: 'Keep' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(row('Call the plumber today')).toHaveCount(0);
  await expect(page.getByText('2 of 25 complete')).toBeVisible();
  await expect(page.locator(':focus')).toHaveCount(1);
});
