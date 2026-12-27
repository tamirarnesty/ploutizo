import { clerk } from '@clerk/testing/playwright';
import { HOUSEHOLD, PASSWORD } from './seed';
import type { Page } from '@playwright/test';

// Clerk accepts it for any +clerk_test address.
const EMAIL_CODE = '424242';

/** Signs in through Clerk's form, starting from the sign-in page. */
export const signIn = async (page: Page, email: string) => {
  const submit = page.locator('.cl-formButtonPrimary');
  await page.locator('#identifier-field').fill(email);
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

/** Makes the seeded household active on a signed-in page and returns its id. */
export const openSeededHousehold = (page: Page) =>
  page.evaluate(async (name) => {
    const memberships = await window.Clerk.user?.getOrganizationMemberships();
    const seeded = memberships?.data.find(
      ({ organization }) => organization.name === name
    );
    if (!seeded) {
      throw new Error(`Not a member of "${name}". Run the seed first.`);
    }
    await window.Clerk.setActive({ organization: seeded.organization.id });
    return seeded.organization.id;
  }, HOUSEHOLD);

/** Opens the dashboard of the seeded household and returns its id. */
export const signInToApp = async (page: Page, email: string) => {
  await page.goto('/sign-in');
  await signIn(page, email);
  // Clerk asks which household when the member's last one is gone.
  await page.waitForURL(
    ({ pathname }) =>
      pathname === '/dashboard' || pathname.startsWith('/sign-in/tasks/')
  );
  await clerk.loaded({ page });
  const household = await openSeededHousehold(page);
  await page.goto('/dashboard');
  await clerk.loaded({ page });
  return household;
};
