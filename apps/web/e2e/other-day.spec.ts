import { expect, test } from '@playwright/test';
import { openPage } from './pages';

// A server a day off loads another period than the browser asks for.
test('/dashboard fetches no other period after loading', async ({ page }) => {
  const dashboard = {
    path: '/dashboard',
    content: page.getByRole('cell', { name: 'Pizzeria refund' }),
    serverHtml: '<main',
  };
  // The server learns the zone from the first visit, which may fetch again.
  await openPage(page, dashboard);
  const fetchedAgain: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/dashboard/overview')) {
      fetchedAgain.push(request.url());
    }
  });

  await openPage(page, dashboard);

  expect(fetchedAgain).toEqual([]);
});
