import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_SIZE_SCOPES, PAGE_SIZE_STORAGE_KEY } from './pageSizeConfig';

const createStorageMock = (): Storage => {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => {
      store.clear();
    },
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
};

const seedPersistedPageSizes = (pageSizes: Record<string, unknown>) => {
  localStorage.setItem(
    PAGE_SIZE_STORAGE_KEY,
    JSON.stringify({ state: { pageSizes }, version: 0 })
  );
};

describe('pageSizeStore', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', createStorageMock());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const loadStore = async () => {
    const mod = await import('./pageSizeStore');
    await mod.ensurePageSizeHydrated();
    return mod;
  };

  it('defaults every scope when storage is empty', async () => {
    const { usePageSizeStore } = await loadStore();
    expect(usePageSizeStore.getState().pageSizes.transactions).toBe(25);
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(10);
    expect(usePageSizeStore.getState().pageSizes['card-balances']).toBe(3);
    expect(usePageSizeStore.getState().pageSizes['import-review']).toBe(25);
  });

  it('ensurePageSizeHydrated loads persisted sizes into the store', async () => {
    seedPersistedPageSizes({ transactions: 50 });
    const { usePageSizeStore } = await loadStore();
    expect(usePageSizeStore.getState().pageSizes.transactions).toBe(50);
  });

  it('falls back to defaults for invalid persisted values', async () => {
    seedPersistedPageSizes({ transactions: 999, accounts: 'not-a-number' });
    const { usePageSizeStore } = await loadStore();
    expect(usePageSizeStore.getState().pageSizes.transactions).toBe(25);
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(10);
  });

  it('rehydrating invalid persisted values resets nondefault sizes to defaults', async () => {
    seedPersistedPageSizes({ accounts: 50 });
    const { ensurePageSizeHydrated, usePageSizeStore } = await loadStore();
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(50);

    seedPersistedPageSizes({ accounts: 999 });
    await ensurePageSizeHydrated();
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(10);
  });

  it('rehydrating with the saved key removed resets nondefault sizes to defaults', async () => {
    seedPersistedPageSizes({ accounts: 50 });
    const { ensurePageSizeHydrated, usePageSizeStore } = await loadStore();
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(50);

    localStorage.removeItem(PAGE_SIZE_STORAGE_KEY);
    await ensurePageSizeHydrated();
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(10);
  });

  it('setPageSize persists under the single page-sizes key', async () => {
    const { usePageSizeStore } = await loadStore();
    usePageSizeStore.getState().setPageSize('transactions', 50);

    expect(usePageSizeStore.getState().pageSizes.transactions).toBe(50);
    const persisted = JSON.parse(
      localStorage.getItem(PAGE_SIZE_STORAGE_KEY) ?? '{}'
    ) as { state: { pageSizes: Record<string, number> } };
    expect(persisted.state.pageSizes.transactions).toBe(50);
    expect(localStorage.getItem('ploutizo:transactions:page-size')).toBeNull();
  });

  it('setPageSize rejects sizes outside the allowed options', async () => {
    const { usePageSizeStore } = await loadStore();
    usePageSizeStore.getState().setPageSize('transactions', 999);

    expect(usePageSizeStore.getState().pageSizes.transactions).toBe(25);
    expect(localStorage.getItem(PAGE_SIZE_STORAGE_KEY)).toBeNull();
  });

  it('cross-tab StorageEvent rehydrates the store', async () => {
    const { usePageSizeStore } = await loadStore();
    expect(usePageSizeStore.getState().pageSizes.accounts).toBe(10);

    seedPersistedPageSizes({ accounts: 50 });
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: PAGE_SIZE_STORAGE_KEY,
        newValue: localStorage.getItem(PAGE_SIZE_STORAGE_KEY),
      })
    );

    await vi.waitFor(() => {
      expect(usePageSizeStore.getState().pageSizes.accounts).toBe(50);
    });
  });

  it('imports and stays usable when localStorage access throws', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      'localStorage'
    );
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage blocked');
      },
    });
    try {
      const { ensurePageSizeHydrated, usePageSizeStore } =
        await import('./pageSizeStore');
      await ensurePageSizeHydrated();
      expect(usePageSizeStore.getState().pageSizes.transactions).toBe(25);

      usePageSizeStore.getState().setPageSize('transactions', 50);
      expect(usePageSizeStore.getState().pageSizes.transactions).toBe(50);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      }
    }
  });

  it('keeps defaults when window is undefined', async () => {
    const originalWindow = globalThis.window;
    // @ts-expect-error — simulate SSR environment
    delete globalThis.window;
    try {
      const { ensurePageSizeHydrated, usePageSizeStore } =
        await import('./pageSizeStore');
      await ensurePageSizeHydrated();
      expect(usePageSizeStore.getState().pageSizes.transactions).toBe(
        PAGE_SIZE_SCOPES.transactions.defaultSize
      );
    } finally {
      globalThis.window = originalWindow;
    }
  });
});
