import {
  createObjectStore,
  executeTransaction,
  getAll,
  getByKey,
  openDatabase,
} from '@tanstack/db';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';
import { sessionQueryOptions } from '@/lib/access/session';
import { getQueryClient } from '@/lib/queryClient';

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

const createMemoryStore = (name: string): PendingImportDraftPatchStore => {
  let entries = memoryStores.get(name);
  if (!entries) {
    entries = new Map();
    memoryStores.set(name, entries);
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

const STORE_NAME = 'patches';
const OPEN_TIMEOUT_MS = 2000;

const createIndexedDbStore = async (
  name: string
): Promise<PendingImportDraftPatchStore> => {
  const opened = openDatabase(name, 1, (db) => {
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

/**
 * Names one draft's edits after the member who typed them, so they outlive a
 * sign-out or a household switch and no other member reads or sends them. The
 * offline shell has no member, and no rows to edit either.
 */
export const pendingImportDraftPatchesName = (draftId: string) => {
  const session = getQueryClient().getQueryData(sessionQueryOptions.queryKey);
  const memberId =
    session && session.status !== 'signed-out'
      ? session.signedInMemberId
      : 'nobody';
  return `ploutizo-pending-import:${memberId}:${draftId}`;
};

const storeNamed = (name: string) => {
  const existing = storePromises.get(name);
  if (existing) {
    return existing;
  }
  const created = createIndexedDbStore(name).catch(() =>
    createMemoryStore(name)
  );
  storePromises.set(name, created);
  return created;
};

/**
 * One store per member and draft. IndexedDB when available, in-memory otherwise
 * (private browsing, blocked opens). Both keep entries for the page's
 * lifetime; only IndexedDB survives reloads.
 */
export const getPendingImportDraftPatchStore = (draftId: string) =>
  storeNamed(pendingImportDraftPatchesName(draftId));

const storedDatabaseNames = async () =>
  (await indexedDB.databases()).map(({ name }) => name ?? '');

/** Clears every member's edits to a draft that is discarded or finalized. */
export const clearPendingImportDraftPatches = async (draftId: string) => {
  // Rejects where the browser blocks IndexedDB, and the edits are in memory.
  const stored = await storedDatabaseNames().catch(() => []);
  const names = new Set([...storePromises.keys(), ...stored]);
  await Promise.all(
    [...names]
      .filter((name) => name.endsWith(`:${draftId}`))
      .map(async (name) => (await storeNamed(name)).clear())
  );
};

/** Test seam: drop cached store handles so a fresh backend can be chosen. */
export const resetPendingImportDraftPatchStoresForTests = () => {
  storePromises.clear();
  memoryStores.clear();
};
