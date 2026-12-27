import { redirect } from '@tanstack/react-router';
import type { RouterContext } from '@/router';
import { resolveAccessNavigation } from './access-state';
import { sessionQueryOptions } from './session';
import type { ParsedLocation } from '@tanstack/react-router';
import type { AccessPolicy } from './access-state';

export const enforceAccessPolicy = async (
  { queryClient }: Pick<RouterContext, 'queryClient'>,
  policy: AccessPolicy,
  {
    href,
    searchStr,
    state,
  }: Pick<ParsedLocation, 'href' | 'searchStr' | 'state'>
) => {
  const session = await queryClient.query(sessionQueryOptions);
  if (!session) {
    // The page the offline shell stands in for has just failed to load, so
    // loading it again here could go round for as long as the server is away.
    if (navigator.onLine && !state.offlineReturn) {
      throw redirect({ href, reloadDocument: true });
    }
    return;
  }
  const target = resolveAccessNavigation(session, policy, { href, searchStr });
  if (!target) {
    return;
  }
  if (import.meta.env.SSR) {
    if ('href' in target) {
      throw redirect({ href: target.href });
    }
    throw redirect(target);
  }
  // The browser's session is the one the page was drawn with, so the server has to answer again.
  throw redirect({ href, reloadDocument: true });
};
