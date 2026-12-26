import { expect, test } from '@playwright/test';
import { EMAIL, PASSWORD } from './seed';
import type { Page } from '@playwright/test';

// Clerk accepts it for any +clerk_test address.
const EMAIL_CODE = '424242';

test.use({ storageState: { cookies: [], origins: [] } });

const signIn = async (page: Page) => {
  const submit = page.locator('.cl-formButtonPrimary');
  await page.locator('#identifier-field').fill(EMAIL);
  await submit.click();
  await page.waitForURL((url) => url.pathname === '/sign-in/factor-one');
  // The address alone must be enough to carry on.
  await page.reload();
  await page.locator('input[name="password"]:visible').fill(PASSWORD);
  // The form takes a code before Clerk has sent one, and then rejects it.
  const codeSent = page
    .waitForResponse((response) =>
      response.url().includes('/prepare_second_factor')
    )
    .catch(() => null);
  await submit.click();
  await page.waitForURL((url) => url.pathname !== '/sign-in/factor-one');
  // Clerk asks a new device for an email code, if the instance has that on.
  if (new URL(page.url()).pathname === '/sign-in/factor-two') {
    await codeSent;
    await page
      .locator('input[autocomplete="one-time-code"]')
      .first()
      .pressSequentially(EMAIL_CODE);
  }
};

test('returns to the page that asked for sign-in', async ({ page }) => {
  // The router quotes a number, which a careless return quotes again.
  const path = '/transactions?search=%222024%22&type=expense';
  await page.goto(path);
  await signIn(page);
  await expect(page).toHaveURL(path);
});

test('goes to the dashboard instead of another site', async ({ page }) => {
  await page.goto('/sign-in?redirect_url=https%3A%2F%2Fexample.com%2F');
  await signIn(page);
  await expect(page).toHaveURL(({ pathname }) => pathname === '/dashboard');
});
