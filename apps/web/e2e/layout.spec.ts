import { expect, test } from '@playwright/test';
import { openPage, readErrors, testEveryPage } from './pages';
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
  expect.soft(await readErrors(page), 'errors').toEqual([]);
  const { total, moved } = await readLayoutShift(page);
  expect
    .soft(total, `layout shift, moved: ${moved}`)
    .toBeLessThanOrEqual(MAX_SHIFT);
});

// A server a day off loads another period than the browser asks for.
test('/dashboard fetches no other period after loading', async ({
  page,
  timezoneId,
}) => {
  test.skip(!timezoneId, 'needs a zone on another date than the server');
  const dashboard = {
    path: '/dashboard',
    content: page.getByRole('cell', { name: 'Pizzeria refund' }),
  };
  // The server learns the zone from the first visit.
  await openPage(page, dashboard);
  const fetchedAgain: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/dashboard/overview')) {
      fetchedAgain.push(request.url());
    }
  });

  await openPage(page, dashboard);

  expect(fetchedAgain).toEqual([]);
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
