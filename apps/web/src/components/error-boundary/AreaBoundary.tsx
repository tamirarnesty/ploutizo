import { Suspense, useCallback } from 'react';
import { CatchBoundary } from '@tanstack/react-router';
import { cn } from '@ploutizo/ui/lib/utils';
import { AreaError } from './AreaError';
import type { ReactNode } from 'react';
import type { ErrorComponentProps } from '@tanstack/react-router';

type AreaBoundaryProps = {
  /** Lowercase noun phrase for the area, e.g. "card balances". */
  label: string;
  /** The error's size and place, matching what it stands in for. */
  className?: string;
  /** A failed area draws again when this changes. Pass data that controls outside the area can change. */
  resetKey?: unknown;
  children: ReactNode;
};

/** Contains an unexpected error to one area of a page, with a retry for that area alone. */
export const AreaBoundary = ({
  label,
  className,
  resetKey,
  children,
}: AreaBoundaryProps) => {
  const errorComponent = useCallback(
    ({ reset }: ErrorComponentProps) => (
      <AreaError
        label={label}
        className={cn('border', className)}
        onRetry={reset}
      />
    ),
    [label, className]
  );

  return (
    // Error boundaries don't run on the server. There, Suspense leaves out only
    // this area, and the browser draws it.
    <Suspense fallback={null}>
      <CatchBoundary
        getResetKey={() => resetKey}
        errorComponent={errorComponent}
      >
        {children}
      </CatchBoundary>
    </Suspense>
  );
};
