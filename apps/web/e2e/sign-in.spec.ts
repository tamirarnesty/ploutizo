import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Both come from the cloud-environments seed.
const EMAIL = 'ada+clerk_test@example.com';
const PASSWORD = 'Seed-Cloud-Env-424242!';
// Clerk accepts it for any +clerk_test address.
const EMAIL_CODE = '424242';

test.use({ storageState: { cookies: [], origins: [] } });

// A reload here shows the address alone is enough to carry on.
const signIn = async (page: Page) => {
  const submit = page.locator('.cl-formButtonPrimary');
  await page.locator('#identifier-field').fill(EMAIL);
  await submit.click();
  await page.waitForURL((url) => url.pathname === '/sign-in/factor-one');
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

// The dashboard adds its period to the address.
const DASHBOARD = /^http:\/\/localhost:3000\/dashboard\b/;

const CASES = [
  {
    name: 'returns to the page that asked for sign-in',
    from: '/transactions?type=expense',
    to: '/transactions?type=expense',
  },
  {
    name: 'goes to the dashboard from a direct visit',
    from: '/sign-in',
    to: DASHBOARD,
  },
  {
    name: 'refuses a return address on another site',
    from: '/sign-in?redirect_url=https%3A%2F%2Fexample.com%2F',
    to: DASHBOARD,
  },
];

for (const { name, from, to } of CASES) {
  test(name, async ({ page }) => {
    await page.goto(from);
    await signIn(page);
    await expect(page).toHaveURL(to);
  });
}
