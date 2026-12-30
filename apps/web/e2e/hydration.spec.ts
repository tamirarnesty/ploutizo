import { expect } from '@playwright/test';
import { openPage, readErrors, testEveryPage } from './pages';

// Only the development build of React reports an attribute mismatch.
testEveryPage(async (page, pageCase) => {
  // PROFILE (temporary)
  const start = Date.now();
  const marks: Record<string, number> = {};
  let requests = 0;
  let modules = 0;
  const buckets: Record<string, number> = {};
  page.on('request', (request) => {
    requests++;
    const path = new URL(request.url()).pathname;
    const bucket = path.includes('/.vite/deps/')
      ? 'deps'
      : path.includes('/node_modules/')
        ? `raw:${path
            .split('/node_modules/')
            .pop()!
            .split('/')
            .slice(
              0,
              path.split('/node_modules/').pop()!.startsWith('@') ? 2 : 1
            )
            .join('/')}`
        : path.includes('/packages/')
          ? `pkg:${path.split('/packages/')[1].split('/').slice(0, 3).join('/')}`
          : path.startsWith('/src/')
            ? `src:${path.split('/').slice(2, 4).join('/')}`
            : path.split('/').slice(0, 2).join('/');
    buckets[bucket] = (buckets[bucket] ?? 0) + 1;
    if (
      /^\/(src|@fs|@id|@vite|node_modules|@react-refresh)/.test(
        new URL(request.url()).pathname
      )
    )
      modules++;
  });
  page.on('domcontentloaded', () => (marks.dcl = Date.now() - start));
  page.on('load', () => (marks.load = Date.now() - start));
  void pageCase.content
    .first()
    .waitFor()
    .then(() => (marks.visible = Date.now() - start))
    .catch(() => {});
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
    `PROFILE ${pageCase.path} requests=${requests} modules=${modules} ${JSON.stringify({ ...marks, ...nav })} ${JSON.stringify(
      Object.entries(buckets)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
    )}`
  );
  const errors = await readErrors(page);
  expect(errors.filter((error) => /hydrat/i.test(error))).toEqual([]);
});
