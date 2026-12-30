import { clerk } from '@clerk/testing/playwright';
import { expect, test } from '@playwright/test';
import { settlePaint } from './layout-shift';
import { HOUSEHOLD } from './seed';
import type { Locator, Page } from '@playwright/test';

type PageCase = {
  path: string;
  /** Something only the loaded page shows, so an error or empty page fails. */
  content: Locator;
  /** What the response must already hold, so a blank server page fails. */
  serverHtml: string[];
};

// The top bar draws the name in a span. Clerk's state in a script has it too.
const APP_HTML = ['<main', `>${HOUSEHOLD}</span>`];

/** Main app paths the page checks open, for Vite warmup on the hydration job. */
export const APP_PAGE_PATHS = [
  '/dashboard',
  '/transactions',
  '/accounts',
  '/import',
  '/import/history',
  '/settings/categories',
  '/settings/household',
  '/settings/merchant-rules',
  '/onboarding',
] as const;

// The rows and names come from the cloud-environments seed.
const APP_PAGES: Record<string, (main: Locator) => Locator> = {
  '/dashboard': (main) => main.getByRole('cell', { name: 'Pizzeria refund' }),
  '/transactions': (main) => main.getByRole('cell', { name: 'Loblaws' }),
  '/accounts': (main) => main.getByRole('cell', { name: 'Joint Chequing' }),
  '/import': (main) => main.getByRole('combobox', { name: 'Credit card' }),
  '/import/history': (main) =>
    main.getByText(/^(No import history\.|Imported )/),
  '/settings/categories': (main) =>
    main.getByText('Groceries', { exact: true }),
  '/settings/household': (main) =>
    main.getByText('Alan Turing', { exact: true }),
  '/settings/merchant-rules': (main) =>
    main.getByText('TIM HORTONS', { exact: true }),
};

export const openPage = async (
  page: Page,
  { path, content }: Pick<PageCase, 'path' | 'content'>
) => {
  // PROFILE (temporary)
  let last = Date.now();
  const steps: string[] = [];
  const mark = (name: string) => {
    steps.push(`${name}=${Date.now() - last}`);
    last = Date.now();
  };
  const response = await page.goto(path);
  mark('goto');
  await expect(content.first()).toBeVisible();
  mark('visible');
  await expect(
    page.locator('main [data-slot=skeleton], main [aria-busy=true]')
  ).toHaveCount(0);
  mark('skeletons');
  await clerk.loaded({ page });
  mark('clerk');
  await expect(page, 'the page redirected').toHaveURL(
    (url) => url.pathname === path
  );
  await settlePaint(page);
  mark('paint');
  // Data that fails after its retries replaces the page with an error screen.
  await expect(content.first()).toBeVisible();
  mark('again');
  console.log(`PROFILE open ${path} ${steps.join(' ')}`);
  return response;
};

/**
 * Errors from the app and its API, thrown or logged. The browser logs each
 * failed request, so a section that fails beside healthy ones is here too.
 */
export const readErrors = async (page: Page) => {
  const logged = await page.consoleMessages({ filter: 'all' });
  const thrown = await page.pageErrors({ filter: 'all' });
  return [
    ...logged
      .filter(
        (message) =>
          message.type() === 'error' &&
          message.location().url.startsWith('http://localhost') &&
          // The tests block service workers.
          !message.text().startsWith('Service worker registration failed')
      )
      .map((message) => `${message.text()} ${message.location().url}`),
    ...thrown.map(({ message }) => message),
  ];
};

/** Declares one test for each main page. */
export const testEveryPage = (
  check: (page: Page, pageCase: PageCase) => Promise<void>
) => {
  for (const [path, content] of Object.entries(APP_PAGES)) {
    test(path, ({ page }) =>
      check(page, {
        path,
        content: content(page.locator('main').first()),
        serverHtml: APP_HTML,
      })
    );
  }
  // The global setup makes the draft.
  test('draft review', ({ page }) =>
    check(page, {
      path: process.env.E2E_DRAFT_PATH!,
      content: page.getByRole('columnheader', { name: 'Category / Paid from' }),
      serverHtml: APP_HTML,
    }));
  test('/onboarding', ({ page }) =>
    check(page, {
      path: '/onboarding',
      content: page.getByRole('textbox', { name: 'Name' }),
      serverHtml: ['<h1'],
    }));

  test.describe('signed out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const path of ['/sign-in', '/sign-up']) {
      test(path, ({ page }) =>
        check(page, {
          path,
          content: page.locator('.cl-formButtonPrimary'),
          serverHtml: ['<h1'],
        })
      );
    }
  });
};
