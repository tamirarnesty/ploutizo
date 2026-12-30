import { clerk } from '@clerk/testing/playwright';
import { expect, test } from '@playwright/test';
import {
  MAX_SHIFT,
  readLayoutShift,
  recordLayoutShifts,
  settlePaint,
} from './layout-shift';
import { EMAIL, HOUSEHOLD, LOCK, SECOND_EMAIL } from './seed';
import {
  householdButton,
  openSeededHousehold,
  signInToApp,
  switchHousehold,
} from './sign-in';
import { PHONE, VIEWPORTS } from './viewports';
import type { Locator, Page } from '@playwright/test';

// Each test signs in for itself, because it switches household.
test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(90_000);

// The longest name Clerk takes for a household.
const LONGEST_NAME = 'W'.repeat(256);

const createHousehold = (page: Page, name: string) =>
  page.evaluate(
    async (value) =>
      (await window.Clerk.createOrganization({ name: value })).id,
    name
  );

/** Leaves the household a test made and waits for the page to load again. */
const returnToSeededHousehold = async (page: Page) => {
  await clerk.loaded({ page });
  await openSeededHousehold(page);
  await expect(householdButton(page, HOUSEHOLD)).toBeVisible();
  await clerk.loaded({ page });
};

const deleteHousehold = async (page: Page, id: string) => {
  // Back first, so the member's next sign-in still has a household.
  await returnToSeededHousehold(page);
  await page.evaluate(async (created) => {
    const organization = await window.Clerk.getOrganization(created);
    await organization.destroy();
  }, id);
};

/** Opens a menu and picks an item with the keyboard alone. */
const pick = async (page: Page, button: Locator, item: Locator) => {
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(item).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('ArrowDown');
    await expect(item).toBeFocused({ timeout: 200 });
  }).toPass();
  await page.keyboard.press('Enter');
};

test(
  'the menus work from the keyboard, and a new name shows at once',
  { lock: LOCK.alan },
  async ({ page }) => {
    await signInToApp(page, SECOND_EMAIL);
    const name = `E2E keyboard ${Date.now()}`;
    const created = await createHousehold(page, name);

    try {
      await page.goto('/accounts');
      await clerk.loaded({ page });
      await pick(
        page,
        householdButton(page, HOUSEHOLD),
        page.getByRole('menuitemradio', { name })
      );
      await expect(householdButton(page, name)).toBeVisible();
      await expect(page).toHaveURL(({ pathname }) => pathname === '/dashboard');
      await clerk.loaded({ page });

      const openScreen = async (
        button: Locator,
        item: string,
        root: string
      ) => {
        await pick(page, button, page.getByRole('menuitem', { name: item }));
        const screen = page.locator(root);
        await expect(screen).toBeVisible();
        await expect
          .poll(() =>
            page.evaluate(() => {
              const focused = document.activeElement;
              return focused?.closest('[role=dialog]')
                ? 'in the screen'
                : focused?.outerHTML.slice(0, 200);
            })
          )
          .toBe('in the screen');
        return screen;
      };
      const closeScreen = async (screen: Locator) => {
        await page.keyboard.press('Escape');
        await expect(screen).toHaveCount(0);
      };

      const profile = await openScreen(
        householdButton(page, name),
        'Manage household',
        '.cl-organizationProfile-root'
      );
      const renamed = `${name} renamed`;
      await profile.getByRole('button', { name: 'Update profile' }).click();
      await profile.getByRole('textbox', { name: 'Name' }).fill(renamed);
      await profile.getByRole('button', { name: 'Save' }).click();
      await expect(profile.getByRole('button', { name: 'Save' })).toHaveCount(
        0
      );
      await closeScreen(profile);
      await expect(householdButton(page, renamed)).toBeVisible({
        timeout: 5000,
      });
      const reloaded = await page.reload();
      expect(await reloaded?.text()).toContain(`>${renamed}</span>`);
      await clerk.loaded({ page });

      await closeScreen(
        await openScreen(
          householdButton(page, renamed),
          'Create household',
          '.cl-createOrganization-root'
        )
      );
      await closeScreen(
        await openScreen(
          page.getByRole('button', { name: 'Account menu' }),
          'Manage account',
          '.cl-userProfile-root'
        )
      );
    } finally {
      await deleteHousehold(page, created);
    }
  }
);

test(
  'a very long household name fits every width',
  { lock: LOCK.alan },
  async ({ page }) => {
    await signInToApp(page, SECOND_EMAIL);
    const created = await createHousehold(page, LONGEST_NAME);

    try {
      await switchHousehold(page, created);
      await expect(householdButton(page, LONGEST_NAME)).toBeVisible();
      await recordLayoutShifts(page);
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.goto('/settings/household');
        await expect(householdButton(page, LONGEST_NAME)).toBeInViewport({
          ratio: 1,
        });
        await expect(
          page.getByRole('button', { name: 'Account menu' })
        ).toBeInViewport({ ratio: 1 });
        await clerk.loaded({ page });
        await settlePaint(page);
        const { total, moved } = await readLayoutShift(page);
        expect
          .soft(total, `layout shift at ${viewport.width}, moved: ${moved}`)
          .toBeLessThanOrEqual(MAX_SHIFT);
      }
    } finally {
      await deleteHousehold(page, created);
    }
  }
);

test.describe('by touch', () => {
  test.use({ hasTouch: true, viewport: PHONE });

  test(
    'an invited member joins a household and opens it',
    { lock: [LOCK.ada, LOCK.alan] },
    async ({ page, browser }) => {
      const owner = await browser.newPage();
      await signInToApp(owner, EMAIL);
      const name = `E2E invitation ${Date.now()}`;
      const created = await createHousehold(owner, name);

      try {
        await owner.evaluate(
          async ({ id, emailAddress }) => {
            const organization = await window.Clerk.getOrganization(id);
            await organization.inviteMember({
              emailAddress,
              role: 'org:member',
            });
          },
          { id: created, emailAddress: SECOND_EMAIL }
        );
        await signInToApp(page, SECOND_EMAIL);

        await householdButton(page, HOUSEHOLD).tap();
        await page.getByRole('menuitem', { name: `Join ${name}` }).tap();
        await page.getByRole('menuitemradio', { name }).tap();

        await expect(householdButton(page, name)).toBeVisible();
        await returnToSeededHousehold(page);
      } finally {
        await deleteHousehold(owner, created);
        await owner.close();
      }
    }
  );
});
