import { expect, test } from '@playwright/test';
import { openPage } from './pages';

// A server a day off loads another period than the browser asks for.
test('/dashboard fetches no other period after loading', async ({ page }) => {
  // The server learns the zone from the first visit.
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  const fetchedAgain: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/dashboard/overview')) {
      fetchedAgain.push(request.url());
    }
  });

  await openPage(page, {
    path: '/dashboard',
    content: page.getByRole('cell', { name: 'Pizzeria refund' }),
  });

  expect(fetchedAgain).toEqual([]);
});
