import { SidebarProvider } from '@ploutizo/ui/components/sidebar';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from './TopBar';

const HOME = { id: 'org_home', name: 'Lovelace home', imageUrl: '/home.png' };
const COTTAGE = { id: 'org_cottage', name: 'Cottage', imageUrl: '/cot.png' };

const list = <T,>(data: T[] = []) => ({
  data,
  isLoading: false,
  isError: false,
  hasNextPage: false,
  fetchNext: vi.fn(),
  revalidate: vi.fn(() => Promise.resolve()),
});

const mocks = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  lists: {} as Record<string, unknown>,
  clerk: {
    status: 'ready',
    setActive: vi.fn(),
    openOrganizationProfile: vi.fn(),
    openCreateOrganization: vi.fn(),
    openUserProfile: vi.fn(),
    signOut: vi.fn(),
  },
}));

vi.mock('@clerk/tanstack-react-start', () => ({
  useAuth: () => mocks.auth,
  useClerk: () => mocks.clerk,
  useOrganizationList: () => mocks.lists,
}));
vi.mock('@ploutizo/ui/components/sonner-api', () => ({
  toast: { error: vi.fn() },
}));

const topBar = () => (
  <SidebarProvider>
    <TopBar />
  </SidebarProvider>
);

const openMenu = async (name: string) => {
  const user = userEvent.setup();
  render(topBar());
  await user.click(screen.getByRole('button', { name }));
  await screen.findByRole('menu');
  return user;
};
const openHouseholdMenu = () => openMenu('Household: Lovelace home');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.clerk.setActive.mockResolvedValue(undefined);
  mocks.clerk.status = 'ready';
  mocks.auth = {
    orgId: HOME.id,
    sessionClaims: {
      memberName: 'Ada Lovelace',
      memberImageUrl: '/ada.png',
      householdName: HOME.name,
      householdImageUrl: HOME.imageUrl,
    },
  };
  mocks.lists = {
    isLoaded: true,
    userMemberships: list([{ organization: HOME }, { organization: COTTAGE }]),
    userInvitations: list(),
  };
});

describe('TopBar', () => {
  it('has the household name and both images in the server HTML', () => {
    const html = renderToString(topBar());

    expect(html).toContain('>Lovelace home</span>');
    expect(html).toContain('src="/home.png"');
    expect(html).toContain('src="/ada.png"');
  });

  it('shows no menus to a signed-out visitor', () => {
    mocks.auth = { orgId: null, sessionClaims: null };
    render(topBar());

    expect(screen.queryByRole('button', { name: /^Household/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Account menu' })).toBeNull();
  });

  it('marks the active household and goes to the dashboard of another', async () => {
    const user = await openHouseholdMenu();
    const households = screen.getByRole('group', { name: 'Households' });
    expect(
      within(households).getByRole('menuitemradio', { name: HOME.name })
    ).toBeChecked();

    await user.click(screen.getByRole('menuitemradio', { name: COTTAGE.name }));

    expect(mocks.clerk.setActive).toHaveBeenCalledExactlyOnceWith({
      organization: COTTAGE.id,
      redirectUrl: '/dashboard',
    });
  });

  it('stays put when the active household is picked again', async () => {
    const user = await openHouseholdMenu();
    await user.click(screen.getByRole('menuitemradio', { name: HOME.name }));

    expect(mocks.clerk.setActive).not.toHaveBeenCalled();
  });

  it('says so when switching fails', async () => {
    mocks.clerk.setActive.mockRejectedValue(new Error('offline'));
    const user = await openHouseholdMenu();
    await user.click(screen.getByRole('menuitemradio', { name: COTTAGE.name }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Couldn't switch household. Try again.",
        {
          id: "Couldn't switch household. Try again.",
          action: undefined,
          duration: Infinity,
          closeButton: true,
        }
      )
    );
  });

  it('joins a household from its invitation and lists it', async () => {
    const accept = vi.fn(() => Promise.resolve());
    const userMemberships = list([{ organization: HOME }]);
    const userInvitations = list([
      { id: 'inv', publicOrganizationData: COTTAGE, accept },
    ]);
    mocks.lists = { isLoaded: true, userMemberships, userInvitations };
    const user = await openHouseholdMenu();

    await user.click(screen.getByRole('menuitem', { name: 'Join Cottage' }));

    expect(accept).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(userMemberships.revalidate).toHaveBeenCalledOnce();
      expect(userInvitations.revalidate).toHaveBeenCalledOnce();
    });
  });

  it('says so when joining fails', async () => {
    const accept = vi.fn(() => Promise.reject(new Error('offline')));
    mocks.lists = {
      ...mocks.lists,
      userInvitations: list([
        { id: 'inv', publicOrganizationData: COTTAGE, accept },
      ]),
    };
    const user = await openHouseholdMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Join Cottage' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Couldn't join the household. Try again.",
        {
          id: "Couldn't join the household. Try again.",
          action: undefined,
          duration: Infinity,
          closeButton: true,
        }
      )
    );
  });

  it('loads the failed list again from the keyboard, with the menu open', async () => {
    const failed = { ...list(), isError: true };
    const userInvitations = list();
    mocks.lists = { isLoaded: true, userMemberships: failed, userInvitations };
    const user = userEvent.setup();
    const { rerender } = render(topBar());
    screen.getByRole('button', { name: 'Household: Lovelace home' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load your households. Try again."
    );

    const line = screen.getByRole('menuitem', { name: /Couldn't load/ });
    await user.keyboard('{ArrowDown}');
    if (document.activeElement !== line) await user.keyboard('{ArrowDown}');
    expect(line).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(failed.revalidate).toHaveBeenCalledOnce();
    expect(userInvitations.revalidate).not.toHaveBeenCalled();

    mocks.lists = {
      isLoaded: true,
      userMemberships: { ...failed, isFetching: true },
      userInvitations,
    };
    rerender(topBar());
    const loading = screen.getByRole('menuitem', {
      name: /Loading households/,
    });
    expect(loading).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();

    mocks.lists = {
      isLoaded: true,
      userMemberships: list([
        { organization: HOME },
        { organization: COTTAGE },
      ]),
      userInvitations,
    };
    rerender(topBar());
    expect(
      screen.getByRole('menuitemradio', { name: COTTAGE.name })
    ).toBeVisible();
    expect(screen.getByRole('menu')).toBeVisible();
  });

  it('says to reload the page when Clerk failed to start', async () => {
    mocks.clerk.status = 'error';
    mocks.lists = { ...mocks.lists, isLoaded: false };
    await openHouseholdMenu();

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load your households. Reload the page."
    );
    expect(screen.queryByText(/Try again/)).toBeNull();
    expect(
      screen.getByRole('menuitemradio', { name: HOME.name })
    ).toBeChecked();
  });

  it.each([
    ['is loading', { isLoaded: false }, /Loading households/],
    [
      'failed to load',
      { userMemberships: { ...list(), isError: true } },
      "Couldn't load your households. Try again.",
    ],
  ])('keeps the active household when the list %s', async (_, state, text) => {
    mocks.lists = { ...mocks.lists, ...state };
    await openHouseholdMenu();

    expect(screen.getByRole('menuitem', { name: text })).toBeVisible();
    expect(
      screen.getByRole('menuitemradio', { name: HOME.name })
    ).toBeChecked();
  });

  it.each([
    ['Household: Lovelace home', 'Manage household', 'openOrganizationProfile'],
    ['Household: Lovelace home', 'Create household', 'openCreateOrganization'],
    ['Account menu', 'Manage account', 'openUserProfile'],
    ['Account menu', 'Sign out', 'signOut'],
  ] as const)('%s: %s', async (menu, item, action) => {
    const user = await openMenu(menu);
    await user.click(screen.getByRole('menuitem', { name: item }));

    expect(mocks.clerk[action]).toHaveBeenCalledOnce();
  });
});
