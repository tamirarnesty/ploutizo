import { clerk } from '@clerk/testing/playwright';
import { expect, test } from '@playwright/test';
import { EMAIL, SECOND_EMAIL } from './seed';
import { openSeededHousehold, signIn } from './sign-in';
import type { Page, Request } from '@playwright/test';

// Each test signs in for itself. Signing out or switching household would
// otherwise change the session the other tests share.
test.use({ storageState: { cookies: [], origins: [] } });

/** Opens the dashboard of the seeded household and returns its id. */
const signInToApp = async (page: Page, email: string) => {
  await page.goto('/sign-in');
  await signIn(page, email);
  // Clerk asks which household when the member's last one is gone.
  await page.waitForURL(
    ({ pathname }) =>
      pathname === '/dashboard' || pathname.startsWith('/sign-in/tasks/')
  );
  await clerk.loaded({ page });
  const household = await openSeededHousehold(page);
  await page.goto('/dashboard');
  await clerk.loaded({ page });
  return household;
};

const openUserMenuAndSignOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.locator('.cl-userButtonPopoverActionButton__signOut').click();
};

/** Leaves an edit in the browser, as an earlier load of a draft would have. */
const storeDraftEdit = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ploutizo-pending-import:earlier-load');
        open.onupgradeneeded = () => {
          open.result.createObjectStore('patches', { keyPath: 'rowId' });
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const write = open.result.transaction('patches', 'readwrite');
          write.objectStore('patches').put({ rowId: 'row' });
          write.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      })
  );

const tokenHousehold = async (request: Request) => {
  const token = (await request.allHeaders()).authorization.split('.')[1];
  const claims = JSON.parse(Buffer.from(token, 'base64url').toString());
  return claims.o.id as string;
};

/** How many draft edits the browser still holds. */
const storedDraftEdits = (page: Page) =>
  page.evaluate(async () => {
    let count = 0;
    for (const { name } of await indexedDB.databases()) {
      if (!name?.startsWith('ploutizo-pending-import:')) {
        continue;
      }
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      count += await new Promise<number>((resolve) => {
        const request = db
          .transaction('patches')
          .objectStore('patches')
          .count();
        request.onsuccess = () => resolve(request.result);
      });
      db.close();
    }
    return count;
  });

test('a write sent as the household switches lands in the household on screen', async ({
  page,
}) => {
  const drawn = await signInToApp(page, SECOND_EMAIL);
  await page.goto('/settings/categories');
  await clerk.loaded({ page });
  const other = await page.evaluate(async () => {
    const created = await window.Clerk.createOrganization({
      name: 'E2E switch target',
    });
    return created.id;
  });
  const name = `E2E ${Date.now()}`;

  try {
    await storeDraftEdit(page);
    expect(await storedDraftEdits(page)).toBe(1);
    await page.getByRole('button', { name: 'Add category' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill(name);
    // Cancelling the reload keeps this page alive while its write finishes.
    let reloads = 0;
    await page.route('**/settings/categories', (route) => {
      reloads += 1;
      return route.abort('aborted');
    });
    const written = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/categories') &&
        response.request().method() === 'POST'
    );

    // Saves from a Clerk listener: the switch has happened and the page has
    // not drawn it yet.
    await page.evaluate(async (target) => {
      const form =
        document.querySelector<HTMLFormElement>('[role=dialog] form')!;
      let saved = false;
      window.Clerk.addListener(({ organization }) => {
        if (!saved && organization?.id === target) {
          saved = true;
          form.requestSubmit();
        }
      });
      await window.Clerk.setActive({ organization: target });
    }, other);

    const response = await written;
    expect(response.status()).toBe(201);
    expect(await tokenHousehold(response.request())).toBe(drawn);
    await expect.poll(() => reloads, 'the page reloads itself').toBe(1);
    await expect(page.locator('main'), 'nothing stays drawn').toHaveCount(0);
    expect(await storedDraftEdits(page), 'draft edits stay').toBe(1);
  } finally {
    await page.evaluate(
      async ({ household, category, created }) => {
        const token = await window.Clerk.session!.getToken({
          organizationId: household,
        });
        const api = (path: string, method = 'GET') =>
          // eslint-disable-next-line no-restricted-syntax -- the test cleans up from outside the app
          fetch(`http://localhost:8080/api/categories${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}` },
          }).then((r) => r.json());
        const { data } = await api('');
        for (const { id, name: found } of data) {
          if (found === category) {
            await api(`/${id}/archive`, 'DELETE');
          }
        }
        // Back first, so the member's next sign-in still has a household.
        await window.Clerk.setActive({ organization: household });
        const organization = await window.Clerk.getOrganization(created);
        await organization.destroy();
      },
      { household: drawn, category: name, created: other }
    );
  }
});

test('an unsaved draft edit waits for the member who typed it', async ({
  page,
}) => {
  // Three sign-ins, one after the other.
  test.setTimeout(90_000);
  // Saving fails, so each edit stays in the browser and the draft is untouched.
  await page.route('**/api/imports/drafts/*/rows', (route) =>
    route.abort('connectionfailed')
  );
  const openDraft = async (email: string) => {
    await signInToApp(page, email);
    await page.goto(process.env.E2E_DRAFT_PATH!);
  };
  const nextSave = async () => {
    const request = await page.waitForRequest('**/api/imports/drafts/*/rows');
    return request.postDataJSON().rows as unknown;
  };
  const signOut = async () => {
    await openUserMenuAndSignOut(page);
    // Only the signed-out page draws the form. The address changes before it loads.
    await expect(page.locator('.cl-formButtonPrimary')).toBeVisible();
  };
  const description = page
    .getByRole('textbox', { name: /^Description for / })
    .first();
  const id = expect.any(String);

  await openDraft(EMAIL);
  const imported = await description.inputValue();
  await description.fill('Edited by Ada');
  await description.blur();
  await expect.poll(() => storedDraftEdits(page)).toBe(1);
  await signOut();

  await openDraft(SECOND_EMAIL);
  const alansSave = nextSave();
  const amount = page.getByRole('textbox', { name: /^Amount for / }).first();
  await amount.fill('50.00');
  await amount.blur();
  expect(await alansSave).toEqual([{ id, reviewAmount: 5000 }]);
  await expect(description).toHaveValue(imported);
  await signOut();

  const adasSave = nextSave();
  await openDraft(EMAIL);
  await expect(description).toHaveValue('Edited by Ada');
  expect(await adasSave).toEqual([{ id, reviewDescription: 'Edited by Ada' }]);

  // Discarding ends the draft for both. The seeded draft itself is kept.
  await expect.poll(() => storedDraftEdits(page)).toBe(2);
  await page.route('**/api/imports/drafts/*', (route) =>
    route.request().method() === 'DELETE'
      ? route.fulfill({
          status: 204,
          headers: { 'access-control-allow-origin': '*' },
        })
      : route.fallback()
  );
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('button', { name: 'Discard draft' }).click();
  await expect.poll(() => storedDraftEdits(page)).toBe(0);
});

test('signing out in another tab takes the household off this one', async ({
  page,
  context,
}) => {
  await signInToApp(page, EMAIL);
  await page.goto('/accounts');
  const account = page.getByRole('cell', { name: 'Joint Chequing' });
  await expect(account).toBeVisible();
  const other = await context.newPage();
  await other.goto('/accounts');
  await clerk.loaded({ page: other });

  await openUserMenuAndSignOut(other);

  await expect(page).toHaveURL(({ pathname }) => pathname === '/sign-in');
  await expect(account).toHaveCount(0);
});
