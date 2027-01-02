import {
  computeImportDraftRowCounts,
  evaluateImportDraft,
  evaluateImportMatches,
  importDraftDurableRowFieldsFrom,
  importMatchTargetQueryInput,
  priorRefundsByTargetToRecord,
  toImportDraftDurableRow,
} from '@ploutizo/utils';
import { toImportTransactionType } from '@ploutizo/utils/import-coercion';
import type { OrgDb } from '@ploutizo/db/org';
import type {
  ExistingRefundTargetExpense,
  ImportDraftRowEvaluation,
} from '@ploutizo/utils';
import type {
  ImportDraftDurableRow,
  ImportDraftRow,
  MatchTargetFact,
} from '@ploutizo/types';
import type {
  ImportDraft,
  ImportDraftPersistedRow,
  RefundTargetFact,
} from '@ploutizo/validators';
import type {
  ImportDraftRowRecord,
  ImportDraftSummaryRow,
  ImportDraftVerificationRow,
} from '@/data/imports';
import {
  collectRefundTargetTransactionIds,
  listRefundTargetExpensesByIds,
  sumPriorRefundTotalsByTransactionTarget,
} from '@/data/import-refund-targets';
import { listImportMatchTargets } from '@/data/import-match-targets';

export const collectReviewRefundOfIds = (
  rows: readonly { reviewRefundOf?: string | null }[]
): string[] =>
  rows.flatMap((row) => (row.reviewRefundOf ? [row.reviewRefundOf] : []));

export const refundTargetFactsRecordFromMap = (
  map: ReadonlyMap<string, ExistingRefundTargetExpense>
): Record<string, RefundTargetFact> => {
  const record: Record<string, RefundTargetFact> = {};
  for (const [id, fact] of map) {
    record[id] = {
      id: fact.id,
      accountId: fact.accountId,
      amount: fact.amount,
      categoryId: fact.categoryId,
      assigneeMemberIds: [...fact.assigneeMemberIds],
      type: fact.type,
      deleted: fact.deleted,
    };
  }
  return record;
};

export const toImportDraftDurableRowFromRecord = (
  row: ImportDraftRowRecord | ImportDraftVerificationRow,
  selectedForImport: boolean
): ImportDraftDurableRow =>
  toImportDraftDurableRow(
    importDraftDurableRowFieldsFrom({
      ...row,
      reviewDate: row.reviewDate ?? null,
      parsedDate: row.parsedDate ?? null,
      reviewType: toImportTransactionType(row.reviewType),
      parsedType: toImportTransactionType(row.parsedType),
    }),
    selectedForImport
  );

export const toImportDraftPersistedRow = (
  row: ImportDraftRowRecord
): ImportDraftPersistedRow => ({
  id: row.id,
  batchId: row.batchId,
  rowNumber: row.rowNumber,
  rawData: row.rawData,
  externalId: row.externalId,
  sourceDate: row.sourceDate,
  sourceAmount: row.sourceAmount,
  sourceDescription: row.sourceDescription,
  sourceType: row.sourceType,
  parsedDate: row.parsedDate ?? null,
  parsedAmount: row.parsedAmount,
  parsedType: toImportTransactionType(row.parsedType),
  parsedDescription: row.parsedDescription,
  reviewDate: row.reviewDate ?? null,
  reviewAmount: row.reviewAmount,
  reviewType: toImportTransactionType(row.reviewType),
  reviewDescription: row.reviewDescription,
  reviewCategoryId: row.reviewCategoryId,
  reviewAssigneeMemberIds: row.reviewAssigneeMemberIds,
  reviewCounterpartAccountId: row.reviewCounterpartAccountId,
  reviewRefundOf: row.reviewRefundOf,
  reviewRefundOfBatchRowId: row.reviewRefundOfBatchRowId,
  reviewRefundLinkHint: row.reviewRefundLinkHint,
  reviewMatchedTransactionId: row.reviewMatchedTransactionId,
  reviewMatchDismissed: row.reviewMatchDismissed,
  reviewNotes: row.reviewNotes,
  reviewTagIds: row.reviewTagIds,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export const toImportDraftRow = (
  row: ImportDraftRowRecord,
  evaluation: ImportDraftRowEvaluation
): ImportDraftRow => ({
  ...toImportDraftPersistedRow(row),
  status: evaluation.status,
  invalidReason: evaluation.invalidReason,
});

export const loadDraftEvaluationContext = async (
  o: OrgDb,
  targetAccountId: string,
  rows: readonly ImportDraftRowRecord[],
  options?: {
    includeMatchTargets?: boolean;
    /** Every line goes in, as on the new import's pages. */
    allSelected?: boolean;
  }
) => {
  const durableRows = rows.map((row) =>
    toImportDraftDurableRowFromRecord(row, options?.allSelected ?? false)
  );
  const existingTransactions =
    options?.includeMatchTargets === false
      ? new Map<string, MatchTargetFact>()
      : await listImportMatchTargets(
          o,
          targetAccountId,
          importMatchTargetQueryInput(rows)
        );
  const matchTargets = [...existingTransactions.values()];
  // A refund can be linked to any line that is, or may be, a recorded expense,
  // so review needs what was already refunded on each of those.
  const refundOfIds = [
    ...new Set([
      ...collectRefundTargetTransactionIds(rows),
      ...[
        ...evaluateImportMatches(durableRows, {
          targetAccountId,
          existingTransactions: matchTargets,
        }).values(),
      ]
        .flatMap(({ matched, advisoryCandidates }) => [
          ...(matched ? [matched] : []),
          ...advisoryCandidates,
        ])
        .map(({ transactionId }) => transactionId)
        .filter((id) => existingTransactions.get(id)?.type === 'expense'),
    ]),
  ];
  const [existingExpenses, priorRefundsByTarget] = await Promise.all([
    listRefundTargetExpensesByIds(o, refundOfIds),
    refundOfIds.length > 0
      ? sumPriorRefundTotalsByTransactionTarget(o, refundOfIds)
      : Promise.resolve(undefined),
  ]);
  const evaluations = evaluateImportDraft(durableRows, {
    targetAccountId,
    existingExpenses,
    existingTransactions: matchTargets,
    ...(priorRefundsByTarget ? { priorRefundsByTarget } : {}),
  });
  return {
    evaluations,
    refundTargetFacts: refundTargetFactsRecordFromMap(existingExpenses),
    matchTargetFacts: Object.fromEntries(existingTransactions),
    priorRefundsByTarget,
  };
};

const reviewCountsFromEvaluations = (
  evaluations: ReadonlyMap<string, ImportDraftRowEvaluation>
) =>
  computeImportDraftRowCounts(
    [...evaluations.values()].map((evaluation) => ({
      status: evaluation.status,
    }))
  );

export const withLiveImportReviewCounts = <
  T extends {
    rowCount: number;
    validRowCount: number;
    invalidRowCount: number;
  },
>(
  summary: T,
  evaluations: ReadonlyMap<string, ImportDraftRowEvaluation>
): T => {
  const counts = reviewCountsFromEvaluations(evaluations);
  return {
    ...summary,
    validRowCount: counts.validRowCount,
    invalidRowCount: counts.invalidRowCount,
  };
};

export const buildImportDraftView = async (
  o: OrgDb,
  summary: ImportDraftSummaryRow,
  rows: readonly ImportDraftRowRecord[],
  toSummary: (
    row: ImportDraftSummaryRow
  ) => Omit<
    ImportDraft,
    'rows' | 'refundTargetFacts' | 'matchTargetFacts' | 'priorRefundsByTarget'
  >
): Promise<ImportDraft> => {
  if (!summary.accountId) {
    throw new Error('Import draft is missing an account.');
  }

  const {
    evaluations,
    refundTargetFacts,
    matchTargetFacts,
    priorRefundsByTarget,
  } = await loadDraftEvaluationContext(o, summary.accountId, rows);
  const apiRows = rows.map((row) =>
    toImportDraftRow(row, evaluations.get(row.id)!)
  );
  const counts = reviewCountsFromEvaluations(evaluations);

  return {
    ...toSummary(summary),
    rowCount: summary.rowCount,
    validRowCount: counts.validRowCount,
    invalidRowCount: counts.invalidRowCount,
    rows: apiRows,
    refundTargetFacts,
    matchTargetFacts,
    priorRefundsByTarget: priorRefundsByTargetToRecord(priorRefundsByTarget),
  };
};
