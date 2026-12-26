import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// A live session, so it stays out of the report and result folders.
const SESSION_FILE = join(import.meta.dirname, 'e2e/.auth/session.json');

const DESKTOP = { width: 1440, height: 900 };
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  DESKTOP,
  { width: 2560, height: 1440 },
];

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
    screenshot: 'only-on-failure',
    // CI publishes a failed run's output, and these would carry the session.
    trace: 'off',
    video: 'off',
  },
  projects: [
    ...VIEWPORTS.map((viewport) => ({
      name: `layout-${viewport.width}`,
      testMatch: 'layout.spec.ts',
      use: { viewport },
    })),
    {
      name: 'layout-other-day',
      testMatch: ['layout.spec.ts', 'other-day.spec.ts'],
      grep: /\/dashboard/,
      use: { timezoneId: otherDayZone },
    },
    { name: 'sign-in', testMatch: 'sign-in.spec.ts' },
    { name: 'session', testMatch: 'session.spec.ts' },
    {
      name: 'hydration',
      testMatch: 'hydration.spec.ts',
      // The development server compiles each page the first time it is asked.
      timeout: 90_000,
      expect: { timeout: 60_000 },
    },
  ],
});
