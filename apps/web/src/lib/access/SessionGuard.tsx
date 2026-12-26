import { useAuth } from '@clerk/tanstack-react-start';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  clearAllPendingImportDraftPatchStores,
  clearStoredPendingImportDraftPatches,
} from '@/lib/data-access/imports/pendingImportDraftPatches';
import { endImportDraftReviewRuntime } from '@/lib/data-access/imports/releaseImportDraftReviewRuntime';
import { accessKey } from './access-key';
import { toAccessState } from './access-state';
import { sessionQueryOptions } from './session';
import type { AccessState } from './access-state';
import type { ReactNode } from 'react';

const hasLeft = (drawn: AccessState, live: AccessState) => {
  switch (drawn.status) {
    case 'signed-out':
      return false;
    case 'signed-in-no-household':
      // A household is created on this page, and Clerk's form has a step after that.
      return (
        live.status === 'signed-out' ||
        live.signedInMemberId !== drawn.signedInMemberId
      );
    case 'signed-in-with-active-household':
      return accessKey(live) !== accessKey(drawn);
  }
};

export const SessionGuard = ({ children }: { children: ReactNode }) => {
  const { isLoaded, isSignedIn, userId, orgId } = useAuth();
  const { data: session } = useQuery({
    ...sessionQueryOptions,
    enabled: false,
  });
  const changed =
    isLoaded &&
    session !== undefined &&
    hasLeft(
      session,
      toAccessState({
        isAuthenticated: Boolean(isSignedIn),
        userId,
        orgId,
      })
    );

  // Signing out loads a signed-out page, often before this one sees the change.
  const drawnSignedOut = session?.status === 'signed-out';
  useEffect(() => {
    if (drawnSignedOut) {
      void clearStoredPendingImportDraftPatches();
    }
  }, [drawnSignedOut]);

  useEffect(() => {
    if (!changed) {
      return;
    }
    // A reload drops everything in memory. Unsent draft edits are also in IndexedDB.
    endImportDraftReviewRuntime();
    void clearAllPendingImportDraftPatchStores().finally(() =>
      window.location.reload()
    );
  }, [changed]);

  return changed ? null : children;
};
