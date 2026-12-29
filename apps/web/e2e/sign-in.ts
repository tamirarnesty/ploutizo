import { clerk } from '@clerk/testing/playwright';
import { expect } from '@playwright/test';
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

// The address changes first, and then the page loads in full for the new
// session. That load can cancel a visit made before it.
export const waitForSignedInPage = (page: Page) =>
  expect(page.getByRole('main').first()).toBeVisible();

export const householdButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `Household: ${name}`, exact: true });

/**
 * Makes a household active. A page drawn for another household then loads
 * again, so the caller waits for something only the new page shows.
 */
export const switchHousehold = async (page: Page, id: string) => {
  // That load can start before Clerk's promise settles, and would cut off an
  // evaluate that waited for it.
  await page.evaluate((organization) => {
    void window.Clerk.setActive({ organization });
  }, id);
  await page.waitForFunction(
    // Clerk is missing while the page loads again.
    (organization) =>
      'Clerk' in window && window.Clerk.organization?.id === organization,
    id
  );
};

/** Makes the seeded household active on a signed-in page and returns its id. */
export const openSeededHousehold = async (page: Page) => {
  const id = await page.evaluate(async (name) => {
    const memberships = await window.Clerk.user?.getOrganizationMemberships();
    const seeded = memberships?.data.find(
      ({ organization }) => organization.name === name
    );
    if (!seeded) {
      throw new Error(`Not a member of "${name}". Run the seed first.`);
    }
    return seeded.organization.id;
  }, HOUSEHOLD);
  await switchHousehold(page, id);
  return id;
};

/** Opens the dashboard of the seeded household and returns its id. */
export const signInToApp = async (page: Page, email: string) => {
  await page.goto('/sign-in');
  await signIn(page, email);
  // Clerk asks which household when the member's last one is gone.
  await page.waitForURL(
    ({ pathname }) =>
      pathname === '/dashboard' || pathname.startsWith('/sign-in/tasks/')
  );
  const asksForHousehold = new URL(page.url()).pathname !== '/dashboard';
  if (!asksForHousehold) {
    await waitForSignedInPage(page);
  }
  await clerk.loaded({ page });
  const household = await openSeededHousehold(page);
  if (asksForHousehold) {
    await page.goto('/dashboard');
  }
  await expect(householdButton(page, HOUSEHOLD)).toBeVisible();
  await clerk.loaded({ page });
  return household;
};
