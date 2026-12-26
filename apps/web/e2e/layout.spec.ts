import { expect, test } from '@playwright/test';
import { openPage, testEveryPage } from './pages';
import type { Page } from '@playwright/test';

// A late font can still move the wordmark by 0.0001. More is a page moving.
const MAX_SHIFT = 0.0005;

type LayoutShift = PerformanceEntry & {
  value: number;
  sources: { node: Node | null }[];
};

declare global {
  interface Window {
    layoutShifts: { value: number; moved: string[] }[];
  }
}

const recordLayoutShifts = (page: Page) =>
  page.addInitScript(() => {
    const describe = (node: Node | null) => {
      const tag = node instanceof Element ? node.tagName.toLowerCase() : 'text';
      return `${tag} "${node?.textContent?.trim().slice(0, 40) ?? ''}"`;
    };
    window.layoutShifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShift[]) {
        window.layoutShifts.push({
          value: entry.value,
          moved: entry.sources.map(({ node }) => describe(node)),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });

const readLayoutShift = (page: Page) =>
  page.evaluate(() => ({
    total: window.layoutShifts.reduce((sum, { value }) => sum + value, 0),
    moved: window.layoutShifts.flatMap(({ moved }) => moved).join(', '),
  }));

testEveryPage(async (page, pageCase) => {
  await recordLayoutShifts(page);

  const response = await openPage(page, pageCase);
  if (pageCase.serverHtml) {
    const html = await response?.text();
    expect
      .soft(html?.includes(pageCase.serverHtml), 'the server sent the shell')
      .toBe(true);
  }
  const errors = await page.pageErrors({ filter: 'all' });
  expect
    .soft(
      errors.map(({ message }) => message),
      'uncaught errors'
    )
    .toEqual([]);
  const { total, moved } = await readLayoutShift(page);
  expect
    .soft(total, `layout shift, moved: ${moved}`)
    .toBeLessThanOrEqual(MAX_SHIFT);
});

test('the shift recorder sees an element that moves', async ({ page }) => {
  await recordLayoutShifts(page);
  await page.goto('/accounts');
  await page
    .getByRole('main')
    .first()
    .evaluate((main) => {
      main.style.paddingTop = '200px';
    });
  await expect
    .poll(async () => (await readLayoutShift(page)).total)
    .toBeGreaterThan(MAX_SHIFT);
});
