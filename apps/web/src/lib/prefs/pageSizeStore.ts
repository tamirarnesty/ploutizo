import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  PAGE_SIZE_SCOPE_IDS,
  PAGE_SIZE_STORAGE_KEY,
  getDefaultPageSize,
  isAllowedPageSize,
} from './pageSizeConfig';
import type { PageSizeScope } from './pageSizeConfig';

type PageSizeState = {
  pageSizes: Record<PageSizeScope, number>;
  setPageSize: (scope: PageSizeScope, size: number) => void;
};

const buildDefaultPageSizes = (): Record<PageSizeScope, number> => {
  const pageSizes = {} as Record<PageSizeScope, number>;
  for (const scope of PAGE_SIZE_SCOPE_IDS) {
    pageSizes[scope] = getDefaultPageSize(scope);
  }
  return pageSizes;
};

const sanitizePageSizes = (
  persistedState: unknown,
  currentPageSizes: Record<PageSizeScope, number>
): Record<PageSizeScope, number> => {
  if (typeof persistedState !== 'object' || persistedState === null) {
    return currentPageSizes;
  }
  const persistedPageSizes = (persistedState as { pageSizes?: unknown })
    .pageSizes;
  if (typeof persistedPageSizes !== 'object' || persistedPageSizes === null) {
    return currentPageSizes;
  }
  const pageSizes = { ...currentPageSizes };
  for (const scope of PAGE_SIZE_SCOPE_IDS) {
    const size = (persistedPageSizes as Record<string, unknown>)[scope];
    if (typeof size === 'number' && isAllowedPageSize(scope, size)) {
      pageSizes[scope] = size;
    }
  }
  return pageSizes;
};

export const usePageSizeStore = create<PageSizeState>()(
  persist(
    (set, get) => ({
      pageSizes: buildDefaultPageSizes(),
      setPageSize: (scope, size) => {
        if (!isAllowedPageSize(scope, size)) return;
        if (get().pageSizes[scope] === size) return;
        set((state) => ({
          pageSizes: { ...state.pageSizes, [scope]: size },
        }));
      },
    }),
    {
      name: PAGE_SIZE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ pageSizes: state.pageSizes }),
      skipHydration: true,
      merge: (persistedState, currentState) => ({
        ...currentState,
        pageSizes: sanitizePageSizes(persistedState, currentState.pageSizes),
      }),
    }
  )
);

if (typeof window !== 'undefined') {
  void usePageSizeStore.persist.rehydrate();

  window.addEventListener('storage', (event) => {
    if (event.key === PAGE_SIZE_STORAGE_KEY) {
      void usePageSizeStore.persist.rehydrate();
    }
  });
}

export const ensurePageSizeHydrated = async (): Promise<void> => {
  if (typeof window === 'undefined') return;
  await usePageSizeStore.persist.rehydrate();
};
