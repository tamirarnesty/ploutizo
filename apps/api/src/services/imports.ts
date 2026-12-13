import { db } from '@ploutizo/db';
import { INTERNAL_IMPORT_EXAMPLE_CSV } from '@ploutizo/types';
import { createImportRowClassifier } from '@ploutizo/utils';
import { resolveReviewedImportValues } from '@ploutizo/utils/reviewed-import-values';
import { validateTransactionAccountPolicy } from '@ploutizo/utils/transaction-policy';
import { legacyOrgDb } from '@ploutizo/db/org';
import type { MatchTargetFact } from '@ploutizo/types';
import type {
  BatchUpdateImportDraftRowsInput,
  BatchUpdateImportDraftRowsResult,
  CreateImportDraftInput,
  CreateImportDraftResponse,
  ImportDraft,
  ImportDraftPersistedRow,
  ImportDraftSummary,
  ImportTargetAccount,
} from '@ploutizo/validators';
import { DomainError, NotFoundError } from '@/lib/errors';
import { isUniqueViolation } from '@/lib/isUniqueViolation';
import {
  discardImportDraftQuery,
  fetchActiveCreditCardAccount,
  fetchActiveDraftByAccount,
  fetchDraftSummaryById,
  insertImportBatch,
  insertImportBatchRows,
  listActiveImportDraftSummaries,
  listAllDraftRowIdsForDraft,
  listDraftRows,
  listDraftRowsByIds,
  listDraftRowsForBatches,
  listImportTargetAccounts,
  lockImportDraftBatch,
  updateImportDraftRowsQuery,
} from '@/lib/queries/imports';
import { listTransactionIdsInOrg } from '@/data/transactions';
import {
  listAccountMemberDetails,
  listAccountWriteReferences,
} from '@/data/accounts';
import { listCategoryIdsInOrg, listOrgCategories } from '@/data/categories';
import { listMerchantRulesWithTags } from '@/data/merchant-rules';
import { listOrgMemberIdsInOrg, listOrgMembers } from '@/data/org-members';
import { listActiveTags, listTagIdsInOrg } from '@/data/tags';
import { listImportMatchTargets } from '@/lib/queries/import-match-targets';
import { parseImportUpload } from '@/lib/imports/parse';
import { toImportTargetAccount } from '@/lib/accounts/accountResponse';
import { toImportDraftSummary } from '@/services/import-batch-mappers';
import { listRefundTargetExpensesByIds } from '@/lib/queries/import-refund-targets';
import {
  buildImportDraftView,
  collectReviewRefundOfIds,
  loadDraftEvaluationContext,
  refundTargetFactsRecordFromMap,
  toImportDraftPersistedRow,
  withLiveImportReviewCounts,
} from '@/services/import-draft-view';

export const listImportTargets = async (
  orgId: string
): Promise<ImportTargetAccount[]> => {
  const rows = await listImportTargetAccounts(orgId);
  return rows.map(toImportTargetAccount);
};

export const listActiveImportDrafts = async (
  orgId: string
): Promise<ImportDraftSummary[]> => {
  const summaries = await listActiveImportDraftSummaries(orgId);
  if (summaries.length === 0) return [];

  const rows = await listDraftRowsForBatches(
    orgId,
    summaries.map((summary) => summary.id)
  );
  const rowsByBatch = new Map<string, typeof rows>();
  for (const row of rows) {
    const batchRows = rowsByBatch.get(row.batchId) ?? [];
    batchRows.push(row);
    rowsByBatch.set(row.batchId, batchRows);
  }

  return Promise.all(
    summaries.map(async (summary) => {
      if (!summary.accountId) {
        throw new DomainError(500, 'Import draft is missing an account.');
      }
      const batchRows = rowsByBatch.get(summary.id) ?? [];
      const { evaluations } = await loadDraftEvaluationContext(
        orgId,
        summary.accountId,
        batchRows
      );
      return withLiveImportReviewCounts(
        toImportDraftSummary(summary),
        evaluations
      );
    })
  );
};

export const getImportDraft = async (
  orgId: string,
  draftId: string
): Promise<ImportDraft> => {
  const summary = await fetchDraftSummaryById(orgId, draftId);
  if (!summary) throw new NotFoundError('Import draft not found.');
  const rows = await listDraftRows(orgId, draftId);
  return buildImportDraftView(orgId, summary, rows, toImportDraftSummary);
};

export const createImportDraft = async (
  orgId: string,
  input: CreateImportDraftInput
): Promise<CreateImportDraftResponse> => {
  const account = await fetchActiveCreditCardAccount(orgId, input.accountId);
  if (!account) {
    throw new NotFoundError('Import target account not found.');
  }

  const existingDraft = await fetchActiveDraftByAccount(orgId, input.accountId);
  if (existingDraft) {
    return {
      kind: 'draft',
      data: await getImportDraft(orgId, existingDraft.id),
      meta: { reusedExisting: true },
    };
  }

  const parsed = parseImportUpload(input.content, input.selection);
  if (parsed.kind === 'mapping_required') {
    return parsed;
  }
  const o = legacyOrgDb(orgId);
  const [members, orgCategories, orgTags, rulesWithTags, accountOwners] =
    await Promise.all([
      listOrgMembers(o),
      listOrgCategories(o),
      listActiveTags(o),
      listMerchantRulesWithTags(o),
      listAccountMemberDetails(o, [input.accountId]),
    ]);
  const classificationContext = {
    catalogs: {
      categories: orgCategories,
      tags: orgTags,
      members,
    },
    merchantRules: rulesWithTags,
    accountOwnerMemberIds: accountOwners.map((owner) => owner.memberId),
  };
  const classifyRow = createImportRowClassifier(classificationContext);

  try {
    const draftId = await db.transaction(async (tx) => {
      const batch = await insertImportBatch(tx, {
        orgId,
        accountId: input.accountId,
        contentProfileId: parsed.contentProfileId,
        status: 'draft',
        fileName: input.fileName,
        importedAt: new Date(),
        rowCount: parsed.rowCount,
      });

      await insertImportBatchRows(
        tx,
        parsed.rows.map((row) => {
          const {
            csvCategoryName: _csvCategoryName,
            csvAssigneeName: _csvAssigneeName,
            csvTagNames: _csvTagNames,
            classificationHint: _classificationHint,
            ...rowFields
          } = row;

          return {
            ...rowFields,
            ...classifyRow(row),
            orgId,
            batchId: batch.id,
          };
        })
      );

      return batch.id;
    });

    return {
      kind: 'draft',
      data: await getImportDraft(orgId, draftId),
      meta: { reusedExisting: false },
    };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;

    const racedDraft = await fetchActiveDraftByAccount(orgId, input.accountId);
    if (!racedDraft) throw error;

    return {
      kind: 'draft',
      data: await getImportDraft(orgId, racedDraft.id),
      meta: { reusedExisting: true },
    };
  }
};

export const discardImportDraft = async (orgId: string, draftId: string) => {
  const row = await discardImportDraftQuery(orgId, draftId);
  if (!row) throw new NotFoundError('Import draft not found.');
  return row;
};

/**
 * Load, validate, write, and read refund facts under the draft lock so
 * Continue/Finalize never interleave. Referenced categories, tags,
 * members, accounts, and transactions preload once for the whole batch;
 * per-row validation then runs in memory in input order, preserving the
 * previous error precedence and messages.
 */
export const updateImportDraftRows = async (
  orgId: string,
  draftId: string,
  input: BatchUpdateImportDraftRowsInput
): Promise<BatchUpdateImportDraftRowsResult> => {
  const uniqueIds = new Set(input.rows.map((row) => row.id));
  if (uniqueIds.size !== input.rows.length) {
    throw new DomainError(400, 'Duplicate row ids in batch update.');
  }

  return db.transaction(async (tx) => {
    await lockImportDraftBatch(tx, orgId, draftId);

    const draft = await fetchDraftSummaryById(orgId, draftId, tx);
    if (!draft?.accountId) throw new NotFoundError('Import draft not found.');

    const existingRows = await listDraftRowsByIds(
      orgId,
      draftId,
      input.rows.map((row) => row.id),
      tx
    );
    const existingById = new Map(existingRows.map((row) => [row.id, row]));
    const draftRowIds = new Set(
      await listAllDraftRowIdsForDraft(orgId, draftId, tx)
    );

    const entries = input.rows.map(({ id, ...patch }) => {
      const existing = existingById.get(id);
      if (!existing) throw new NotFoundError('Import draft row not found.');
      const merged = { ...existing, ...patch };
      return {
        id,
        patch,
        merged,
        reviewedType: merged.reviewCounterpartAccountId
          ? resolveReviewedImportValues(merged).type
          : null,
      };
    });

    const presentIds = (values: readonly (string | null | undefined)[]) => [
      ...new Set(values.filter((value): value is string => Boolean(value))),
    ];
    const categoryIds = presentIds(
      entries.map((entry) => entry.merged.reviewCategoryId)
    );
    const tagIds = presentIds(
      entries.flatMap((entry) => entry.merged.reviewTagIds)
    );
    const memberIds = presentIds(
      entries.flatMap((entry) => entry.merged.reviewAssigneeMemberIds)
    );
    const counterpartIds = presentIds(
      entries.map((entry) => entry.merged.reviewCounterpartAccountId)
    );
    const accountIds = entries.some(
      (entry) => entry.reviewedType === 'settlement'
    )
      ? presentIds([...counterpartIds, draft.accountId])
      : counterpartIds;
    const refundOfIds = presentIds(
      entries.map((entry) => entry.merged.reviewRefundOf)
    );
    const matchTargetIds = presentIds(
      entries.map((entry) => entry.patch.reviewMatchedTransactionId)
    );

    const o = legacyOrgDb(orgId, tx);
    const [
      categoryIdSet,
      tagIdSet,
      memberIdSet,
      accountRefs,
      refundTransactionIds,
      matchTargets,
    ] = await Promise.all([
      listCategoryIdsInOrg(o, categoryIds),
      listTagIdsInOrg(o, tagIds),
      listOrgMemberIdsInOrg(o, memberIds),
      listAccountWriteReferences(o, accountIds),
      listTransactionIdsInOrg(o, refundOfIds),
      matchTargetIds.length > 0
        ? listImportMatchTargets(
            orgId,
            draft.accountId,
            { extraIds: matchTargetIds },
            tx
          )
        : Promise.resolve(new Map<string, MatchTargetFact>()),
    ]);
    const accountById = new Map(accountRefs.map((ref) => [ref.id, ref]));

    for (const entry of entries) {
      const { merged, patch } = entry;
      if (
        merged.reviewCategoryId &&
        !categoryIdSet.has(merged.reviewCategoryId)
      ) {
        throw new NotFoundError('Category not found');
      }
      if (merged.reviewTagIds.some((id) => !tagIdSet.has(id))) {
        throw new NotFoundError('Tag not found');
      }
      if (merged.reviewAssigneeMemberIds.some((id) => !memberIdSet.has(id))) {
        throw new NotFoundError('Member not found in this household');
      }
      if (merged.reviewCounterpartAccountId) {
        const funding = accountById.get(merged.reviewCounterpartAccountId);
        if (!funding) throw new NotFoundError('Account not found');
        if (entry.reviewedType === 'settlement') {
          const card = accountById.get(draft.accountId);
          if (!card) throw new NotFoundError('Account not found');
          const policy = validateTransactionAccountPolicy({
            type: 'settlement',
            account: card,
            counterpartAccount: funding,
          });
          if (!policy.valid) {
            throw new DomainError(
              400,
              policy.violations.map((v) => v.message).join(' '),
              'TRANSACTION_ACCOUNT_POLICY_VIOLATION'
            );
          }
        }
      }
      if (
        merged.reviewRefundOf &&
        !refundTransactionIds.has(merged.reviewRefundOf)
      ) {
        throw new NotFoundError('Transaction not found');
      }
      if (patch.reviewMatchedTransactionId) {
        const target = matchTargets.get(patch.reviewMatchedTransactionId);
        if (!target || target.accountId !== draft.accountId) {
          throw new NotFoundError('Transaction not found');
        }
      }
      if (
        patch.reviewRefundOfBatchRowId &&
        !draftRowIds.has(patch.reviewRefundOfBatchRowId)
      ) {
        throw new NotFoundError('Import draft row not found.');
      }
    }

    const updatedRows = await updateImportDraftRowsQuery(
      orgId,
      entries.map(({ id, patch }) => ({ id, patch })),
      tx
    );
    const updatedById = new Map(updatedRows.map((row) => [row.id, row]));
    const rows: ImportDraftPersistedRow[] = [];
    for (const { id } of entries) {
      const next = updatedById.get(id);
      if (!next) throw new NotFoundError('Import draft row not found.');
      rows.push(toImportDraftPersistedRow(next));
    }

    const refundOfIdsToLoad = collectReviewRefundOfIds(input.rows);
    if (refundOfIdsToLoad.length === 0) return { rows };

    const expenses = await listRefundTargetExpensesByIds(
      orgId,
      refundOfIdsToLoad,
      tx
    );
    return {
      rows,
      refundTargetFacts: refundTargetFactsRecordFromMap(expenses),
    };
  });
};

export const getImportExampleCsv = () => INTERNAL_IMPORT_EXAMPLE_CSV;
