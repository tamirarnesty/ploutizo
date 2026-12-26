import { useAuth } from '@clerk/tanstack-react-start';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { releaseAllReviewPersistence } from '@/lib/data-access/imports/reviewPersistence';
import { sessionQueryOptions } from './session';
import type { AccessState } from './access-state';
import type { ReactNode } from 'react';

const hasLeft = (
  drawn: AccessState,
  userId: string | null | undefined,
  orgId: string | null | undefined
) => {
  if (drawn.status === 'signed-out') {
    return false;
  }
  if (userId !== drawn.signedInMemberId) {
    return true;
  }
  // A page with no household stays when one appears: the household is created
  // there, and Clerk's form has a step after that.
  return (
    drawn.status === 'signed-in-with-active-household' &&
    orgId !== drawn.activeHouseholdId
  );
};

export const SessionGuard = ({ children }: { children: ReactNode }) => {
  const { isLoaded, userId, orgId } = useAuth();
  const { data: session } = useQuery({
    ...sessionQueryOptions,
    enabled: false,
  });
  const changed =
    isLoaded && session !== undefined && hasLeft(session, userId, orgId);

  useEffect(() => {
    if (!changed) {
      return;
    }
    // A scheduled save can still fire until the reload.
    releaseAllReviewPersistence();
    window.location.reload();
  }, [changed]);

  return changed ? null : children;
};
