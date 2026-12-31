import { expect, test, type Locator, type Page } from '@playwright/test';

/*
 * The editor on a phone. Everything the user has to reach must stay inside the
 * viewport: the toolbar, its menus, the attribute form and the link form.
 */
const KIT = 'http://127.0.0.1:8798/';

const item = (page: Page, id: string) => page.locator(`[data-pv-item="${id}"]`);

async function expectInsideViewport(page: Page, locator: Locator): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
}

async function selectWord(page: Page): Promise<void> {
  await page.locator('.pv-content p').first().tap({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Home');
  for (let i = 0; i < 'Hypertext'.length; i++) await page.keyboard.press('Shift+ArrowRight');
}

test.beforeEach(async ({ page }) => {
  await page.goto(KIT);
  await expect(page.locator('.pv-editor')).toBeVisible();
});

test('wraps the toolbar instead of scrolling the page sideways', async ({ page }) => {
  for (const button of await page.locator('.pv-toolbar [data-pv-item]:visible').all()) await expectInsideViewport(page, button);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('opens every toolbar menu inside the viewport', async ({ page }) => {
  await selectWord(page);
  const menus = page.locator('.pv-toolbar .pv-button--menu:visible');
  expect(await menus.count()).toBeGreaterThan(0);
  // Where a menu button lands depends on how the toolbar wraps, so try the common phone widths.
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    for (const menu of await menus.all()) {
      await menu.tap();
      await expectInsideViewport(page, page.locator('.pv-menu'));
      await menu.tap();
      await expect(page.locator('.pv-menu')).toHaveCount(0);
    }
  }
});

test('formats a selection by touch', async ({ page }) => {
  await selectWord(page);
  await item(page, 'bold').tap();
  await expect(page.getByTestId('output')).toContainText('<strong>Hypertext</strong> is great');
});

test('creates a link with a form whose fields are wide enough to read', async ({ page }) => {
  await selectWord(page);
  await item(page, 'link').tap();
  const form = page.locator('.pv-link-form');
  for (const field of await form.locator('input, select, button').all()) await expectInsideViewport(page, field);
  const url = form.locator('input').first();
  expect((await url.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(160);
  await url.fill('https://example.com');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('output')).toContainText('<a href="https://example.com"');
});
