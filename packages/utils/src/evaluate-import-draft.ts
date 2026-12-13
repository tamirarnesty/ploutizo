import type {
  ImportRowReviewBlocker,
  ImportRowStatus,
  MatchTargetFact,
} from '@ploutizo/types';
import {
  evaluateImportRow,
  formatImportRowStructuralInvalidReason,
  toImportRowStatusFields,
} from './import-row-status';
import { toImportTransactionType } from './import-coercion';
import {
  evaluateImportRefundLink,
  evaluateImportRefundLinks,
  isImportRefundLinkBlocked,
  suggestImportRefundLink,
} from './import-refund-links';
import { evaluateImportMatches } from './import-matches';
import type {
  EvaluateImportRefundLinksOptions,
  ImportRefundLinkDraftRow,
  ImportRefundLinkEvaluation,
  ImportRefundSuggestion,
  ImportRefundSuggestionTarget,
} from './import-refund-links';
import type { ImportMatchEvaluation } from './import-matches';

/** Durable import draft row fields used for status derivation. */
export interface ImportDraftDurableRow {
  id: string;
  reviewDate: string | null;
  reviewAmount: number | null;
  reviewType: string | null;
  reviewDescription: string | null;
  parsedDate: string | null;
  parsedAmount: number | null;
  parsedType: string | null;
  parsedDescription: string | null;
  reviewCategoryId: string | null;
  reviewAssigneeMemberIds: readonly string[];
  reviewCounterpartAccountId: string | null;
  reviewRefundOf: string | null;
  reviewRefundOfBatchRowId: string | null;
  reviewNotes: string | null;
  reviewTagIds: readonly string[];
  selectedForImport: boolean;
  externalId?: string | null;
  sourceDescription?: string | null;
  reviewMatchedTransactionId: string | null;
  reviewMatchDismissed: boolean;
}

export interface ImportDraftEvaluationOptions extends EvaluateImportRefundLinksOptions {
  existingTransactions?: readonly MatchTargetFact[];
}

export interface ImportDraftEvaluationContext {
  targetAccountId: string;
  draftRows: readonly ImportRefundLinkDraftRow[];
  refundEvaluations: ReadonlyMap<string, ImportRefundLinkEvaluation>;
  matchEvaluations: ReadonlyMap<string, ImportMatchEvaluation>;
  suggestionTargets: readonly ImportRefundSuggestionTarget[];
}

export interface ImportDraftRowEvaluation {
  status: ImportRowStatus;
  blockers: ImportRowReviewBlocker[];
  invalidReason: string | null;
  refundLink: ImportRefundLinkEvaluation | null;
  refundSuggestion: ImportRefundSuggestion | null;
  match: ImportMatchEvaluation | null;
}

const refundSuggestionTargets = (
  existingTransactions: readonly MatchTargetFact[]
): ImportRefundSuggestionTarget[] =>
  existingTransactions
    .filter((transaction) => transaction.type === 'expense')
    .map((transaction) => ({
      id: transaction.id,
      accountId: transaction.accountId,
      amount: transaction.amount,
      description: transaction.description,
      rawDescription: transaction.rawDescription,
      deleted: transaction.deleted,
    }));

export const toImportDraftEvaluationContext = (
  rows: readonly ImportDraftDurableRow[],
  options: ImportDraftEvaluationOptions
): ImportDraftEvaluationContext => {
  const targetAccountId = options.targetAccountId;
  const draftRows = rows;
  const existingExpenses = options.existingExpenses ?? new Map();
  const existingTransactions = options.existingTransactions ?? [];
  const priorRefundsByTarget = options.priorRefundsByTarget;
  return {
    targetAccountId,
    draftRows,
    refundEvaluations: evaluateImportRefundLinks(draftRows, {
      targetAccountId,
      existingExpenses,
      priorRefundsByTarget,
    }),
    matchEvaluations: evaluateImportMatches(rows, {
      targetAccountId,
      existingTransactions,
    }),
    suggestionTargets: refundSuggestionTargets(existingTransactions),
  };
};

/** Derive presentation status for one import draft row. */
export const evaluateImportDraftRow = (
  row: ImportDraftDurableRow,
  ctx: ImportDraftEvaluationContext
): ImportDraftRowEvaluation => {
  const refundLink = ctx.refundEvaluations.get(row.id) ?? null;
  const match = ctx.matchEvaluations.get(row.id) ?? null;
  const refundSuggestion = suggestImportRefundLink(row, ctx.draftRows, {
    targetAccountId: ctx.targetAccountId,
    existingExpenses: ctx.suggestionTargets,
  });

  const statusFields = toImportRowStatusFields({
    reviewDate: row.reviewDate,
    reviewAmount: row.reviewAmount,
    reviewType: toImportTransactionType(row.reviewType),
    reviewDescription: row.reviewDescription,
    parsedDate: row.parsedDate,
    parsedAmount: row.parsedAmount,
    parsedType: toImportTransactionType(row.parsedType),
    parsedDescription: row.parsedDescription,
    reviewCategoryId: row.reviewCategoryId,
    reviewAssigneeMemberIds: [...row.reviewAssigneeMemberIds],
    reviewCounterpartAccountId: row.reviewCounterpartAccountId,
    refundLinkBlocked: isImportRefundLinkBlocked(refundLink ?? undefined),
    matchBlocked: (match?.issues.length ?? 0) > 0,
  });

  const evaluation = evaluateImportRow(statusFields);
  const invalidReason =
    evaluation.status === 'invalid'
      ? formatImportRowStructuralInvalidReason(statusFields)
      : null;

  return {
    status: evaluation.status,
    blockers: evaluation.blockers,
    invalidReason,
    refundLink: refundLink?.linked ? refundLink : null,
    refundSuggestion,
    match,
  };
};

/**
 * Derive only the presentation status for one row. Match and refund-link
 * blockers are recomputed for this row alone instead of every draft row.
 */
export const evaluateImportDraftRowStatus = (
  row: ImportDraftDurableRow,
  options: ImportDraftEvaluationOptions & {
    draftRows: readonly ImportDraftDurableRow[];
  }
): { status: ImportRowStatus; invalidReason: string | null } => {
  const refundLink = evaluateImportRefundLink(row, options.draftRows, options);
  const match =
    evaluateImportMatches([row], {
      targetAccountId: options.targetAccountId,
      existingTransactions: options.existingTransactions ?? [],
    }).get(row.id) ?? null;
  const statusFields = toImportRowStatusFields({
    reviewDate: row.reviewDate,
    reviewAmount: row.reviewAmount,
    reviewType: toImportTransactionType(row.reviewType),
    reviewDescription: row.reviewDescription,
    parsedDate: row.parsedDate,
    parsedAmount: row.parsedAmount,
    parsedType: toImportTransactionType(row.parsedType),
    parsedDescription: row.parsedDescription,
    reviewCategoryId: row.reviewCategoryId,
    reviewAssigneeMemberIds: [...row.reviewAssigneeMemberIds],
    reviewCounterpartAccountId: row.reviewCounterpartAccountId,
    refundLinkBlocked: isImportRefundLinkBlocked(refundLink),
    matchBlocked: (match?.issues.length ?? 0) > 0,
  });
  const evaluation = evaluateImportRow(statusFields);
  return {
    status: evaluation.status,
    invalidReason:
      evaluation.status === 'invalid'
        ? formatImportRowStructuralInvalidReason(statusFields)
        : null,
  };
};

/** Derive presentation status for every row in a draft. */
export const evaluateImportDraft = (
  rows: readonly ImportDraftDurableRow[],
  options: ImportDraftEvaluationOptions
): Map<string, ImportDraftRowEvaluation> => {
  const ctx = toImportDraftEvaluationContext(rows, options);
  const results = new Map<string, ImportDraftRowEvaluation>();
  for (const row of rows) {
    results.set(row.id, evaluateImportDraftRow(row, ctx));
  }
  return results;
};

export type ImportDraftRowView<T extends ImportDraftDurableRow> = T &
  Pick<ImportDraftRowEvaluation, 'status' | 'blockers' | 'invalidReason'> & {
    refundLink: ImportRefundLinkEvaluation | null;
    refundSuggestion: ImportRefundSuggestion | null;
    match: ImportMatchEvaluation | null;
  };

/** Merge durable row fields with derived evaluation for API responses. */
export const buildImportDraftRowView = <T extends ImportDraftDurableRow>(
  row: T,
  evaluation: ImportDraftRowEvaluation
): ImportDraftRowView<T> => ({
  ...row,
  status: evaluation.status,
  blockers: evaluation.blockers,
  invalidReason: evaluation.invalidReason,
  refundLink: evaluation.refundLink,
  refundSuggestion: evaluation.refundSuggestion,
  match: evaluation.match,
});

export const buildImportDraftRowViews = <T extends ImportDraftDurableRow>(
  rows: readonly T[],
  options: ImportDraftEvaluationOptions
): ImportDraftRowView<T>[] => {
  const evaluations = evaluateImportDraft(rows, options);
  return rows.map((row) =>
    buildImportDraftRowView(row, evaluations.get(row.id)!)
  );
};
