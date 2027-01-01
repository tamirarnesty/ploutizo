import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { DESKTOP, PHONE } from './e2e/viewports';
import base from './playwright.config';

// Run by scripts/cloud/evidence.sh, which sets EVIDENCE:
// - before: save the old code's pictures
// - compare: compare with them
// - after: save pictures, with nothing to compare
const mode = process.env.EVIDENCE;
// Git ignores the folder.
const DIR = join(import.meta.dirname, 'evidence');

const recorded = (viewport: typeof PHONE) => ({
  viewport,
  deviceScaleFactor: 2,
  video: {
    mode: 'on' as const,
    // By default a video is scaled down to fit 800x800.
    size: viewport,
    show: { actions: { fontSize: 12 } },
  },
});

export default defineConfig({
  // Spread, because passing it as an argument would add its projects too.
  ...base,
  testDir: DIR,
  outputDir: join(DIR, 'results'),
  snapshotPathTemplate: join(
    DIR,
    mode === 'after' ? 'after' : 'before',
    '{projectName}/{testFileName}/{testName}/{arg}{ext}'
  ),
  // "missing" still takes a picture of a screen the old code didn't have.
  updateSnapshots: mode === 'compare' ? 'missing' : 'all',
  // Any visible difference counts, including a slight change of colour.
  expect: { toHaveScreenshot: { scale: 'device', threshold: 0 } },
  // One at a time and in this order: the tests share one household, so what the
  // phone run adds is there in the desktop run, in every run.
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: { ...base.use, screenshot: 'off' },
  projects: [
    {
      name: 'phone',
      use: { ...recorded(PHONE), isMobile: true, hasTouch: true },
    },
    { name: 'desktop', use: recorded(DESKTOP) },
  ],
});
