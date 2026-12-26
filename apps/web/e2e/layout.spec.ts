import { expect, test } from '@playwright/test';
import { openPage, readErrors, testEveryPage } from './pages';
import type { Locator, Page } from '@playwright/test';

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

const boxes = async (card: Locator, heading: Locator) => {
  await card.page().evaluate(() => document.fonts.ready);
  return {
    card: (await card.boundingBox())!,
    heading: (await heading.boundingBox())!,
    text: await heading.textContent(),
  };
};

// Clerk replaces the card's elements, so a wrong size is not a layout shift.
const expectClerkInCardsPlace = async (page: Page, path: string) => {
  let loadClerk = () => {};
  const held = new Promise<void>((resolve) => {
    loadClerk = resolve;
  });
  await page.route('**/clerk.browser.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  const card = page.locator('[data-slot=card]');
  await expect(card).toBeVisible();
  const before = await boxes(card, card.getByRole('heading'));

  loadClerk();
  await expect(page.locator('.cl-formButtonPrimary')).toBeVisible();
  const after = await boxes(
    page.locator('.cl-cardBox'),
    page.locator('.cl-headerTitle')
  );

  expect.soft(after.text).toBe(before.text);
  for (const part of ['card', 'heading'] as const) {
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect
        .soft(after[part][side], `${part} ${side}`)
        .toBeCloseTo(before[part][side], 0);
    }
  }
};

test("/onboarding card is the size of Clerk's form", ({ page }) =>
  expectClerkInCardsPlace(page, '/onboarding'));

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const path of ['/sign-in', '/sign-up']) {
    test(`${path} card is the size of Clerk's form`, ({ page }) =>
      expectClerkInCardsPlace(page, path));
  }
});
