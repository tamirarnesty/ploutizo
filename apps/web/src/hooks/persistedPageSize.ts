import { useCallback, useMemo, useState } from 'react';
import { usePageSizeStore } from '@/lib/prefs';
import type { PageSizeScope } from '@/lib/prefs';
import type { PaginationState, Updater } from '@tanstack/react-table';

const useStoredPageSize = (scope: PageSizeScope) =>
  usePageSizeStore((state) => state.pageSizes[scope]);

export const usePersistedPageSize = (scope: PageSizeScope) => {
  const pageSize = useStoredPageSize(scope);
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
        usePageSizeStore.getState().setPageSize(scope, next.pageSize);
      }
      setPageIndex(next.pageIndex);
    },
    [scope, pageIndex, pageSize]
  );

  return { pagination, setPagination };
};

export const useTablePageSize = (scope: PageSizeScope) => {
  const pageSize = useStoredPageSize(scope);

  const setPageSize = useCallback(
    (nextPageSize: number) => {
      usePageSizeStore.getState().setPageSize(scope, nextPageSize);
    },
    [scope]
  );

  return { pageSize, setPageSize };
};
