import { expect, test } from '@playwright/test';
import { EMAIL } from './seed';
import { signIn } from './sign-in';
import type { Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

// The address changes first, and then the page loads in full for the new
// session. That load can cancel a visit made before it.
const waitForSignedInPage = (page: Page) =>
  expect(page.getByRole('main').first()).toBeVisible();

test('returns to the page that asked for sign-in', async ({ page }) => {
  // The router quotes a number, which a careless return quotes again.
  const path = '/transactions?search=%222024%22&type=expense';
  await page.goto(path);
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(path);
  await waitForSignedInPage(page);

  // The same sign-in link, opened again once signed in.
  await page.goto(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
});

test('goes to the dashboard instead of another site', async ({ page }) => {
  const link = '/sign-in?redirect_url=https%3A%2F%2Fexample.com%2F';
  await page.goto(link);
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(({ pathname }) => pathname === '/dashboard');
  await waitForSignedInPage(page);

  await page.goto(link);
  await expect(page).toHaveURL(({ pathname }) => pathname === '/dashboard');
});
