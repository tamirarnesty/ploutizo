import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionGuard } from './SessionGuard';
import { sessionQueryOptions } from './session';
import type { AccessState } from './access-state';

const clerk = vi.hoisted(() => ({
  auth: {} as {
    isLoaded: boolean;
    isSignedIn?: boolean;
    userId?: string;
    orgId?: string | null;
  },
}));

vi.mock('@clerk/tanstack-react-start', () => ({
  useAuth: () => clerk.auth,
}));
vi.mock('./resolve.server', () => ({ getRequestSession: vi.fn() }));

const household: AccessState = {
  status: 'signed-in-with-active-household',
  signedInMemberId: 'ada',
  activeHouseholdId: 'home',
};
const noHousehold: AccessState = {
  status: 'signed-in-no-household',
  signedInMemberId: 'ada',
};
const live = (userId: string, orgId: string | null) => ({
  isLoaded: true,
  isSignedIn: true,
  userId,
  orgId,
});

const renderPage = (drawn: AccessState, auth: typeof clerk.auth) => {
  clerk.auth = auth;
  const queryClient = new QueryClient();
  queryClient.setQueryData(sessionQueryOptions.queryKey, drawn);
  render(
    <QueryClientProvider client={queryClient}>
      <SessionGuard>The page</SessionGuard>
    </QueryClientProvider>
  );
};

const reload = vi.fn();

beforeEach(() => {
  reload.mockReset();
  // jsdom can't load a page.
  vi.stubGlobal('location', { reload });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SessionGuard', () => {
  it.each([
    ['another member of the household', household, live('alan', 'home')],
    ['another household', household, live('ada', 'cottage')],
    ['no household', household, live('ada', null)],
    ['a signed-out visitor', household, { isLoaded: true, isSignedIn: false }],
    ['another member, before any household', noHousehold, live('alan', null)],
  ])('stops drawing the page for %s', (_, drawn, auth) => {
    renderPage(drawn, auth);

    expect(screen.queryByText('The page')).toBeNull();
  });

  it('reloads a focused tab at once', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);

    renderPage(household, live('ada', 'cottage'));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('blanks a background tab at once and reloads it when it gets focus', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);

    renderPage(household, live('ada', 'cottage'));

    expect(screen.queryByText('The page')).toBeNull();
    expect(reload).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('focus'));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the same member and household', household, live('ada', 'home')],
    ['a member creating their household', noHousehold, live('ada', 'home')],
    ['Clerk still loading', household, { isLoaded: false }],
  ])('keeps drawing the page for %s', (_, drawn, auth) => {
    renderPage(drawn, auth);

    expect(screen.getByText('The page')).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });
});
