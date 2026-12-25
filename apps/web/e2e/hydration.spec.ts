import { expect } from '@playwright/test';
import { openPage, testEveryPage } from './pages';

// Only the development build of React reports an attribute mismatch.
testEveryPage(async (page, path) => {
  await openPage(page, path);
  const logged = await page.consoleMessages({ filter: 'all' });
  const thrown = await page.pageErrors({ filter: 'all' });
  const messages = [
    ...logged
      .filter((message) => message.type() === 'error')
      .map((message) => message.text()),
    ...thrown.map(({ message }) => message),
  ];
  expect(messages.filter((message) => /hydrat/i.test(message))).toEqual([]);
});
