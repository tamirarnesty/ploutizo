import type { ImportMatchDraftRow, MatchTargetFact } from '@ploutizo/types';
import { toImportTransactionType } from '../import-coercion';
import { assignImportMatches } from './assign';
import { collisionGroups } from './collisions';
import type {
  ImportMatchCandidate,
  ImportMatchEvaluation,
  ImportMatchIssue,
} from './types';

export interface EvaluateImportMatchesOptions {
  targetAccountId: string;
  existingTransactions: readonly MatchTargetFact[];
}

/** Wire input before type coercion into `ImportMatchDraftRow`. */
export type ImportMatchDraftRowSource = Omit<
  ImportMatchDraftRow,
  'externalId' | 'sourceDescription' | 'reviewType' | 'parsedType'
> & {
  externalId?: string | null;
  sourceDescription?: string | null;
  reviewType: string | null;
  parsedType: string | null;
};

const toImportMatchDraftRow = (
  row: ImportMatchDraftRowSource
): ImportMatchDraftRow => ({
  id: row.id,
  externalId: row.externalId ?? null,
  reviewDate: row.reviewDate,
  parsedDate: row.parsedDate,
  reviewAmount: row.reviewAmount,
  parsedAmount: row.parsedAmount,
  reviewType: toImportTransactionType(row.reviewType),
  parsedType: toImportTransactionType(row.parsedType),
  reviewDescription: row.reviewDescription,
  parsedDescription: row.parsedDescription,
  sourceDescription: row.sourceDescription ?? null,
  selectedForImport: row.selectedForImport,
  reviewMatchedTransactionId: row.reviewMatchedTransactionId,
  reviewMatchDismissed: row.reviewMatchDismissed,
});

const savedDecisionIssues = (
  row: ImportMatchDraftRow,
  targetAccountId: string,
  transactionsById: ReadonlyMap<string, MatchTargetFact>,
  savedCandidate: ImportMatchCandidate | null
): ImportMatchIssue[] => {
  const matchedId = row.reviewMatchedTransactionId;
  if (!matchedId || savedCandidate) return [];

  const target = transactionsById.get(matchedId);
  if (!target) return ['missing_target'];
  const issues: ImportMatchIssue[] = [];
  if (target.deleted) issues.push('deleted_target');
  if (target.accountId !== targetAccountId) issues.push('wrong_account');
  return issues.length > 0 ? issues : ['invalidated_decision'];
};

const EMPTY_CANDIDATES: ImportMatchCandidate[] = [];

/**
 * Derive match candidates, collisions, and accepted-match decisions for a
 * draft. Rows come in file order. A recorded transaction goes to one row at
 * most, so a row's result depends on every other row in the draft.
 */
export const evaluateImportMatches = (
  rows: readonly ImportMatchDraftRowSource[],
  options: EvaluateImportMatchesOptions
): Map<string, ImportMatchEvaluation> => {
  const matchRows = rows.map(toImportMatchDraftRow);
  const transactionsById = new Map(
    options.existingTransactions.map((transaction) => [
      transaction.id,
      transaction,
    ])
  );
  const assignments = assignImportMatches(
    matchRows,
    options.existingTransactions.filter(
      (transaction) =>
        !transaction.deleted &&
        transaction.accountId === options.targetAccountId
    )
  );
  const collisions = collisionGroups(matchRows);
  const selectedIds = new Set(
    matchRows.filter((row) => row.selectedForImport).map((row) => row.id)
  );
  const results = new Map<string, ImportMatchEvaluation>();

  for (const row of matchRows) {
    const savedCandidate = assignments.saved.get(row.id) ?? null;
    const autoCandidate = assignments.auto.get(row.id) ?? null;
    const advisoryCandidates =
      assignments.advisory.get(row.id) ?? EMPTY_CANDIDATES;
    const collisionRowIds = collisions.get(row.id) ?? [];
    const decisionIssues = savedDecisionIssues(
      row,
      options.targetAccountId,
      transactionsById,
      savedCandidate
    );
    const issues = [...decisionIssues];

    const selectedInCollisionGroup = [row.id, ...collisionRowIds].filter((id) =>
      selectedIds.has(id)
    ).length;
    // Unresolved until exactly one member is selected. Unselected members stay
    // needs_review (amber) without blocking Continue for other ready rows.
    if (collisionRowIds.length > 0 && selectedInCollisionGroup !== 1) {
      issues.push('collision');
    }

    if (
      !row.reviewMatchDismissed &&
      !row.reviewMatchedTransactionId &&
      advisoryCandidates.length > 0
    ) {
      issues.push('advisory_unresolved');
    }

    const match = savedCandidate ?? autoCandidate;
    results.set(row.id, {
      savedCandidate,
      autoCandidate,
      advisoryCandidates,
      collisionRowIds,
      acceptedMatch:
        row.selectedForImport && match && !issues.includes('collision')
          ? { transactionId: match.transactionId, kind: match.kind }
          : null,
      acceptedMatchValid: decisionIssues.length === 0,
      issues,
    });
  }

  const claimedTargets = new Map<string, string[]>();
  for (const [rowId, evaluation] of results) {
    const transactionId = evaluation.acceptedMatch?.transactionId;
    if (!transactionId) continue;
    const rowIds = claimedTargets.get(transactionId) ?? [];
    rowIds.push(rowId);
    claimedTargets.set(transactionId, rowIds);
  }
  for (const rowIds of claimedTargets.values()) {
    if (rowIds.length < 2) continue;
    for (const rowId of rowIds) {
      results.get(rowId)?.issues.push('duplicate_target');
    }
  }

  return results;
};

/** The recorded transaction a row matches with nothing left to ask. */
export const resolvedImportMatch = (
  evaluation: ImportMatchEvaluation | null | undefined
): ImportMatchCandidate | null =>
  evaluation && evaluation.issues.length === 0
    ? (evaluation.savedCandidate ?? evaluation.autoCandidate)
    : null;

/**
 * Rows carrying the transaction each one was accepted as, so a refund of a
 * matched row counts toward the recorded expense.
 */
export const withAcceptedImportMatches = <
  T extends { id: string; reviewMatchedTransactionId: string | null },
>(
  rows: readonly T[],
  evaluations: ReadonlyMap<string, ImportMatchEvaluation>
): T[] =>
  rows.map((row) => {
    const accepted = evaluations.get(row.id)?.acceptedMatch;
    return accepted
      ? { ...row, reviewMatchedTransactionId: accepted.transactionId }
      : row;
  });
