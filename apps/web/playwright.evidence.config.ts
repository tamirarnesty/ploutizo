import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DESKTOP, PHONE } from './e2e/viewports';
import base from './playwright.config';

// Run by scripts/cloud/evidence.sh. Everything here is ignored by git.
const DIR = join(import.meta.dirname, 'evidence');
const recordBefore = process.env.EVIDENCE === 'before';
const compare = !recordBefore && existsSync(join(DIR, 'before'));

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

export default {
  ...base,
  testDir: DIR,
  outputDir: join(DIR, 'results'),
  // Compared with the old code's pictures when there are any. Otherwise saved.
  snapshotPathTemplate: join(
    DIR,
    recordBefore || compare ? 'before' : 'after',
    '{projectName}/{arg}{ext}'
  ),
  updateSnapshots: compare ? ('none' as const) : ('all' as const),
  // Any visible difference counts, including a slight change of colour.
  expect: {
    toHaveScreenshot: { scale: 'device' as const, threshold: 0 },
  },
  // One at a time and in this order: the tests share one household, so what the
  // phone run adds is there in the desktop run, in every run.
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: { ...base.use, screenshot: 'off' as const },
  projects: [
    {
      name: 'phone',
      use: { ...recorded(PHONE), isMobile: true, hasTouch: true },
    },
    { name: 'desktop', use: recorded(DESKTOP) },
  ],
};
