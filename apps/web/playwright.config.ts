import { defineConfig } from '@playwright/test';
import { SESSION_FILE } from './e2e/files';

process.loadEnvFile(new URL('.env', import.meta.url));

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

const layout = { testMatch: 'layout.spec.ts' };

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
    screenshot: 'only-on-failure',
    // CI publishes a failed run's output, and these would carry the session.
    trace: 'off',
    video: 'off',
  },
  projects: [
    ...VIEWPORTS.map((viewport) => ({
      ...layout,
      name: `layout-${viewport.width}`,
      use: { viewport, storageState: SESSION_FILE },
    })),
    {
      ...layout,
      name: 'layout-other-day',
      grep: /\/dashboard/,
      use: {
        viewport: DESKTOP,
        storageState: SESSION_FILE,
        timezoneId: otherDayZone,
      },
    },
    {
      name: 'hydration',
      testMatch: 'hydration.spec.ts',
      // The development server compiles each page the first time it is asked.
      timeout: 90_000,
      expect: { timeout: 60_000 },
      use: { viewport: DESKTOP, storageState: SESSION_FILE },
    },
  ],
});
