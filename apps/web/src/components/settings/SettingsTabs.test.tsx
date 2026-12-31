import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoute } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { Route as CategoriesRoute } from '@/routes/_layout.settings/categories';
import { Route as HouseholdRoute } from '@/routes/_layout.settings/household';
import { Route as MerchantRulesRoute } from '@/routes/_layout.settings/merchant-rules';
import { Route as SettingsRoute } from '@/routes/_layout.settings/route';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import { SettingsTabs } from './SettingsTabs';
import type { AnyRoute } from '@tanstack/react-router';

/** The settings section with the app's own pages and nav data. */
const settingsPages = (layout: AnyRoute) => {
  const settings = createRoute({
    getParentRoute: () => layout,
    path: 'settings',
    staticData: SettingsRoute.options.staticData,
  });
  return [
    settings.addChildren(
      [
        { path: 'categories', page: CategoriesRoute },
        { path: 'merchant-rules', page: MerchantRulesRoute },
        { path: 'household', page: HouseholdRoute },
      ].map(({ path, page }) =>
        createRoute({
          getParentRoute: () => settings,
          path,
          staticData: page.options.staticData,
        })
      )
    ),
  ];
};

const renderTabs = (at: string) =>
  renderWithRouter(<SettingsTabs />, { at, routes: settingsPages });

describe('SettingsTabs', () => {
  it('offers every settings page in order and selects the current one', async () => {
    await renderTabs('/settings/merchant-rules');

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Categories & Tags',
      'Merchant Rules',
      'Household',
    ]);
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(
      'Merchant Rules'
    );
  });

  it('goes to the page a tab names, and selects it', async () => {
    const user = userEvent.setup();
    const { router } = await renderTabs('/settings/categories');

    await user.click(screen.getByRole('tab', { name: 'Household' }));

    await waitFor(() =>
      expect(currentLocation(router).pathname).toBe('/settings/household')
    );
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(
      'Household'
    );
  });
});
