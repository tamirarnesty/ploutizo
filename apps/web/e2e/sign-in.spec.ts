import { expect, test } from '@playwright/test';
import { EMAIL, LOCK } from './seed';
import { signIn, waitForSignedInPage } from './sign-in';

test.use({ storageState: { cookies: [], origins: [] } });

test(
  'returns to the page that asked for sign-in',
  { lock: LOCK.ada },
  async ({ page }) => {
    // The router quotes a number, which a careless return quotes again.
    const path = '/transactions?search=%222024%22&type=expense';
    await page.goto(path);
    await signIn(page, EMAIL);
    await expect(page).toHaveURL(path);
    await waitForSignedInPage(page);

    // The same sign-in link, opened again once signed in.
    await page.goto(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
    await expect(page).toHaveURL(path);
  }
);

test(
  'goes to the dashboard instead of another site',
  { lock: LOCK.ada },
  async ({ page }) => {
    const link = '/sign-in?redirect_url=https%3A%2F%2Fexample.com%2F';
    await page.goto(link);
    await signIn(page, EMAIL);
    await expect(page).toHaveURL(({ pathname }) => pathname === '/dashboard');
    await waitForSignedInPage(page);

    await page.goto(link);
    await expect(page).toHaveURL(({ pathname }) => pathname === '/dashboard');
  }
);
