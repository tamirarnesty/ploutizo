import { expect, test } from '@playwright/test';
import { MAX_SHIFT, readLayoutShift, recordLayoutShifts } from './layout-shift';
import { openPage, readErrors, testEveryPage } from './pages';
import { HOUSEHOLD } from './seed';
import type { Locator, Page, Route } from '@playwright/test';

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

test('the dashboard stays in place when its font arrives late', async ({
  page,
}) => {
  await recordLayoutShifts(page);
  await page.route('**/geist-latin-*.woff2', async (route) => {
    await page.waitForFunction(
      () => performance.getEntriesByName('first-contentful-paint').length > 0
    );
    await route.continue();
  });
  const font = page.waitForResponse('**/geist-latin-*.woff2');
  await openPage(page, {
    // The default range is this month, which has no seeded spending on the 1st.
    path: '/dashboard?range=6m',
    content: page.locator('[data-slot=chart]'),
  });
  await font;
  const { total, moved } = await readLayoutShift(page);
  expect(total, `layout shift, moved: ${moved}`).toBeLessThanOrEqual(MAX_SHIFT);
});

// The library swaps the server's drawing for its own, so a redraw is not a layout shift.
test.describe('dashboard charts', () => {
  const readCharts = async (page: Page) => {
    await page.goto('/dashboard?range=6m');
    const charts = page.locator('[data-slot=chart]');
    await expect(charts).toHaveCount(2);
    return () =>
      charts
        .locator(
          'svg.ts-chart :is(path, rect, line), span:not(.ts-chart-tooltip *)'
        )
        .evaluateAll((parts) =>
          parts.map((part) => {
            const { x, y, width, height } = part.getBoundingClientRect();
            return [x, y, width, height].map(Math.round);
          })
        );
  };

  test('are drawn in place before JavaScript runs', async ({
    page,
    browser,
    viewport,
    storageState,
  }) => {
    const noScript = await browser.newPage({
      javaScriptEnabled: false,
      viewport,
      storageState,
    });
    const readFirstPaint = await readCharts(noScript);
    const read = await readCharts(page);
    // The keyboard answers only once the library has taken over.
    await expect(async () => {
      await page.getByRole('img', { name: /^Spend by category/ }).press('Home');
      await expect(page.locator('.ts-chart-tooltip')).toBeVisible({
        timeout: 200,
      });
    }).toPass();

    const firstPaint = await readFirstPaint();
    const final = await read();
    expect(final).toHaveLength(firstPaint.length);
    const moved = final.filter((box, part) =>
      box.some((side, index) => Math.abs(side - firstPaint[part][index]) > 1)
    );
    expect(moved, 'parts that moved').toEqual([]);
    await noScript.close();
  });
});

test('a dashboard card that fails keeps every card in its column', async ({
  page,
  browser,
  viewport,
  storageState,
}) => {
  const readCards = (dashboard: Page) =>
    dashboard
      .locator('main :is([data-slot=card], [role=alert])')
      .evaluateAll((cards) =>
        cards.map((card) => {
          const { x, width } = card.getBoundingClientRect();
          return [x, width].map(Math.round);
        })
      );
  const openDashboard = (dashboard: Page) =>
    openPage(dashboard, {
      path: '/dashboard',
      content: dashboard.getByRole('cell', { name: 'Pizzeria refund' }),
    });
  await openDashboard(page);
  const healthy = await readCards(page);

  const failing = await browser.newPage({ viewport, storageState });
  // Breaks the card in the browser's copy of the app, where it names itself.
  await failing.route('**/assets/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({
      response,
      body: body.replace(
        /(["'`])Card Balances\1/g,
        '(()=>{throw new Error("Card broke")})()'
      ),
    });
  });
  await openDashboard(failing);

  await expect(failing.getByRole('alert')).toHaveText(
    /^Couldn't show card balances/
  );
  expect(await readCards(failing)).toEqual(healthy);
  await failing.close();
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

const readCard = async (card: Locator, heading: Locator) => {
  await card.page().evaluate(() => document.fonts.ready);
  return {
    card: (await card.boundingBox())!,
    heading: (await heading.boundingBox())!,
    text: await heading.textContent(),
  };
};

// Clerk replaces the card's elements, so a wrong size is not a layout shift.
const expectClerkInCardsPlace = async (page: Page, path: string) => {
  const clerkScript = new Promise<Route>((resolve) => {
    void page.route('**/clerk.browser.js', resolve);
  });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  const card = page.locator('[data-slot=card]');
  await expect(card).toBeVisible();
  const before = await readCard(card, card.getByRole('heading'));

  await (await clerkScript).continue();
  await expect(page.locator('.cl-formButtonPrimary')).toBeVisible();
  const after = await readCard(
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

test("/onboarding card is the size of Clerk's form", async ({ page }) => {
  await expectClerkInCardsPlace(page, '/onboarding');
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused();
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const path of ['/sign-in', '/sign-up']) {
    test(`${path} card is the size of Clerk's form`, ({ page }) =>
      expectClerkInCardsPlace(page, path));
  }
});

test('draft review stays in place when its lists fail and load again', async ({
  page,
}) => {
  await recordLayoutShifts(page);
  let failing = true;
  for (const path of ['categories', 'households/members']) {
    await page.route(`**/api/${path}`, (route) =>
      failing ? route.abort() : route.continue()
    );
  }
  await page.goto(process.env.E2E_DRAFT_PATH!);
  const table = page.getByRole('table');
  const readRow = async () => {
    await page.evaluate(() => document.fonts.ready);
    return table
      .locator('tbody tr')
      .first()
      .locator('td')
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const { x, y, width, height } = cell.getBoundingClientRect();
          return [x, y, width, height].map(Math.round);
        })
      );
  };
  const retryCategories = table
    .getByRole('button', { name: 'Try again to load categories' })
    .first();
  const retryMembers = table
    .getByRole('button', { name: 'Try again to load members' })
    .first();
  await expect(retryCategories).toBeVisible();
  await expect(retryMembers).toBeVisible();
  // Reaching both buttons can scroll the table, so do it before measuring.
  await retryMembers.scrollIntoViewIfNeeded();
  const failed = await readRow();

  failing = false;
  await retryCategories.dispatchEvent('click');
  await retryMembers.dispatchEvent('click');
  await expect(
    table.getByRole('combobox', { name: /^Category for/ }).first()
  ).toBeEnabled();
  await expect(
    table.getByRole('button', { name: 'Ada Lovelace' }).first()
  ).toBeVisible();

  expect(await readRow()).toEqual(failed);
  const { total, moved } = await readLayoutShift(page);
  expect(total, `layout shift, moved: ${moved}`).toBeLessThanOrEqual(MAX_SHIFT);
});

const FORMS_WITH_A_FAILED_LIST = [
  {
    form: 'the transaction form',
    api: /\/api\/accounts\?/,
    label: 'accounts',
    open: async (page: Page) => {
      const content = page.getByRole('cell', { name: 'Loblaws' });
      await openPage(page, { path: '/transactions', content });
      await page.getByRole('button', { name: 'Add transaction' }).click();
    },
    loaded: (form: Locator) => form.getByRole('combobox', { name: 'Account' }),
  },
  {
    form: 'the account form',
    api: /\/api\/accounts\/[^/]+\/members/,
    label: 'owners',
    open: async (page: Page) => {
      const content = page.getByRole('cell', { name: 'Joint Chequing' });
      await openPage(page, { path: '/accounts', content });
      await content.click();
    },
    loaded: (form: Locator) =>
      form.getByRole('button', { name: 'Ada Lovelace' }),
  },
];

for (const { form, api, label, open, loaded } of FORMS_WITH_A_FAILED_LIST) {
  test(`${form} stays in place when its ${label} fail and load again`, async ({
    page,
  }) => {
    let failing = true;
    await page.route(api, (route) =>
      failing ? route.abort() : route.continue()
    );
    await open(page);
    const sheet = page.getByRole('dialog');
    const retry = sheet.getByRole('button', {
      name: `Try again to load ${label}`,
    });
    await expect(retry).toBeVisible();
    const readFields = () =>
      sheet.evaluate(async (dialog) => {
        await document.fonts.ready;
        // The sheet slides in, so read it once it has arrived.
        await Promise.all(
          dialog.getAnimations().map((animation) => animation.finished)
        );
        return [...dialog.querySelectorAll('[data-slot=field]')].map(
          (field) => {
            const { x, y, width, height } = field.getBoundingClientRect();
            return [x, y, width, height].map(Math.round);
          }
        );
      });
    const failed = await readFields();
    expect(failed.length).toBeGreaterThan(3);

    failing = false;
    await retry.click();
    await expect(loaded(sheet)).toBeEnabled();

    expect(await readFields()).toEqual(failed);
  });
}
