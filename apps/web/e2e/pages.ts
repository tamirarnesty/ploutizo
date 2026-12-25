import { clerk } from '@clerk/testing/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const APP_PAGES = [
  '/dashboard',
  '/transactions',
  '/accounts',
  '/import',
  '/import/history',
  '/settings/categories',
  '/settings/household',
  '/settings/merchant-rules',
];

/** Opens a page and waits until it has finished loading. */
export const openPage = async (page: Page, path: string) => {
  const response = await page.goto(path);
  // `main` is the app shell. Pages outside it show a Clerk form.
  await expect(
    page.locator('main, .cl-formButtonPrimary').first()
  ).toBeVisible();
  await expect(
    page.locator('main [data-slot=skeleton], main [aria-busy=true]')
  ).toHaveCount(0);
  await clerk.loaded({ page });
  await expect(page, 'the page redirected').toHaveURL(
    (url) => url.pathname === path
  );
  // Late data, fonts and lazy chunks can still arrive once the page looks ready.
  await page.waitForTimeout(1000);
  return response;
};

/**
 * Declares one test for each main page. `serverHtml` is what the response must
 * already contain, so that the server did not send a blank page.
 */
export const testEveryPage = (
  check: (page: Page, path: string, serverHtml?: string) => Promise<void>
) => {
  for (const path of APP_PAGES) {
    test(path, ({ page }) => check(page, path, '<main'));
  }
  test('/onboarding', ({ page }) => check(page, '/onboarding', '<h1'));
  // The global setup makes the draft.
  test('draft review', ({ page }) =>
    check(page, process.env.E2E_DRAFT_PATH!, '<main'));

  test.describe('signed out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    // Clerk draws these forms in the browser, so the server sends none of it.
    for (const path of ['/sign-in', '/sign-up']) {
      test(path, ({ page }) => check(page, path));
    }
  });
};
