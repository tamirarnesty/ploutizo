import { expect, test } from '@playwright/test';
import { openPage } from './pages';
import type { Page } from '@playwright/test';

const SHORT_PHONE = { width: 390, height: 700 };

const FORMS = [
  {
    form: 'the transaction form',
    api: /\/api\/transactions\/[^/]+$/,
    path: '/transactions',
    row: 'Loblaws',
    edit: async (page: Page) => {
      await page
        .getByRole('row', { name: /Loblaws/ })
        .first()
        .getByRole('button', { name: 'Transaction actions' })
        .click();
      await page.getByRole('menuitem', { name: 'Edit' }).click();
    },
  },
  {
    form: 'the account form',
    api: /\/api\/accounts\/[^/]+$/,
    path: '/accounts',
    row: 'Joint Chequing',
    edit: (page: Page) =>
      page.getByRole('cell', { name: 'Joint Chequing' }).click(),
  },
];

for (const { form, api, path, row, edit } of FORMS) {
  test(`a failed save in ${form} shows without scrolling on a phone`, async ({
    page,
  }) => {
    await page.setViewportSize(SHORT_PHONE);
    await page.route(api, (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, json: { error: { code: 'UNKNOWN' } } })
        : route.continue()
    );
    await openPage(page, {
      path,
      content: page.getByRole('cell', { name: row }),
    });
    await edit(page);
    const sheet = page.getByRole('dialog');
    const save = sheet.getByRole('button', { name: 'Save changes' });
    await save.click();

    const message = sheet.getByRole('alert');
    await expect(message).toHaveText(/^Couldn't save changes\./);
    await expect(message).toBeInViewport({ ratio: 1 });

    // A long message wraps above the buttons instead of moving them away.
    await message.evaluate((element) => {
      element.textContent = "Couldn't save changes. ".repeat(12);
    });
    await expect(message).toBeInViewport({ ratio: 1 });
    for (const button of await sheet
      .locator('[data-slot=sheet-footer]')
      .getByRole('button')
      .all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
  });
}
