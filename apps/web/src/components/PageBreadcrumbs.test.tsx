import { screen } from '@testing-library/react';
import { createRoute } from '@tanstack/react-router';
import { FileUp, Settings, Tags, Wallet } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { renderWithRouter } from '@/test/testRouter';
import { PageBreadcrumbs } from './PageBreadcrumbs';
import type { AnyRoute } from '@tanstack/react-router';

/** Pages shaped like the app's: Import with history and a draft, Accounts, and a settings section. */
const pages = (layout: AnyRoute) => {
  const importRoute = createRoute({
    getParentRoute: () => layout,
    path: 'import',
    staticData: { nav: { label: 'Import', icon: FileUp } },
  });
  const draftRoute = createRoute({
    getParentRoute: () => importRoute,
    path: '$draftId',
  });
  const settingsRoute = createRoute({
    getParentRoute: () => layout,
    path: 'settings',
    staticData: {
      nav: { label: 'Settings', icon: Settings, group: 'settings' },
    },
  });
  return [
    importRoute.addChildren([
      createRoute({ getParentRoute: () => importRoute, path: '/' }),
      createRoute({
        getParentRoute: () => importRoute,
        path: 'history',
        staticData: { nav: { label: 'Import History', icon: FileUp } },
      }),
      draftRoute.addChildren([
        createRoute({ getParentRoute: () => draftRoute, path: 'finalize' }),
      ]),
    ]),
    createRoute({
      getParentRoute: () => layout,
      path: 'accounts',
      staticData: { nav: { label: 'Accounts', icon: Wallet } },
    }),
    settingsRoute.addChildren([
      createRoute({
        getParentRoute: () => settingsRoute,
        path: 'categories',
        staticData: { nav: { label: 'Categories & Tags', icon: Tags } },
      }),
    ]),
  ];
};

const renderAt = (at: string) =>
  renderWithRouter(<PageBreadcrumbs />, { at, routes: pages });

describe('PageBreadcrumbs', () => {
  it('links the labeled ancestors and leaves the page itself to the title', async () => {
    await renderAt('/import/history');

    expect(screen.getByRole('link', { name: 'Import' })).toHaveAttribute(
      'href',
      '/import'
    );
    expect(screen.queryByText('Import History')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('chains through unlabeled pages to the labeled ancestor', async () => {
    await renderAt('/import/draft_1/finalize');

    expect(screen.getByRole('link', { name: 'Import' })).toHaveAttribute(
      'href',
      '/import'
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it.each([
    ['a top-level page', '/accounts'],
    ['the index page of a labeled section', '/import'],
    ['the index page reached with a trailing slash', '/import/'],
    [
      'a settings page, which shows the settings tabs instead',
      '/settings/categories',
    ],
  ])('shows no trail on %s', async (_, at) => {
    await renderAt(at);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
