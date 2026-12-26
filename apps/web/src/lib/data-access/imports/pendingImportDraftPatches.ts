import {
  createObjectStore,
  executeTransaction,
  getAll,
  getByKey,
  openDatabase,
} from '@tanstack/db';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';

/**
 * Durable pending edits for one draft, keyed by row. Each entry holds the
 * coalesced absolute field values waiting for the server plus the prior
 * values of touched fields, so a drain can replay, merge, or fail without
 * consulting session history. Entries survive reloads and crashes.
 */
export interface PendingImportDraftPatch {
  rowId: string;
  patch: UpdateImportDraftRowInput;
  originalValues: Partial<UpdateImportDraftRowInput>;
  rev: string;
  updatedAt: string;
  error: string | null;
}

export interface PendingImportDraftPatchStore {
  /** IndexedDB survives reloads. Memory is page-lifetime only. */
  kind: 'indexeddb' | 'memory';
  list: () => Promise<PendingImportDraftPatch[]>;
  put: (entry: PendingImportDraftPatch) => Promise<void>;
  remove: (rowId: string, rev: string) => Promise<void>;
  clear: () => Promise<void>;
}

const memoryStores = new Map<string, Map<string, PendingImportDraftPatch>>();

const createMemoryStore = (draftId: string): PendingImportDraftPatchStore => {
  let entries = memoryStores.get(draftId);
  if (!entries) {
    entries = new Map();
    memoryStores.set(draftId, entries);
  }
  const store = entries;
  return {
    kind: 'memory',
    list: () => Promise.resolve([...store.values()]),
    put: (entry) => {
      store.set(entry.rowId, entry);
      return Promise.resolve();
    },
    remove: (rowId, rev) => {
      if (store.get(rowId)?.rev === rev) store.delete(rowId);
      return Promise.resolve();
    },
    clear: () => {
      store.clear();
      return Promise.resolve();
    },
  };
};

const DB_PREFIX = 'ploutizo-pending-import:';
const STORE_NAME = 'patches';
const OPEN_TIMEOUT_MS = 2000;

const createIndexedDbStore = async (
  draftId: string
): Promise<PendingImportDraftPatchStore> => {
  const opened = openDatabase(`${DB_PREFIX}${draftId}`, 1, (db) => {
    createObjectStore(db, STORE_NAME, { keyPath: 'rowId' });
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('IndexedDB open timed out')),
      OPEN_TIMEOUT_MS
    );
  });
  const db = await Promise.race([opened, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
  return {
    kind: 'indexeddb',
    list: () =>
      executeTransaction(db, STORE_NAME, 'readonly', (_tx, stores) =>
        getAll<PendingImportDraftPatch>(stores[STORE_NAME])
      ),
    put: (entry) =>
      executeTransaction(db, STORE_NAME, 'readwrite', (_tx, stores) => {
        stores[STORE_NAME].put(entry);
      }).then(() => undefined),
    remove: (rowId, rev) =>
      executeTransaction(db, STORE_NAME, 'readwrite', async (_tx, stores) => {
        const current = await getByKey<PendingImportDraftPatch>(
          stores[STORE_NAME],
          rowId
        );
        if (current?.rev === rev) stores[STORE_NAME].delete(rowId);
      }).then(() => undefined),
    clear: () =>
      executeTransaction(db, STORE_NAME, 'readwrite', (_tx, stores) => {
        stores[STORE_NAME].clear();
      }).then(() => undefined),
  };
};

const storePromises = new Map<string, Promise<PendingImportDraftPatchStore>>();
const openedDraftIds = new Set<string>();

/**
 * One store per draft. IndexedDB when available, in-memory otherwise
 * (private browsing, blocked opens). Both keep entries for the page's
 * lifetime; only IndexedDB survives reloads.
 */
export const getPendingImportDraftPatchStore = (
  draftId: string
): Promise<PendingImportDraftPatchStore> => {
  openedDraftIds.add(draftId);
  const existing = storePromises.get(draftId);
  if (existing) return existing;
  const created = createIndexedDbStore(draftId).catch(() =>
    createMemoryStore(draftId)
  );
  storePromises.set(draftId, created);
  return created;
};

/**
 * Working-set replacement (sign-out or household switch) ends the session
 * that owned these edits. Clear every opened draft's store so field values
 * never sit at rest beyond the session that created them.
 */
export const clearAllPendingImportDraftPatchStores = async () => {
  const draftIds = [...openedDraftIds];
  await Promise.all(
    draftIds.map(async (draftId) => {
      const created = storePromises.get(draftId);
      storePromises.delete(draftId);
      memoryStores.delete(draftId);
      if (!created) return;
      const store = await created.catch(() => undefined);
      await store?.clear().catch(() => undefined);
    })
  );
};

/** Clears every draft's edits this browser holds, whichever page load opened it. */
export const clearStoredPendingImportDraftPatches = async () => {
  const databases = await indexedDB.databases();
  await Promise.all(
    databases.map(async ({ name }) => {
      if (name?.startsWith(DB_PREFIX)) {
        const store = await getPendingImportDraftPatchStore(
          name.slice(DB_PREFIX.length)
        );
        await store.clear();
      }
    })
  );
};

/** Test seam: drop cached store handles so a fresh backend can be chosen. */
export const resetPendingImportDraftPatchStoresForTests = () => {
  storePromises.clear();
  memoryStores.clear();
  openedDraftIds.clear();
};
