import { INTERNAL_IMPORT_EXAMPLE_CSV } from '@ploutizo/types';
import { createImportRowClassifier } from '@ploutizo/utils';
import { resolveReviewedImportValues } from '@ploutizo/utils/reviewed-import-values';
import { validateTransactionAccountPolicy } from '@ploutizo/utils/transaction-policy';
import { withOrgDb, withOrgTx } from '@ploutizo/db/org';
import type { OrgContext } from '@ploutizo/db/org';
import type { AccountType } from '@ploutizo/types';
import type {
  BatchUpdateImportDraftRowsInput,
  BatchUpdateImportDraftRowsResult,
  CreateImportDraftInput,
  CreateImportDraftResponse,
  ImportDraft,
  ImportDraftRowPatchDelta,
  ImportDraftSummary,
  ImportTargetAccount,
} from '@ploutizo/validators';
import type { PatchRowContext } from '@/data/import-draft-rows';
import type { ParsedImport } from '@/lib/imports/parse';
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
  listDraftRows,
  listDraftRowsForBatches,
  listImportTargetAccounts,
} from '@/data/imports';
import { listAccountMemberDetails } from '@/data/accounts';
import { listOrgCategories } from '@/data/categories';
import {
  applyImportDraftRowPatches,
  lockImportDraftBatch,
} from '@/data/import-draft-rows';
import { listMerchantRulesWithTags } from '@/data/merchant-rules';
import { listOrgMembers } from '@/data/org-members';
import { listActiveTags } from '@/data/tags';
import { getForeignKeyViolationConstraint } from '@/lib/fkViolation';
import { parseImportUpload } from '@/lib/imports/parse';
import { toImportTargetAccount } from '@/lib/accounts/accountResponse';
import { toImportDraftSummary } from '@/services/import-batch-mappers';
import { listRefundTargetExpensesByIds } from '@/data/import-refund-targets';
import {
  buildImportDraftView,
  collectReviewRefundOfIds,
  loadDraftEvaluationContext,
  refundTargetFactsRecordFromMap,
  withLiveImportReviewCounts,
} from '@/services/import-draft-view';

export const listImportTargets = async (
  ctx: OrgContext
): Promise<ImportTargetAccount[]> => {
  const rows = await listImportTargetAccounts(withOrgDb(ctx));
  return rows.map(toImportTargetAccount);
};

export const listActiveImportDrafts = async (
  ctx: OrgContext
): Promise<ImportDraftSummary[]> => {
  const o = withOrgDb(ctx);
  const summaries = await listActiveImportDraftSummaries(o);
  if (summaries.length === 0) return [];

  const rows = await listDraftRowsForBatches(
    o,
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
        o,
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
  ctx: OrgContext,
  draftId: string
): Promise<ImportDraft> => {
  const o = withOrgDb(ctx);
  const summary = await fetchDraftSummaryById(o, draftId);
  if (!summary) throw new NotFoundError('Import draft not found.');
  const rows = await listDraftRows(o, draftId);
  return buildImportDraftView(o, summary, rows, toImportDraftSummary);
};

/**
 * Save a parsed file as the card's open import, with its lines classified. A
 * card has one at most, so the one opened a moment earlier wins a race.
 */
export const insertImportDraft = async (
  ctx: OrgContext,
  {
    id,
    accountId,
    fileName,
    parsed,
  }: { id?: string; accountId: string; fileName: string; parsed: ParsedImport }
): Promise<{ draftId: string; reusedExisting: boolean }> => {
  const o = withOrgDb(ctx);
  const [members, orgCategories, orgTags, rulesWithTags, accountOwners] =
    await Promise.all([
      listOrgMembers(o),
      listOrgCategories(o),
      listActiveTags(o),
      listMerchantRulesWithTags(o),
      listAccountMemberDetails(o, [accountId]),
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
    const draftId = await withOrgTx(ctx, async (otx) => {
      const batch = await insertImportBatch(otx, {
        id,
        accountId,
        contentProfileId: parsed.contentProfileId,
        status: 'draft',
        fileName,
        importedAt: new Date(),
        rowCount: parsed.rowCount,
      });

      await insertImportBatchRows(
        otx,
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
            batchId: batch.id,
          };
        })
      );

      return batch.id;
    });

    return { draftId, reusedExisting: false };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;

    const racedDraft = await fetchActiveDraftByAccount(o, accountId);
    if (!racedDraft) throw error;

    return { draftId: racedDraft.id, reusedExisting: true };
  }
};

export const createImportDraft = async (
  ctx: OrgContext,
  input: CreateImportDraftInput
): Promise<CreateImportDraftResponse> => {
  const o = withOrgDb(ctx);
  const account = await fetchActiveCreditCardAccount(o, input.accountId);
  if (!account) {
    throw new NotFoundError('Import target account not found.');
  }

  const existingDraft = await fetchActiveDraftByAccount(o, input.accountId);
  if (existingDraft) {
    return {
      kind: 'draft',
      data: await getImportDraft(ctx, existingDraft.id),
      meta: { reusedExisting: true },
    };
  }

  const parsed = parseImportUpload(input.content, input.selection);
  if (parsed.kind === 'mapping_required') {
    return parsed;
  }
  const { draftId, reusedExisting } = await insertImportDraft(ctx, {
    accountId: input.accountId,
    fileName: input.fileName,
    parsed,
  });
  return {
    kind: 'draft',
    data: await getImportDraft(ctx, draftId),
    meta: { reusedExisting },
  };
};

export const discardImportDraft = async (ctx: OrgContext, draftId: string) => {
  const row = await discardImportDraftQuery(withOrgDb(ctx), draftId);
  if (!row) throw new NotFoundError('Import draft not found.');
  return row;
};

const FK_CONSTRAINT_ERRORS: readonly (readonly [string, string])[] = [
  [
    'import_batch_rows_review_category_id_org_id_categories_id_org_id_fk',
    'Category not found',
  ],
  [
    'import_batch_rows_review_counterpart_account_id_org_id_accounts_id_org_id_fk',
    'Account not found',
  ],
  [
    'import_batch_rows_review_refund_of_org_id_transactions_id_org_id_fk',
    'Transaction not found',
  ],
  [
    'import_batch_rows_review_matched_transaction_id_org_id_transactions_id_org_id_fk',
    'Transaction not found',
  ],
  [
    'import_batch_rows_review_refund_of_batch_row_id_org_id_fk',
    'Import draft row not found.',
  ],
];

const fkViolationError = (error: unknown): NotFoundError | null => {
  const constraint = getForeignKeyViolationConstraint(error);
  if (!constraint) return null;
  // Postgres truncates identifiers at 63 bytes (NAMEDATALEN - 1), so the
  // stored constraint names are truncated forms of the canonical names.
  const match = FK_CONSTRAINT_ERRORS.find(
    ([name]) => constraint.slice(0, 63) === name.slice(0, 63)
  );
  return match ? new NotFoundError(match[1]) : null;
};

/**
 * Pure precedence mapping over patch contexts from the S2 statement.
 * Strict input order; within a row: existence, category, tags, members,
 * counterpart/settlement policy, refund target, match, same-batch refund.
 * Reference flags are null when the patch did not touch the field, so
 * untouched stored references are never re-proven here.
 */
export const firstPatchError = (
  contexts: readonly PatchRowContext[]
): DomainError | NotFoundError | null => {
  for (const ctx of contexts) {
    if (!ctx.draftFound) {
      return new NotFoundError('Import draft not found.');
    }
    if (!ctx.rowFound) {
      return new NotFoundError('Import draft row not found.');
    }
    if (ctx.categoryOk === false) {
      return new NotFoundError('Category not found');
    }
    if (ctx.tagsOk === false) {
      return new NotFoundError('Tag not found');
    }
    if (ctx.membersOk === false) {
      return new NotFoundError('Member not found in this household');
    }

    const mergedCounterpartId = ctx.patchHasCounterpart
      ? ctx.patchCounterpartId
      : ctx.storedCounterpartId;
    const mergedType = resolveReviewedImportValues({
      reviewType: ctx.patchHasReviewType
        ? ctx.patchReviewType
        : ctx.storedReviewType,
      parsedType: ctx.parsedType,
      reviewCounterpartAccountId: mergedCounterpartId,
    }).type;
    const touchesPair = ctx.patchHasReviewType || ctx.patchHasCounterpart;
    if (mergedCounterpartId && touchesPair && mergedType === 'settlement') {
      const fundingType = ctx.patchHasCounterpart
        ? ctx.counterpartType
        : ctx.storedCounterpartType;
      if (!fundingType) {
        return new NotFoundError('Account not found');
      }
      if (
        !ctx.draftAccountId ||
        !ctx.draftAccountType ||
        ctx.draftAccountArchivedAt
      ) {
        return new NotFoundError('Account not found');
      }
      const policy = validateTransactionAccountPolicy({
        type: 'settlement',
        account: {
          id: ctx.draftAccountId,
          type: ctx.draftAccountType as AccountType,
        },
        counterpartAccount: {
          id: mergedCounterpartId,
          type: fundingType as AccountType,
        },
      });
      if (!policy.valid) {
        return new DomainError(
          400,
          policy.violations.map((v) => v.message).join(' '),
          'TRANSACTION_ACCOUNT_POLICY_VIOLATION'
        );
      }
    } else if (
      ctx.patchHasCounterpart &&
      mergedCounterpartId &&
      ctx.counterpartOk === false
    ) {
      return new NotFoundError('Account not found');
    }
    if (ctx.refundOfOk === false) {
      return new NotFoundError('Transaction not found');
    }
    if (
      ctx.matchFound !== null &&
      (!ctx.matchFound || ctx.matchAccountId !== ctx.draftAccountId)
    ) {
      return new NotFoundError('Transaction not found');
    }
    if (ctx.refundBatchRowOk === false) {
      return new NotFoundError('Import draft row not found.');
    }
  }
  return null;
};

/**
 * Validate touched references and apply patches under the draft lock so
 * Finalize never interleaves with the write or the refund-fact read.
 * One data statement (S2) does validation joins plus the guarded
 * write; this service owns error precedence and response assembly.
 */
export const updateImportDraftRows = async (
  ctx: OrgContext,
  draftId: string,
  input: BatchUpdateImportDraftRowsInput
): Promise<BatchUpdateImportDraftRowsResult> => {
  const uniqueIds = new Set(input.rows.map((row) => row.id));
  if (uniqueIds.size !== input.rows.length) {
    throw new DomainError(400, 'Duplicate row ids in batch update.');
  }

  return withOrgTx(ctx, async (otx) => {
    await lockImportDraftBatch(otx, draftId);

    let outcome;
    try {
      outcome = await applyImportDraftRowPatches(
        otx,
        draftId,
        input.rows.map(({ id, ...patch }) => ({ id, patch }))
      );
    } catch (error) {
      const fkError = fkViolationError(error);
      if (fkError) throw fkError;
      throw error;
    }

    const error = firstPatchError(outcome.contexts);
    if (error) throw error;

    const deltasById = new Map(outcome.deltas.map((d) => [d.id, d]));
    const rows: ImportDraftRowPatchDelta[] = input.rows.map(
      ({ id, ...patch }, index) => {
        const context = outcome.contexts[index];
        const delta = deltasById.get(id);
        const fallbackUpdatedAt = delta?.updatedAt ?? context.storedUpdatedAt;
        if (!fallbackUpdatedAt) {
          throw new NotFoundError('Import draft row not found.');
        }
        const row: Record<string, unknown> = {
          id,
          updatedAt: fallbackUpdatedAt,
        };
        for (const key of Object.keys(patch)) {
          row[key] = delta
            ? delta.values[key as keyof typeof patch]
            : (patch as Record<string, unknown>)[key];
        }
        return row as unknown as ImportDraftRowPatchDelta;
      }
    );

    const refundOfIds = collectReviewRefundOfIds(input.rows);
    if (refundOfIds.length === 0) return { rows };

    const expenses = await listRefundTargetExpensesByIds(otx, refundOfIds);
    return {
      rows,
      refundTargetFacts: refundTargetFactsRecordFromMap(expenses),
    };
  });
};

export const getImportExampleCsv = () => INTERNAL_IMPORT_EXAMPLE_CSV;
