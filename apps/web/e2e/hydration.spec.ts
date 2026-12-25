import { expect } from '@playwright/test';
import { openPage, testEveryPage } from './pages';

// Only the development build of React reports an attribute mismatch.
testEveryPage(async (page, path) => {
  const warnings: string[] = [];
  const collect = (message: string) => {
    if (/hydrat/i.test(message)) {
      warnings.push(message);
    }
  };
  page.on('console', (message) => {
    if (message.type() === 'error') {
      collect(message.text());
    }
  });
  page.on('pageerror', (error) => collect(error.message));

  await openPage(page, path);
  expect(warnings).toEqual([]);
});
