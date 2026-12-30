import { expect } from '@playwright/test';
import { openPage, readErrors, testEveryPage } from './pages';

// Only the development build of React reports an attribute mismatch.
testEveryPage(async (page, pageCase) => {
  // PROFILE (temporary)
  const start = Date.now();
  const marks: Record<string, number> = {};
  let requests = 0;
  let modules = 0;
  page.on('request', (request) => {
    requests++;
    if (
      /^\/(src|@fs|@id|@vite|node_modules|@react-refresh)/.test(
        new URL(request.url()).pathname
      )
    )
      modules++;
  });
  page.on('domcontentloaded', () => (marks.dcl = Date.now() - start));
  page.on('load', () => (marks.load = Date.now() - start));
  await openPage(page, pageCase);
  marks.open = Date.now() - start;
  const nav = await page.evaluate(() => {
    const entry = performance.getEntriesByType(
      'navigation'
    )[0] as PerformanceNavigationTiming;
    return {
      ttfb: Math.round(entry.responseStart),
      dcl: Math.round(entry.domContentLoadedEventEnd),
    };
  });
  console.log(
    `PROFILE ${pageCase.path} requests=${requests} modules=${modules} ${JSON.stringify({ ...marks, ...nav })}`
  );
  const errors = await readErrors(page);
  expect(errors.filter((error) => /hydrat/i.test(error))).toEqual([]);
});
