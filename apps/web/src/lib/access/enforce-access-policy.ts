import { redirect } from '@tanstack/react-router';
import type { RouterContext } from '@/router';
import { resolveAccessNavigation } from './access-state';
import { sessionQueryOptions } from './session';
import type { AccessPolicy } from './access-state';

export const enforceAccessPolicy = async (
  { queryClient }: Pick<RouterContext, 'queryClient'>,
  policy: AccessPolicy,
  locationHref: string
) => {
  const session = await queryClient
    .query(sessionQueryOptions)
    .catch((error: unknown) => {
      if (import.meta.env.SSR) {
        throw error;
      }
      // The offline shell can't ask who this is. Its sections report that they didn't load.
      return undefined;
    });
  if (!session) {
    return;
  }
  const target = resolveAccessNavigation(session, policy, locationHref);
  if (!target) {
    return;
  }
  if (import.meta.env.SSR) {
    throw redirect(target);
  }
  // The browser's session is the one the page was drawn with, so the server has to answer again.
  throw redirect({ href: locationHref, reloadDocument: true });
};
