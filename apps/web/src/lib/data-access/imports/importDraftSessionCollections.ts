import { createCollection, localOnlyCollectionOptions } from '@tanstack/db';
import type { MatchTargetFact } from '@ploutizo/types';
import type { ImportDraft, RefundTargetFact } from '@ploutizo/validators';
import { toImportDraftMeta } from './toImportDraftMeta';
import type { ImportDraftMeta } from './toImportDraftMeta';

/**
 * Draft-session collections beside the rows collection. One draft GET fans
 * out into meta plus refund and match facts so evaluation reads DB state
 * instead of the Query cache. Retention subscriptions keep each collection
 * alive until manual release, matching the rows collection lifecycle.
 */

const createMetaCollection = (draftId: string) =>
  createCollection(
    localOnlyCollectionOptions({
      id: `import-draft-meta:${draftId}`,
      getKey: (meta: ImportDraftMeta) => meta.id,
    })
  );

const createRefundFactsCollection = (draftId: string) =>
  createCollection(
    localOnlyCollectionOptions({
      id: `import-draft-refund-facts:${draftId}`,
      getKey: (fact: RefundTargetFact) => fact.id,
    })
  );

const createMatchFactsCollection = (draftId: string) =>
  createCollection(
    localOnlyCollectionOptions({
      id: `import-draft-match-facts:${draftId}`,
      getKey: (fact: MatchTargetFact) => fact.id,
    })
  );

/**
 * Session-only selection per row. `baseMatchedTransactionId` is the durable
 * matched value when the decision was made; a later manual edit changes the
 * durable value, and then the manual value wins over the stored decision.
 */
export interface ImportDraftSelectionEntry {
  id: string;
  selectedForImport: boolean;
  matchedTransactionId: string | null;
  baseMatchedTransactionId: string | null;
}

const createSelectionCollection = (draftId: string) =>
  createCollection(
    localOnlyCollectionOptions({
      id: `import-draft-selection:${draftId}`,
      getKey: (entry: ImportDraftSelectionEntry) => entry.id,
    })
  );

type MetaCollection = ReturnType<typeof createMetaCollection>;
type RefundFactsCollection = ReturnType<typeof createRefundFactsCollection>;
type MatchFactsCollection = ReturnType<typeof createMatchFactsCollection>;
type SelectionCollection = ReturnType<typeof createSelectionCollection>;
type SessionCollection =
  | MetaCollection
  | RefundFactsCollection
  | MatchFactsCollection
  | SelectionCollection;

const metaCollections = new Map<string, MetaCollection>();
const refundFactsCollections = new Map<string, RefundFactsCollection>();
const matchFactsCollections = new Map<string, MatchFactsCollection>();
const selectionCollections = new Map<string, SelectionCollection>();
const retentionSubscriptions = new Map<string, { unsubscribe: () => void }>();

interface SubscribableCollection {
  subscribeChanges: (callback: () => void) => { unsubscribe: () => void };
}

const retainCollection = (key: string, collection: SubscribableCollection) => {
  retentionSubscriptions.set(
    key,
    collection.subscribeChanges(() => undefined)
  );
};

export const getImportDraftMetaCollection = (
  draftId: string
): MetaCollection => {
  const existing = metaCollections.get(draftId);
  if (existing) return existing;
  const collection = createMetaCollection(draftId);
  metaCollections.set(draftId, collection);
  retainCollection(`meta:${draftId}`, collection);
  return collection;
};

export const getImportDraftRefundFactsCollection = (
  draftId: string
): RefundFactsCollection => {
  const existing = refundFactsCollections.get(draftId);
  if (existing) return existing;
  const collection = createRefundFactsCollection(draftId);
  refundFactsCollections.set(draftId, collection);
  retainCollection(`refund-facts:${draftId}`, collection);
  return collection;
};

export const getImportDraftMatchFactsCollection = (
  draftId: string
): MatchFactsCollection => {
  const existing = matchFactsCollections.get(draftId);
  if (existing) return existing;
  const collection = createMatchFactsCollection(draftId);
  matchFactsCollections.set(draftId, collection);
  retainCollection(`match-facts:${draftId}`, collection);
  return collection;
};

export const getImportDraftSelectionCollection = (
  draftId: string
): SelectionCollection => {
  const existing = selectionCollections.get(draftId);
  if (existing) return existing;
  const collection = createSelectionCollection(draftId);
  selectionCollections.set(draftId, collection);
  retainCollection(`selection:${draftId}`, collection);
  return collection;
};

/** Resolve effective selection fields for one durable row against its overlay entry. */
export const resolveEffectiveSelectionFields = (
  row: { selectedForImport: unknown; reviewMatchedTransactionId: unknown },
  entry:
    | {
        selectedForImport: unknown;
        matchedTransactionId: unknown;
        baseMatchedTransactionId: unknown;
      }
    | undefined
): {
  selectedForImport: boolean;
  reviewMatchedTransactionId: string | null;
} => {
  const durableMatched =
    typeof row.reviewMatchedTransactionId === 'string'
      ? row.reviewMatchedTransactionId
      : null;
  if (!entry) {
    return {
      selectedForImport: row.selectedForImport === true,
      reviewMatchedTransactionId: durableMatched,
    };
  }
  return {
    selectedForImport: entry.selectedForImport === true,
    reviewMatchedTransactionId:
      durableMatched === entry.baseMatchedTransactionId
        ? typeof entry.matchedTransactionId === 'string'
          ? entry.matchedTransactionId
          : null
        : durableMatched,
  };
};

export const upsertImportDraftSelectionEntry = (
  draftId: string,
  entry: ImportDraftSelectionEntry
) => {
  const collection = getImportDraftSelectionCollection(draftId);
  if (collection.has(entry.id)) {
    collection.update(entry.id, (draft) => {
      Object.assign(draft, entry);
    });
    return;
  }
  collection.insert(entry);
};

interface UpsertableCollection<T extends { id: string }> {
  has: (key: string) => boolean;
  insert: (row: T) => unknown;
  update: (key: string, callback: (draft: T) => void) => unknown;
}

const upsertRow = <T extends { id: string }>(
  collection: UpsertableCollection<T>,
  row: T
) => {
  if (collection.has(row.id)) {
    collection.update(row.id, (draft) => {
      Object.assign(draft, row);
    });
    return;
  }
  collection.insert(row);
};

const replaceFactSet = <T extends { id: string }>(
  collection: UpsertableCollection<T> & {
    toArray: readonly T[];
    delete: (key: string) => unknown;
  },
  facts: readonly T[]
) => {
  const incomingIds = new Set(facts.map((fact) => fact.id));
  for (const current of collection.toArray) {
    if (!incomingIds.has(current.id)) {
      collection.delete(current.id);
    }
  }
  for (const fact of facts) {
    upsertRow(collection, fact);
  }
};

/** Fan one draft GET response into the meta and facts collections. */
export const applyImportDraftSnapshot = (
  draftId: string,
  draft: ImportDraft
) => {
  upsertRow(getImportDraftMetaCollection(draftId), toImportDraftMeta(draft));
  replaceFactSet(
    getImportDraftRefundFactsCollection(draftId),
    Object.values(draft.refundTargetFacts)
  );
  replaceFactSet(
    getImportDraftMatchFactsCollection(draftId),
    Object.values(draft.matchTargetFacts)
  );
};

/** Merge a PATCH refund-fact delta into the refund facts collection. */
export const mergeImportDraftRefundFacts = (
  draftId: string,
  update: {
    merge?: Record<string, RefundTargetFact>;
    removeIds?: string[];
  }
) => {
  const collection = getImportDraftRefundFactsCollection(draftId);
  for (const id of update.removeIds ?? []) {
    if (collection.has(id)) collection.delete(id);
  }
  for (const fact of Object.values(update.merge ?? {})) {
    upsertRow(collection, fact);
  }
};

export interface ImportDraftEvaluationContext {
  targetAccountId: string;
  existingExpenses: Map<string, RefundTargetFact>;
  existingTransactions: MatchTargetFact[];
  priorRefundsByTarget: Map<string, number>;
}

/** Evaluation inputs from session collections, or null before the first snapshot. */
export const getImportDraftEvaluationContext = (
  draftId: string
): ImportDraftEvaluationContext | null => {
  const meta = getImportDraftMetaCollection(draftId).get(draftId);
  if (!meta?.account.id) return null;
  return {
    targetAccountId: meta.account.id,
    existingExpenses: new Map(
      getImportDraftRefundFactsCollection(draftId).toArray.map((fact) => [
        fact.id,
        fact,
      ])
    ),
    existingTransactions: getImportDraftMatchFactsCollection(draftId).toArray,
    priorRefundsByTarget: new Map(Object.entries(meta.priorRefundsByTarget)),
  };
};

const waitForSubscribersToClear = (collection: SessionCollection) =>
  new Promise<void>((resolve) => {
    if (collection.subscriberCount === 0) {
      resolve();
      return;
    }
    const onSubscribersChange = () => {
      if (collection.subscriberCount > 0) return;
      collection.off('subscribers:change', onSubscribersChange);
      resolve();
    };
    collection.on('subscribers:change', onSubscribersChange);
    if (collection.subscriberCount === 0) {
      collection.off('subscribers:change', onSubscribersChange);
      resolve();
    }
  });

const releaseSessionCollection = async (
  key: string,
  collection: SessionCollection
) => {
  retentionSubscriptions.get(key)?.unsubscribe();
  retentionSubscriptions.delete(key);
  if (collection.subscriberCount > 0) {
    // Mounted subscribers (for example the finalize page's meta live query)
    // unmount only after the caller navigates, and navigation waits on this
    // release. Finish cleanup in the background once they clear instead of
    // blocking the caller forever.
    void (async () => {
      await waitForSubscribersToClear(collection);
      await collection.cleanup();
    })().catch(() => undefined);
    return;
  }
  await collection.cleanup();
};

/** Drop meta, facts, and selection collections for one draft. Rows release stays with the rows registry. */
export const releaseImportDraftSessionCollections = async (draftId: string) => {
  const meta = metaCollections.get(draftId);
  const refundFacts = refundFactsCollections.get(draftId);
  const matchFacts = matchFactsCollections.get(draftId);
  const selection = selectionCollections.get(draftId);
  metaCollections.delete(draftId);
  refundFactsCollections.delete(draftId);
  matchFactsCollections.delete(draftId);
  selectionCollections.delete(draftId);
  await Promise.all([
    meta
      ? releaseSessionCollection(`meta:${draftId}`, meta)
      : Promise.resolve(),
    refundFacts
      ? releaseSessionCollection(`refund-facts:${draftId}`, refundFacts)
      : Promise.resolve(),
    matchFacts
      ? releaseSessionCollection(`match-facts:${draftId}`, matchFacts)
      : Promise.resolve(),
    selection
      ? releaseSessionCollection(`selection:${draftId}`, selection)
      : Promise.resolve(),
  ]);
};

export const endImportDraftSessionCollections = async () => {
  const draftIds = new Set([
    ...metaCollections.keys(),
    ...refundFactsCollections.keys(),
    ...matchFactsCollections.keys(),
    ...selectionCollections.keys(),
  ]);
  await Promise.all([...draftIds].map(releaseImportDraftSessionCollections));
};
