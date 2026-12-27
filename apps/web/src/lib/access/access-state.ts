import type { ParsedLocation } from '@tanstack/react-router';

export type AccessState =
  | { status: 'signed-out' }
  | { status: 'signed-in-no-household'; signedInMemberId: string }
  | {
      status: 'signed-in-with-active-household';
      signedInMemberId: string;
      activeHouseholdId: string;
    };

export type AccessPolicy = 'guest' | 'signed-in' | 'active-household';

export type AccessRedirect = '/sign-in/$' | '/onboarding' | '/dashboard';

export type AccessNavigation =
  { to: AccessRedirect; search?: { redirect_url: string } } | { href: string };

export const toAccessState = ({
  isAuthenticated,
  userId,
  orgId,
}: {
  isAuthenticated: boolean;
  userId: string | null | undefined;
  orgId: string | null | undefined;
}): AccessState => {
  if (!isAuthenticated || !userId) {
    return { status: 'signed-out' };
  }
  if (!orgId) {
    return { status: 'signed-in-no-household', signedInMemberId: userId };
  }
  return {
    status: 'signed-in-with-active-household',
    signedInMemberId: userId,
    activeHouseholdId: orgId,
  };
};

export const resolveAccessRedirect = (
  state: AccessState,
  policy: AccessPolicy
): AccessRedirect | null => {
  switch (policy) {
    case 'guest':
      if (state.status === 'signed-out') {
        return null;
      }
      return state.status === 'signed-in-with-active-household'
        ? '/dashboard'
        : '/onboarding';
    case 'signed-in':
      return state.status === 'signed-out' ? '/sign-in/$' : null;
    case 'active-household':
      if (state.status === 'signed-out') {
        return '/sign-in/$';
      }
      return state.status === 'signed-in-with-active-household'
        ? null
        : '/onboarding';
    default: {
      const _exhaustive: never = policy;
      return _exhaustive;
    }
  }
};

const RETURN_PATH_ORIGIN = 'https://ploutizo.invalid';

export const sanitizeReturnPath = (
  value: string | null
): string | undefined => {
  if (!value?.startsWith('/') || value.startsWith('//')) {
    return undefined;
  }
  if (value.includes('\\') || value.includes('://')) {
    return undefined;
  }

  try {
    const url = new URL(value, RETURN_PATH_ORIGIN);
    if (url.origin !== RETURN_PATH_ORIGIN) {
      return undefined;
    }
    if (url.pathname.startsWith('//')) {
      return undefined;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return undefined;
  }
};

/** The page a link asks to go on to, unless it is on another site. */
export const returnPathFrom = (searchStr: string) =>
  sanitizeReturnPath(new URLSearchParams(searchStr).get('redirect_url'));

export const resolveAccessNavigation = (
  state: AccessState,
  policy: AccessPolicy,
  { href, searchStr }: Pick<ParsedLocation, 'href' | 'searchStr'>
): AccessNavigation | null => {
  const to = resolveAccessRedirect(state, policy);
  if (!to) {
    return null;
  }
  if (policy === 'guest') {
    // The page itself sends a member without a household to onboarding. One who
    // has a household skips it, or they would be asked to create a second.
    const returnPath = returnPathFrom(searchStr);
    const isOnboarded =
      to === '/dashboard' && returnPath?.startsWith('/onboarding');
    return returnPath && !isOnboarded ? { href: returnPath } : { to };
  }
  // Clerk reads this name itself on sign-in, keeps it on each step of its
  // forms, and refuses an address on another site.
  return { to, search: { redirect_url: href } };
};
