import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { AccessBearerBlocked } from './AccessBearerBlocked';
import { useAccess } from './access-context';
import type { ReactNode } from 'react';

type BearerReadinessBoundaryProps = {
  children: ReactNode;
};

const HouseholdRoutePending = () => (
  <div
    role="status"
    aria-label="Loading"
    className="flex flex-col gap-2"
    aria-busy="true"
  >
    {Array.from({ length: 8 }, (_, i) => (
      <Skeleton key={i} className="h-10 w-full" />
    ))}
  </div>
);

export const BearerReadinessBoundary = ({
  children,
}: BearerReadinessBoundaryProps) => {
  const { access, identityLoaded, isReady, bearerError, retryBearer } =
    useAccess();

  if (bearerError && access.status !== 'signed-out') {
    return <AccessBearerBlocked onRetry={retryBearer} />;
  }

  if (
    !identityLoaded ||
    (access.status === 'signed-in-with-active-household' && !isReady)
  ) {
    return <HouseholdRoutePending />;
  }

  return children;
};
