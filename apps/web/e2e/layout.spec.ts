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

const expectNoLayoutShift = async (page: Page) => {
  const shifts = await page.evaluate(() => window.layoutShifts);
  const total = shifts.reduce((sum, { value }) => sum + value, 0);
  const moved = shifts.flatMap((shift) => shift.moved).join(', ');
  expect
    .soft(total, `layout shift, moved: ${moved}`)
    .toBeLessThanOrEqual(MAX_SHIFT);
};

testEveryPage(async (page, path, serverHtml) => {
  await recordLayoutShifts(page);

  const response = await openPage(page, path);
  if (serverHtml) {
    const html = await response?.text();
    expect
      .soft(html?.includes(serverHtml), 'the server sent the page content')
      .toBe(true);
  }
  const errors = await page.pageErrors({ filter: 'all' });
  expect
    .soft(
      errors.map(({ message }) => message),
      'uncaught errors'
    )
    .toEqual([]);
  await expectNoLayoutShift(page);
});

// Fails the run if the observer above ever stops seeing movement.
test.fail('catches an element that moves', async ({ page }) => {
  await recordLayoutShifts(page);
  await openPage(page, '/accounts');
  await page
    .locator('main')
    .first()
    .evaluate((main) => {
      main.style.paddingTop = '200px';
    });
  await page.waitForTimeout(500);
  await expectNoLayoutShift(page);
});
