import { expect, test } from '@playwright/test';
import { MAX_SHIFT, readLayoutShift, recordLayoutShifts } from './layout-shift';
import { openPage, readErrors, testEveryPage } from './pages';
import { HOUSEHOLD } from './seed';

testEveryPage(async (page, pageCase) => {
  await recordLayoutShifts(page);

  const response = await openPage(page, pageCase);
  const html = await response?.text();
  for (const part of pageCase.serverHtml) {
    expect.soft(html?.includes(part), `the server sent ${part}`).toBe(true);
  }
  expect.soft(await readErrors(page), 'errors').toEqual([]);
  const { total, moved } = await readLayoutShift(page);
  expect
    .soft(total, `layout shift, moved: ${moved}`)
    .toBeLessThanOrEqual(MAX_SHIFT);
});

test('the top bar is drawn in full before JavaScript runs', async ({
  browser,
  viewport,
  storageState,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport,
    storageState,
  });
  await page.goto('/accounts');

  for (const name of [`Household: ${HOUSEHOLD}`, 'Account menu']) {
    const button = page.getByRole('button', { name });
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        button
          .locator('img')
          .evaluate((image: HTMLImageElement) => image.naturalWidth)
      )
      .toBeGreaterThan(0);
  }
  await page.close();
});
