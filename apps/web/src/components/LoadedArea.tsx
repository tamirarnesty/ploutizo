import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import { LoadError } from './LoadError';
import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

interface LoadedAreaProps<T> {
  /** The area as it reads mid-sentence, such as "merchant rules". */
  label: string;
  query: UseQueryResult<T>;
  loading: ReactNode;
  /** Draws the area. Only called once there is data. */
  children: (data: T) => ReactNode;
}

/** One area of a page that waits for a query: its loading, failed and loaded states. */
export const LoadedArea = <T,>({
  label,
  query,
  loading,
  children,
}: LoadedAreaProps<T>) => {
  if (hasLoadFailed(query)) {
    return (
      <LoadError
        label={label}
        isRetrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.data === undefined) return loading;
  return children(query.data);
};
