import { createCollection } from '@tanstack/react-db';
import { queryCollectionOptions } from '@tanstack/query-db-collection';
import { importReviewRowSchema } from '@ploutizo/validators';
import type { ImportReviewRow } from '@ploutizo/types';
import { getQueryClient, shouldRetryApiRequest } from '@/lib/queryClient';
import { importDraftQueryKey } from './queryKeys';
import { importDraftClientQueryPolicy } from './importDraftClientQueryPolicy';
import {
  applyImportDraftSnapshot,
  getImportDraftSelectionCollection,
  releaseImportDraftSessionCollections,
  resolveEffectiveSelectionFields,
  waitForCollectionSubscribersToClear,
} from './importDraftSessionCollections';
import { getImportDraftReviewRuntime } from './importDraftReviewRuntime';
import { mergeImportReviewEvaluation } from './importReviewEvaluations';
import { isImportRowSelectedForImport } from './importReviewSelection';
import { fetchImportDraft } from './fetchImportDraft';
import type { VirtualRowProps } from '@tanstack/db';

const createImportDraftRowsCollection = (draftId: string) =>
  createCollection(
    queryCollectionOptions({
      id: `import-draft-rows:${draftId}`,
      queryKey: importDraftQueryKey(draftId),
      // One GET feeds rows here and meta plus facts into session collections.
      queryFn: async ({ signal }) => {
        const draft = await fetchImportDraft(draftId, signal);
        applyImportDraftSnapshot(draftId, draft);
        return draft;
      },
      // Direct writes are mirrored into the draft query cache and re-selected,
      // so session selection must survive; server rows start unselected.
      select: (draft): ImportReviewRow[] =>
        draft.rows.map((row) => ({
          ...row,
          selectedForImport: isImportRowSelectedForImport(
            (row as ImportReviewRow).selectedForImport
          ),
        })),
      queryClient: getQueryClient(),
      schema: importReviewRowSchema,
      getKey: (row) => row.id,
      retry: shouldRetryApiRequest,
      ...importDraftClientQueryPolicy,
    })
  );

type ImportDraftRowsCollection = ReturnType<
  typeof createImportDraftRowsCollection
>;

const importDraftRowsCollections = new Map<string, ImportDraftRowsCollection>();
// The RC collection lifecycle idle-GCs unsubscribed collections. One
// retention subscription per collection keeps the warm working copy until
// manual release unsubscribes it.
const retentionSubscriptions = new Map<string, { unsubscribe: () => void }>();
const pendingIdleCleanups = new Map<string, Promise<void>>();

export const getImportDraftRowsCollection = (
  draftId: string
): ImportDraftRowsCollection => {
  const existing = importDraftRowsCollections.get(draftId);
  if (existing) return existing;

  const collection = createImportDraftRowsCollection(draftId);
  importDraftRowsCollections.set(draftId, collection);
  retentionSubscriptions.set(
    draftId,
    collection.subscribeChanges(() => undefined)
  );
  return collection;
};

const VIRTUAL_PROP_KEYS: readonly (keyof VirtualRowProps)[] = [
  '$hasPendingWrites',
  '$origin',
  '$key',
  '$collectionId',
];

/** Collection rows carry RC virtual props. Effective rows are the plain review shape. */
const stripImportRowVirtualProps = (row: ImportReviewRow): ImportReviewRow => {
  const plain: Record<string, unknown> = {
    ...(row as unknown as Record<string, unknown>),
  };
  for (const key of VIRTUAL_PROP_KEYS) {
    delete plain[key];
  }
  return plain as unknown as ImportReviewRow;
};

const toEffectiveRow = (
  row: ImportReviewRow,
  selection: ReturnType<typeof getImportDraftSelectionCollection>,
  evaluations: ReturnType<typeof getImportDraftReviewRuntime>['evaluations']
): ImportReviewRow => {
  const plain = stripImportRowVirtualProps(row);
  const effective = {
    ...plain,
    ...resolveEffectiveSelectionFields(plain, selection.get(row.id)),
  };
  return mergeImportReviewEvaluation(effective, evaluations.get(row.id));
};

/**
 * Durable rows with session selection and published evaluations applied.
 * Imperative readers use this instead of synced collection state, which
 * never holds selection or derived status. File order, as on the server,
 * because matching settles ties by it.
 */
export const getEffectiveImportDraftRows = (
  draftId: string
): ImportReviewRow[] => {
  const collection = getImportDraftRowsCollection(draftId);
  const selection = getImportDraftSelectionCollection(draftId);
  const evaluations = getImportDraftReviewRuntime(draftId).evaluations;
  return collection.toArray
    .map((row) => toEffectiveRow(row, selection, evaluations))
    .sort((left, right) => left.rowNumber - right.rowNumber);
};

export const getEffectiveImportDraftRow = (
  draftId: string,
  rowId: string
): ImportReviewRow | undefined => {
  const row = getImportDraftRowsCollection(draftId).get(rowId);
  return row
    ? toEffectiveRow(
        row,
        getImportDraftSelectionCollection(draftId),
        getImportDraftReviewRuntime(draftId).evaluations
      )
    : undefined;
};

/**
 * Drop a draft's working copy after discard, finalize, or in tests.
 * Hub ↔ review and review ↔ finalize keep the collection warm.
 *
 * Live queries keep this collection subscribed until they unsubscribe.
 * cleanup() while that count is above zero is a manual teardown and logs a
 * Live Query error, so cleanup waits for subscribers:change to reach zero.
 * That wait must not block the caller: discard navigates only after release
 * returns, and navigation is what unmounts the queries.
 */
export const releaseImportDraftRowsCollection = async (draftId: string) => {
  const inflight = pendingIdleCleanups.get(draftId);
  if (inflight) return inflight;

  const collection = importDraftRowsCollections.get(draftId);
  if (!collection) {
    getQueryClient().removeQueries({
      queryKey: importDraftQueryKey(draftId),
    });
    return;
  }
  importDraftRowsCollections.delete(draftId);
  retentionSubscriptions.get(draftId)?.unsubscribe();
  retentionSubscriptions.delete(draftId);

  const subscribersAtRelease = collection.subscriberCount;
  const releasePromise = (async () => {
    if (collection.subscriberCount > 0) {
      await waitForCollectionSubscribersToClear(collection);
    }
    await collection.cleanup();
    await releaseImportDraftSessionCollections(draftId);
  })().finally(() => {
    pendingIdleCleanups.delete(draftId);
  });
  pendingIdleCleanups.set(draftId, releasePromise);

  if (subscribersAtRelease > 0) return releasePromise;

  await releasePromise;
};

const awaitPendingImportDraftRowsCollectionReleases = async () => {
  while (pendingIdleCleanups.size > 0) {
    const pending = [...pendingIdleCleanups.values()];
    await Promise.all(pending);
  }
};

export const endImportDraftRowsCollections = async () => {
  await Promise.all(
    [...importDraftRowsCollections.keys()].map(releaseImportDraftRowsCollection)
  );
  await awaitPendingImportDraftRowsCollectionReleases();
};
