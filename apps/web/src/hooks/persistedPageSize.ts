import { useCallback, useMemo, useState } from 'react';
import { persistPageSize, usePageSize } from '@/lib/prefs/pageSize';
import type { PageSizeScope } from '@/lib/prefs/pageSize';
import type { PaginationState, Updater } from '@tanstack/react-table';

export const usePersistedPageSize = (scope: PageSizeScope) => {
  const pageSize = usePageSize(scope);
  const [pageIndex, setPageIndex] = useState(0);

  const pagination = useMemo(
    (): PaginationState => ({ pageIndex, pageSize }),
    [pageIndex, pageSize]
  );

  const setPagination = useCallback(
    (updater: Updater<PaginationState>) => {
      const next =
        typeof updater === 'function'
          ? updater({ pageIndex, pageSize })
          : updater;
      if (next.pageSize !== pageSize) {
        persistPageSize(scope, next.pageSize);
      }
      setPageIndex(next.pageIndex);
    },
    [scope, pageIndex, pageSize]
  );

  return { pagination, setPagination };
};

export const useTablePageSize = (scope: PageSizeScope) => {
  const pageSize = usePageSize(scope);

  const setPageSize = useCallback(
    (nextPageSize: number) => {
      persistPageSize(scope, nextPageSize);
    },
    [scope]
  );

  return { pageSize, setPageSize };
};
