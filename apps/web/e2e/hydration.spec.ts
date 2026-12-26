import { expect } from '@playwright/test';
import { openPage, readErrors, testEveryPage } from './pages';

// Only the development build of React reports an attribute mismatch.
testEveryPage(async (page, pageCase) => {
  await openPage(page, pageCase);
  const errors = await readErrors(page);
  expect(errors.filter((error) => /hydrat/i.test(error))).toEqual([]);
});
