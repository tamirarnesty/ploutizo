// check-layout.mjs: loads every main page of the production build at four sizes
// and fails on layout shift, a React error, or a page the server left blank.
// Needs `scripts/cloud/start.sh prod` running. Uses the cloud image's Playwright.
import { createRequire } from 'node:module';
import { SEED_LOGIN } from '../../apps/api/scripts/seed-login.ts';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = 'http://localhost:3000';
const SIZES = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1440, height: 900 },
  { width: 2560, height: 1440 },
];
const PAGES = [
  '/onboarding',
  '/dashboard',
  '/transactions',
  '/accounts',
  '/import',
  '/import/history',
  '/settings/categories',
  '/settings/household',
  '/settings/merchant-rules',
];
const SIGNED_OUT_PAGES = ['/sign-in', '/sign-up'];
// These sit outside the app shell and show only a Clerk form, which Clerk draws
// in the browser.
const CLERK_PAGES = ['/onboarding', ...SIGNED_OUT_PAGES];
// A zone where it is already, or still, another day than on the UTC server, so
// the dashboard loads its period again in the browser.
const OTHER_DAY_ZONE =
  new Date().getUTCHours() < 10 ? 'Pacific/Honolulu' : 'Pacific/Kiritimati';
const SETTLE_MS = 1000;
// Geist can still arrive after the first paint on a cold load and move the
// wordmark 5px (0.0001). Anything larger is a page moving.
const MAX_SHIFT = 0.0005;

const recordShifts = () => {
  window.shifts = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.shifts.push({
        value: entry.value,
        moved: entry.sources
          .map(({ node }) => (node?.textContent ?? '').trim().slice(0, 40))
          .join(' / '),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
};

const signIn = async (browser) => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${BASE}/sign-in`);
  await page.fill('input[name=identifier]', SEED_LOGIN.email);
  await page.click('.cl-formButtonPrimary');
  await page.fill('input[name=password]:visible', SEED_LOGIN.password);
  await page.click('.cl-formButtonPrimary');
  await page.waitForURL('**/factor-two');
  await page.click('input[autocomplete=one-time-code]');
  await page.keyboard.type(SEED_LOGIN.code, { delay: 50 });
  await page.waitForURL('**/dashboard**');
  await page.goto(`${BASE}/import`);
  await page.waitForLoadState('networkidle');
  const draft = await page
    .locator('main a[href^="/import/"]:not([href="/import/history"])')
    .first()
    .getAttribute('href', { timeout: 1000 })
    .catch(() => null);
  const storageState = await context.storageState();
  await context.close();
  return { storageState, draft };
};

const checkPage = async (context, path) => {
  const problems = [];
  const page = await context.newPage();
  await page.addInitScript(recordShifts);
  page.on('pageerror', (error) => problems.push(error.message.slice(0, 120)));

  const response = await page.goto(BASE + path);
  if (
    !CLERK_PAGES.includes(path) &&
    !(await response.text()).includes('<main')
  ) {
    problems.push('the server sent no page content');
  }
  await page.waitForFunction(
    () =>
      document.querySelector('main, .cl-formButtonPrimary') &&
      !document.querySelector(
        'main [data-slot=skeleton], main [aria-busy=true]'
      )
  );
  await page.waitForTimeout(SETTLE_MS);

  const shifts = await page.evaluate(() => window.shifts);
  const total = shifts.reduce((sum, { value }) => sum + value, 0);
  if (total > MAX_SHIFT) {
    const moved = shifts.map((shift) => shift.moved).join(' / ');
    problems.push(`layout shift ${total.toFixed(4)}: ${moved}`);
  }
  await page.close();
  return problems;
};

const browser = await chromium.launch();
const { storageState, draft } = await signIn(browser);
if (!draft) {
  console.log('no import draft in this household: review not checked');
}
const paths = draft ? [...PAGES, draft] : PAGES;

const runs = SIZES.flatMap((viewport) => [
  { viewport, storageState, paths },
  {
    viewport,
    storageState,
    paths: ['/dashboard'],
    timezoneId: OTHER_DAY_ZONE,
  },
  { viewport, paths: SIGNED_OUT_PAGES },
]);
const results = await Promise.all(
  runs.map(async ({ viewport, storageState, paths, timezoneId }) => {
    const context = await browser.newContext({
      viewport,
      storageState,
      timezoneId,
      serviceWorkers: 'block',
    });
    const where = [viewport.width, timezoneId].filter(Boolean).join(' in ');
    const lines = [];
    for (const path of paths) {
      const problems = await checkPage(context, path);
      lines.push(...problems.map((p) => `${path} at ${where}: ${p}`));
    }
    return lines;
  })
);
await browser.close();

const failures = results.flat();
for (const line of failures) console.log(`FAIL ${line}`);
console.log(
  `${paths.length + SIGNED_OUT_PAGES.length} pages at ${SIZES.length} sizes, plus the dashboard in ${OTHER_DAY_ZONE}: ${failures.length} problems`
);
process.exit(failures.length ? 1 : 0);
