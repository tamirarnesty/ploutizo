import type {
  ImportDraftDurableRow,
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
  evaluateImportRefundLinks,
  isImportRefundLinkBlocked,
  suggestImportRefundLink,
} from './import-refund-links';
import {
  evaluateImportMatches,
  resolvedImportMatch,
  withAcceptedImportMatches,
} from './import-matches';
import type {
  EvaluateImportRefundLinksOptions,
  ImportRefundLinkDraftRow,
  ImportRefundLinkEvaluation,
  ImportRefundSuggestion,
  ImportRefundSuggestionTarget,
} from './import-refund-links';
import type { ImportMatchEvaluation } from './import-matches';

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

/** The group an open import's line belongs to. */
export const importLineGroup = (
  evaluation: Pick<ImportDraftRowEvaluation, 'status' | 'match'>
): 'needs_attention' | 'ready' | 'matched' => {
  if (evaluation.status !== 'ready') return 'needs_attention';
  return resolvedImportMatch(evaluation.match) ? 'matched' : 'ready';
};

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
  const existingExpenses = options.existingExpenses ?? new Map();
  const existingTransactions = options.existingTransactions ?? [];
  const priorRefundsByTarget = options.priorRefundsByTarget;
  const matchEvaluations = evaluateImportMatches(rows, {
    targetAccountId,
    existingTransactions,
  });
  const draftRows = withAcceptedImportMatches(rows, matchEvaluations);
  return {
    targetAccountId,
    draftRows,
    refundEvaluations: evaluateImportRefundLinks(draftRows, {
      targetAccountId,
      existingExpenses,
      priorRefundsByTarget,
    }),
    matchEvaluations,
    suggestionTargets: refundSuggestionTargets(existingTransactions),
  };
};

const statusEvaluationFor = (
  row: ImportDraftDurableRow,
  refundLinkBlocked: boolean,
  match: ImportMatchEvaluation | null
) => {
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
    refundLinkBlocked,
    matchBlocked: (match?.issues.length ?? 0) > 0,
    matched: resolvedImportMatch(match) !== null,
  });
  const evaluation = evaluateImportRow(statusFields);
  return {
    evaluation,
    invalidReason:
      evaluation.status === 'invalid'
        ? formatImportRowStructuralInvalidReason(statusFields)
        : null,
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

  const { evaluation, invalidReason } = statusEvaluationFor(
    row,
    isImportRefundLinkBlocked(refundLink ?? undefined),
    match
  );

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
 * Derive only the presentation status for one row, with the same result
 * `evaluateImportDraft` assigns that row. Matches and refund totals depend on
 * the sibling rows, so the whole draft is required.
 */
export const evaluateImportDraftRowStatus = (
  rowId: string,
  rows: readonly ImportDraftDurableRow[],
  options: ImportDraftEvaluationOptions
): { status: ImportRowStatus; invalidReason: string | null } => {
  const row = rows.find((candidate) => candidate.id === rowId)!;
  const { status, invalidReason } = evaluateImportDraftRow(
    row,
    toImportDraftEvaluationContext(rows, options)
  );
  return { status, invalidReason };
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
