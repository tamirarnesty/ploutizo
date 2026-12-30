import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { chromium, expect } from '@playwright/test';
import { EMAIL } from './seed';
import { openSeededHousehold } from './sign-in';
import type { FullConfig } from '@playwright/test';

const selectedProjects = (argv: string[]) => {
  const names: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--project' && argv[i + 1]) names.push(argv[i + 1]);
    else if (arg.startsWith('--project=')) names.push(arg.slice(10));
  }
  return names;
};

// Global setup rather than a setup project: the report records Clerk helper
// requests, with tokens in the URL, and CI publishes the report.
const signInAndDraft = async (config: FullConfig) => {
  const selected = selectedProjects(process.argv);
  const needsDraft =
    selected.length === 0 ||
    selected.some(
      (name) =>
        name.includes('layout') || name === 'hydration' || name === 'session'
    );

  const t0 = Date.now();
  const browser = await chromium.launch();
  const { baseURL, storageState } = config.projects[0].use;
  const page = await browser.newPage({ baseURL, serviceWorkers: 'block' });
  page.setDefaultTimeout(60_000);
  await clerkSetup();
  await page.goto('/sign-in');
  await clerk.signIn({ page, emailAddress: EMAIL });
  await openSeededHousehold(page);

  if (needsDraft) {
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
    process.env.E2E_DRAFT_PATH = new URL(page.url()).pathname;
  }

  console.log(`PROFILE signed in and drafted ${Date.now() - t0}ms`);
  await page.context().storageState({ path: storageState as string });

  console.log(`PROFILE global setup ${Date.now() - t0}ms`);
  await browser.close();
};

export default signInAndDraft;
