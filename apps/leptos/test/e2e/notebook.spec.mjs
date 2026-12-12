import { test, expect } from '@playwright/test';
import { STUB_PORT } from '../../playwright.config.mjs';

const STUB = `http://localhost:${STUB_PORT}`;

const items = (count) => Array.from({ length: count }, (_, i) => ({ title: `Item ${String(i + 1).padStart(2, '0')}` }));

async function reset(request, list) {
  await request.post(`${STUB}/__stub/reset`, { data: { items: list } });
}

async function failNext(request, failure) {
  await request.post(`${STUB}/__stub/fail`, { data: failure });
}

const row = (page, title) => page.locator('.row', { has: page.getByText(title, { exact: true }) });
const count = (page) => page.locator('.list__count');
const editor = (page) => page.locator('.notebook__editor');

async function tabTo(page, target, limit = 80, key = 'Tab') {
  for (let i = 0; i < limit; i += 1) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`Not reachable with Tab: ${target}`);
}

test.describe('the Notebook flow', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request, items(21));
  });

  test('with the mouse', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('todo.');
    await page.getByRole('link', { name: 'Open my notebook' }).click();
    await expect(page).toHaveURL(/\/notebook$/);
    await expect(page.getByRole('heading', { name: 'My notebook' })).toBeVisible();
    await expect(count(page)).toHaveText('0 of 21 complete');
    await expect(page.locator('.notebook__footer')).toHaveText('served by: stub');

    await page.getByRole('link', { name: 'New todo item' }).click();
    await expect(page).toHaveURL(/\/notebook\/items\/new$/);
    await expect(page.locator('#field-title')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
    await page.locator('#field-title').fill('Buy milk');
    await page.getByText('High / 高').click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page).toHaveURL(/\/notebook\/items\/01900000-/);
    await expect(count(page)).toHaveText('0 of 22 complete');
    await expect(page.locator('.row').first()).toContainText('Buy milk');
    await expect(row(page, 'Buy milk')).toHaveClass(/row--selected/);

    await row(page, 'Buy milk').getByRole('checkbox').click();
    await expect(count(page)).toHaveText('1 of 22 complete');
    await expect(editor(page).locator('.stamp')).toContainText('DONE');
    await expect(editor(page).getByLabel('Mark as completed')).toBeChecked();

    await page.locator('#field-title').fill('Buy oat milk');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();

    await page.getByRole('link', { name: 'Next ›' }).click();
    await expect(page.locator('.pagination__current')).toHaveText('Page 2 of 2');
    await expect(page).toHaveURL(/page=2/);
    await expect(row(page, 'Buy oat milk')).toHaveClass(/row--completed/);
    await expect(row(page, 'Buy oat milk')).toHaveClass(/row--selected/);
    await expect(editor(page).locator('#field-title')).toHaveValue('Buy oat milk');

    const other = page.locator('.row').first();
    const otherTitle = await other.locator('.row__title').textContent();
    await other.locator('.row__open').click();
    await expect(page.locator('#field-title')).toHaveValue(otherTitle);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Delete this todo item?')).toBeVisible();
    await expect(page.locator('#delete-keep')).toBeFocused();
    await page.locator('.confirm').getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator('.editor-prompt')).toBeVisible();
    await expect(count(page)).toHaveText('1 of 21 complete');
    await expect(page.getByText(otherTitle, { exact: true })).toHaveCount(0);
  });

  test('with the keyboard only', async ({ page }) => {
    await page.goto('/');
    await tabTo(page, page.getByRole('link', { name: 'Open my notebook' }));
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('0 of 21 complete');

    await tabTo(page, page.getByRole('link', { name: 'New todo item' }));
    await page.keyboard.press('Enter');
    await expect(page.locator('#field-title')).toBeFocused();
    await page.keyboard.type('Water the plants');
    await tabTo(page, page.locator('#field-priority-medium'));
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#field-priority-high')).toBeChecked();
    await tabTo(page, page.locator('#field-title'), 10, 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('0 of 22 complete');
    await expect(page).toHaveURL(/\/notebook\/items\/01900000-/);

    const check = row(page, 'Water the plants').getByRole('checkbox');
    await tabTo(page, check);
    await page.keyboard.press('Space');
    await expect(count(page)).toHaveText('1 of 22 complete');
    await expect(row(page, 'Item 01').getByRole('checkbox')).toBeFocused();
    await expect(editor(page).locator('.stamp')).toContainText('DONE');

    await tabTo(page, page.locator('#field-description'));
    await page.keyboard.type('Especially the ficus.');
    await page.keyboard.press('Control+s');
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();

    await page.locator('#field-description').focus();
    await page.keyboard.type(' And the cactus.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Save your changes?' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.locator('#field-description')).toHaveValue('Especially the ficus. And the cactus.');
    await page.keyboard.press('Escape');
    await tabTo(page, page.getByRole('dialog').getByRole('button', { name: 'Discard', exact: true }), 5);
    await page.keyboard.press('Enter');
    await expect(page.locator('.editor-prompt')).toBeVisible();

    await expect(page.getByRole('link', { name: 'New todo item' })).toBeFocused();

    await tabTo(page, page.getByRole('link', { name: 'Next ›' }));
    await page.keyboard.press('Enter');
    await expect(page.locator('.pagination__current')).toHaveText('Page 2 of 2');
    await expect(page.locator('#list-title')).toBeFocused();
    await expect(page.locator('.row__description', { hasText: 'Especially the ficus.' })).toBeVisible();

    const first = page.locator('.row').first();
    const firstTitle = await first.locator('.row__title').textContent();
    await tabTo(page, first.locator('.row__open'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#editor-heading')).toBeFocused();
    await tabTo(page, page.locator('#delete-button'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#delete-keep')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByText(firstTitle, { exact: true })).toHaveCount(0);
    await expect(count(page)).toHaveText('1 of 21 complete');
    await expect(page.locator('.row').first().locator('.row__open')).toBeFocused();
  });
});

test.describe('errors', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request, items(3));
  });

  test('a 422 shows messages next to fields and unknown keys at the top', async ({ page, request }) => {
    await page.goto('/notebook');
    await row(page, 'Item 01').locator('.row__open').click();
    await page.locator('#field-title').fill('Taken title');
    await failNext(request, { method: 'PATCH', status: 422, errors: { title: ['is taken'], colour: ['is not a known field'] } });
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#error-title')).toHaveText('Title is taken.');
    await expect(page.locator('#field-title')).toBeFocused();
    await expect(page.locator('#editor-error')).toContainText('colour: is not a known field');
    await expect(page.locator('#editor-error')).toContainText('Request id:');
    await expect(page.locator('#field-title')).toHaveValue('Taken title');
  });

  test('client-side validation and Ctrl+S on an invalid draft', async ({ page }) => {
    await page.goto('/notebook/items/new');
    await page.locator('#field-title').fill('x');
    await page.locator('#field-title').fill('   ');
    await expect(page.locator('#error-title')).toHaveText('Title must not be empty.');
    await page.locator('#field-description').fill('a'.repeat(2001));
    await expect(page.locator('#error-description')).toHaveText('Description must be at most 2000 characters.');
    await page.keyboard.press('Control+s');
    await expect(page.locator('#field-title')).toBeFocused();
  });

  test('a save to a todo item deleted elsewhere offers Save as new', async ({ page, request }) => {
    await page.goto('/notebook');
    await row(page, 'Item 02').locator('.row__open').click();
    await page.locator('#field-title').fill('Rescued draft');
    await failNext(request, { method: 'PATCH', status: 404 });
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#editor-error')).toContainText('This todo item no longer exists.');
    await page.getByRole('button', { name: 'Save as new' }).click();
    await expect(row(page, 'Rescued draft')).toBeVisible();
    await expect(count(page)).toHaveText('0 of 4 complete');
  });

  test('a failed completion rolls back and stays on the list until dismissed', async ({ page, request }) => {
    await page.goto('/notebook');
    await failNext(request, { method: 'PATCH', status: 503 });
    await row(page, 'Item 03').getByRole('checkbox').click();
    const notice = page.getByRole('alert').filter({ hasText: 'Could not change' });
    await expect(notice).toContainText("can't be reached");
    await expect(notice).toContainText('Request id:');
    await expect(row(page, 'Item 03').getByRole('checkbox')).not.toBeChecked();
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toHaveCount(0);
  });

  test('a rate-limited list says how long to wait and retries only when asked', async ({ page, request }) => {
    await failNext(request, { method: 'GET', path: '/bff/todos', status: 429, retryAfter: 7 });
    await page.goto('/notebook');
    await expect(page.getByText('Too many requests. Try again in 7 seconds.')).toBeVisible();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(count(page)).toHaveText('0 of 3 complete');
  });

  test('an unreachable BFF is a connection problem, not an empty list', async ({ page, request }) => {
    await failNext(request, { method: 'GET', path: '/bff/todos', status: 0 });
    await page.goto('/notebook');
    await expect(page.getByText("The notebook can't be reached right now.")).toBeVisible();
    await expect(page.getByText('A fresh page.')).toHaveCount(0);
  });

  test('a deep link to a missing todo item', async ({ page }) => {
    await page.goto('/notebook/items/01900000-0000-7000-8000-999999999999');
    await expect(page.getByText("This todo item doesn't exist.")).toBeVisible();
    await page.getByRole('link', { name: 'Back to the notebook' }).click();
    await expect(page).toHaveURL(/\/notebook$/);
  });
});

test.describe('routes and layout', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request, items(3));
  });

  test('non-canonical URLs are rewritten and unknown ones are not found', async ({ page }) => {
    await page.goto('/notebook/?show=all&page=1');
    await expect(page).toHaveURL(/\/notebook$/);
    await page.goto('/notebook/today?show=todo');
    await expect(page).toHaveURL(/\/notebook\/today$/);
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await expect(page.getByText('Nothing here yet.')).toBeVisible();
    await page.goto('/somewhere');
    await expect(page.getByText("This page doesn't exist.")).toBeVisible();
  });

  test('a page past the end goes to the last page', async ({ page }) => {
    await page.goto('/notebook?page=9');
    await expect(page).toHaveURL(/\/notebook$/);
    await expect(page.locator('.pagination__current')).toHaveText('Page 1 of 1');
  });

  test('Back with a dirty draft asks, and Save then goes on', async ({ page }) => {
    await page.goto('/notebook');
    await row(page, 'Item 01').locator('.row__open').click();
    await row(page, 'Item 02').locator('.row__open').click();
    await expect(page.locator('#field-title')).toHaveValue('Item 02');
    await page.locator('#field-title').fill('Item 02 changed');
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'Save your changes?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#field-title')).toHaveValue('Item 01');
    await expect(row(page, 'Item 02 changed')).toBeVisible();
  });

  test('empty states', async ({ page, request }) => {
    await reset(request, []);
    await page.goto('/notebook');
    await expect(page.getByText('A fresh page.')).toBeVisible();
    await expect(page.locator('.pagination')).toHaveCount(0);
    await reset(request, [{ title: 'Done already', isCompleted: true }]);
    await page.goto('/notebook?show=todo');
    await expect(page.getByText('All done. Enjoy a little quiet.')).toBeVisible();
  });

  for (const width of [320, 800, 1280]) {
    test(`no horizontal scrolling at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/notebook');
      await expect(page.locator('.row')).toHaveCount(3);
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(await overflow()).toBeLessThanOrEqual(0);
      await row(page, 'Item 01').locator('.row__open').click();
      await expect(page.locator('#field-title')).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);
      if (width === 320) {
        await expect(page.locator('.notebook__list')).toBeHidden();
        await page.locator('#field-title').fill('Item 01 on a phone');
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page).toHaveURL(/\/notebook$/);
        await expect(row(page, 'Item 01 on a phone')).toBeVisible();
      }
    });
  }
});
