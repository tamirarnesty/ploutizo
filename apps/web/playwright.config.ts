import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { DESKTOP, VIEWPORTS } from './e2e/viewports';

// A live session, so it stays out of the report and result folders.
const SESSION_FILE = join(import.meta.dirname, 'e2e/.auth/session.json');

const dateIn = (timeZone?: string) =>
  new Date().toLocaleDateString('en-CA', { timeZone });
// UTC+14 and UTC-12: at any moment one of them is on another date than the server.
const otherDayZone =
  dateIn('Etc/GMT-14') === dateIn() ? 'Etc/GMT+12' : 'Etc/GMT-14';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: 4,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    serviceWorkers: 'block',
    storageState: SESSION_FILE,
    viewport: DESKTOP,
    // Headless Chromium on Linux rounds each letter of a web font to a whole
    // pixel, which moves text in ways no member's browser does.
    launchOptions: { args: ['--font-render-hinting=none'] },
    screenshot: 'only-on-failure',
    // CI publishes a failed run's output, and these would carry the session.
    trace: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'session',
      testMatch: ['sign-in.spec.ts', 'session.spec.ts', 'top-bar.spec.ts'],
      // These sign in as the two seeded members, and tests signed in as the same
      // member never overlap (LOCK in seed.ts). Two workers keep the sign-ins
      // within Clerk's limit per address.
      workers: 2,
    },
    ...VIEWPORTS.map((viewport) => ({
      name: `layout-${viewport.width}`,
      testMatch: 'layout.spec.ts',
      use: { viewport },
    })),
    {
      name: 'layout-failed-save',
      testMatch: ['failed-save.spec.ts', 'diag.spec.ts'],
    },
    {
      name: 'layout-other-day',
      testMatch: ['layout.spec.ts', 'other-day.spec.ts'],
      grep: /\/dashboard/,
      use: { timezoneId: otherDayZone },
    },
    {
      name: 'hydration',
      testMatch: 'hydration.spec.ts',
      // The development server compiles each page the first time it is asked.
      timeout: 90_000,
      expect: { timeout: 60_000 },
    },
  ],
});
