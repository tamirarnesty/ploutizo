import { writeFile } from 'node:fs/promises';
import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { chromium, expect } from '@playwright/test';
import { DRAFT_PATH_FILE, SESSION_FILE } from './files';
import type { FullConfig } from '@playwright/test';

// Both come from the cloud-environments seed.
const EMAIL = 'ada+clerk_test@example.com';
const HOUSEHOLD = 'Cloud Env Seed Household';

// Signs in and makes the import draft. This is global setup rather than a setup
// project because the report records the requests the Clerk helpers make, with
// their tokens in the URL, and CI publishes the report.
const signInAndDraft = async (config: FullConfig) => {
  const browser = await chromium.launch();
  const { baseURL } = config.projects[0].use;
  const page = await browser.newPage({ baseURL, serviceWorkers: 'block' });
  // Outside a test nothing times out by itself.
  page.setDefaultTimeout(60_000);
  await clerkSetup({
    publishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY,
    dotenv: false,
  });
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: EMAIL });
  await page.evaluate(async (name) => {
    const memberships = await window.Clerk.user?.getOrganizationMemberships();
    const seeded = memberships?.data.find(
      ({ organization }) => organization.name === name
    );
    if (!seeded) {
      throw new Error(`Not a member of "${name}". Run the seed first.`);
    }
    await window.Clerk.setActive({ organization: seeded.organization.id });
  }, HOUSEHOLD);

  // A draft left by an earlier run is reused, so reruns don't pile them up.
  await page.goto('/import');
  await clerk.loaded({ page });
  const upload = page.getByRole('button', { name: 'Upload' });
  const resume = page.getByRole('button', { name: 'Continue' }).first();
  await expect(upload.or(resume).first()).toBeEnabled({ timeout: 60_000 });
  if (await resume.isVisible()) {
    await resume.click();
  } else {
    await page.locator('#import-file').setInputFiles({
      name: 'e2e.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'date,amount,description,type\n2026-05-02,42.18,Coffee,expense\n'
      ),
    });
    await upload.click();
  }
  await page.waitForURL(/\/import\/[0-9a-f-]{36}$/);
  // Saving the session also creates the folder.
  await page.context().storageState({ path: SESSION_FILE });
  await writeFile(DRAFT_PATH_FILE, new URL(page.url()).pathname);
  // A Clerk request still being intercepted at close is logged with its token.
  await page.context().unrouteAll({ behavior: 'wait' });
  await browser.close();
};

export default signInAndDraft;
