import type { MatchTargetFact } from '@ploutizo/types';
import { toImportTransactionType } from '../import-coercion';
import {
  classifyAgainstTransaction,
  importMatchRowFacts,
  importMatchTransactionDescription,
  isExactImportMatchKind,
} from './classify';
import { collisionGroups } from './collisions';
import type {
  ImportMatchCandidate,
  ImportMatchDraftRow,
  ImportMatchEvaluation,
  ImportMatchIssue,
} from './types';

export interface EvaluateImportMatchesOptions {
  targetAccountId: string;
  existingTransactions: readonly MatchTargetFact[];
}

export type ImportMatchDraftRowSource = {
  id: string;
  externalId?: string | null;
  reviewDate: string | null;
  parsedDate: string | null;
  reviewAmount: number | null;
  parsedAmount: number | null;
  reviewType: string | null;
  parsedType: string | null;
  reviewDescription: string | null;
  parsedDescription: string | null;
  sourceDescription?: string | null;
  selectedForImport: boolean;
  reviewMatchedTransactionId: string | null;
  reviewMatchDismissed: boolean;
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
  candidates: readonly ImportMatchCandidate[]
): { issues: ImportMatchIssue[]; acceptedMatchValid: boolean } => {
  const matchedId = row.reviewMatchedTransactionId;
  if (!matchedId) {
    return { issues: [], acceptedMatchValid: true };
  }

  const issues: ImportMatchIssue[] = [];
  const target = transactionsById.get(matchedId);
  if (!target) {
    issues.push('missing_target');
  } else {
    if (target.deleted) issues.push('deleted_target');
    if (target.accountId !== targetAccountId) issues.push('wrong_account');
  }

  const stillACandidate = candidates.some(
    (item) => item.transactionId === matchedId
  );
  if (!stillACandidate && issues.length === 0) {
    issues.push('invalidated_decision');
  }

  return { issues, acceptedMatchValid: issues.length === 0 };
};

const indexBy = (
  transactions: readonly MatchTargetFact[],
  keyOf: (transaction: MatchTargetFact) => string | null
): Map<string, number[]> => {
  const index = new Map<string, number[]>();
  transactions.forEach((transaction, position) => {
    const key = keyOf(transaction);
    if (key === null) return;
    const positions = index.get(key) ?? [];
    positions.push(position);
    index.set(key, positions);
  });
  return index;
};

interface ImportMatchEvaluationContext {
  targetAccountId: string;
  transactionsById: ReadonlyMap<string, MatchTargetFact>;
  candidateTransactions: readonly MatchTargetFact[];
  txDescriptions: ReadonlyMap<string, string>;
  byExternalId: ReadonlyMap<string, readonly number[]>;
  byTypeDate: ReadonlyMap<string, readonly number[]>;
  byTypeAmount: ReadonlyMap<string, readonly number[]>;
  collisions: ReadonlyMap<string, string[]>;
  selectedIds: ReadonlySet<string>;
}

const toMatchEvaluationContext = (
  matchRows: readonly ImportMatchDraftRow[],
  options: EvaluateImportMatchesOptions
): ImportMatchEvaluationContext => {
  const candidateTransactions = options.existingTransactions.filter(
    (transaction) =>
      !transaction.deleted && transaction.accountId === options.targetAccountId
  );
  return {
    targetAccountId: options.targetAccountId,
    transactionsById: new Map(
      options.existingTransactions.map((transaction) => [
        transaction.id,
        transaction,
      ])
    ),
    candidateTransactions,
    txDescriptions: new Map(
      candidateTransactions.map((transaction) => [
        transaction.id,
        importMatchTransactionDescription(transaction),
      ])
    ),
    byExternalId: indexBy(candidateTransactions, (transaction) => {
      const externalId = transaction.externalId?.trim();
      return externalId ? externalId : null;
    }),
    byTypeDate: indexBy(
      candidateTransactions,
      (transaction) => `${transaction.type}|${transaction.date}`
    ),
    byTypeAmount: indexBy(
      candidateTransactions,
      (transaction) => `${transaction.type}|${transaction.amount}`
    ),
    collisions: collisionGroups(matchRows),
    selectedIds: new Set(
      matchRows.filter((row) => row.selectedForImport).map((row) => row.id)
    ),
  };
};

/**
 * Candidates come from transactions sharing the row external ID, type+date,
 * or type+amount. Classification can only match through one of those gates
 * (external ID, same date, or same amount), so bucket lookup returns the same
 * candidates as scanning every transaction.
 */
const classifyCandidates = (
  ctx: ImportMatchEvaluationContext,
  row: ImportMatchDraftRow
): ImportMatchCandidate[] => {
  const facts = importMatchRowFacts(row);
  const candidatePositions = new Set<number>();
  const addBucket = (bucket: readonly number[] | undefined) => {
    for (const position of bucket ?? []) candidatePositions.add(position);
  };
  if (facts.externalId) addBucket(ctx.byExternalId.get(facts.externalId));
  if (facts.type && facts.date) {
    addBucket(ctx.byTypeDate.get(`${facts.type}|${facts.date}`));
  }
  if (facts.type && facts.amount != null) {
    addBucket(ctx.byTypeAmount.get(`${facts.type}|${facts.amount}`));
  }
  return [...candidatePositions]
    .sort((left, right) => left - right)
    .flatMap((position) => {
      const transaction = ctx.candidateTransactions[position];
      const match = classifyAgainstTransaction(
        facts,
        transaction,
        ctx.txDescriptions.get(transaction.id) ?? ''
      );
      return match ? [match] : [];
    });
};

const evaluateMatchRow = (
  ctx: ImportMatchEvaluationContext,
  row: ImportMatchDraftRow
): ImportMatchEvaluation => {
  const classified = classifyCandidates(ctx, row);

  const exactMatches = classified.filter((item) =>
    isExactImportMatchKind(item.kind)
  );
  const advisoryCandidates = classified.filter(
    (item) => !isExactImportMatchKind(item.kind)
  );
  const exactCandidate =
    exactMatches.length === 1 ? (exactMatches[0] ?? null) : null;
  const collisionRowIds = ctx.collisions.get(row.id) ?? [];
  const issues: ImportMatchIssue[] = [];

  if (exactMatches.length > 1) {
    issues.push('ambiguous_exact');
  }

  const decision = savedDecisionIssues(
    row,
    ctx.targetAccountId,
    ctx.transactionsById,
    classified
  );
  issues.push(...decision.issues);

  const selectedInCollisionGroup =
    (row.selectedForImport ? 1 : 0) +
    collisionRowIds.filter((id) => ctx.selectedIds.has(id)).length;
  // Unresolved until exactly one member is selected. Unselected members stay
  // needs_review (amber) without blocking Continue for other ready rows.
  if (collisionRowIds.length > 0 && selectedInCollisionGroup !== 1) {
    issues.push('collision');
  }

  if (
    !row.reviewMatchDismissed &&
    !row.reviewMatchedTransactionId &&
    advisoryCandidates.length > 0 &&
    exactCandidate === null
  ) {
    issues.push('advisory_unresolved');
  }

  const savedCandidate = classified.find(
    (item) => item.transactionId === row.reviewMatchedTransactionId
  );
  const acceptedMatch =
    row.selectedForImport && decision.acceptedMatchValid && savedCandidate
      ? {
          transactionId: savedCandidate.transactionId,
          kind: savedCandidate.kind,
        }
      : null;

  return {
    candidates: classified,
    exactCandidate,
    advisoryCandidates,
    collisionRowIds,
    acceptedMatch,
    acceptedMatchValid: decision.acceptedMatchValid,
    issues,
  };
};

/** Derive match candidates, collisions, and accepted-match decisions for a draft. */
export const evaluateImportMatches = (
  rows: readonly ImportMatchDraftRowSource[],
  options: EvaluateImportMatchesOptions
): Map<string, ImportMatchEvaluation> => {
  const matchRows = rows.map(toImportMatchDraftRow);
  const ctx = toMatchEvaluationContext(matchRows, options);
  const results = new Map<string, ImportMatchEvaluation>();

  for (const row of matchRows) {
    results.set(row.id, evaluateMatchRow(ctx, row));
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

/**
 * Derive the match evaluation for one row in a draft.
 *
 * Sibling rows are required context. Collision groups and duplicate
 * accepted targets are draft-level facts, so evaluating the row alone
 * would miss those issues. Returns the same evaluation
 * `evaluateImportMatches` assigns the row.
 */
export const evaluateImportMatchForRow = (
  rowId: string,
  rows: readonly ImportMatchDraftRowSource[],
  options: EvaluateImportMatchesOptions
): ImportMatchEvaluation => {
  const matchRows = rows.map(toImportMatchDraftRow);
  const ctx = toMatchEvaluationContext(matchRows, options);
  const row = matchRows.find((candidate) => candidate.id === rowId)!;
  const evaluation = evaluateMatchRow(ctx, row);

  const acceptedTransactionId = evaluation.acceptedMatch?.transactionId;
  if (acceptedTransactionId) {
    const claimedBySibling = matchRows.some(
      (sibling) =>
        sibling.id !== row.id &&
        sibling.reviewMatchedTransactionId === acceptedTransactionId &&
        evaluateMatchRow(ctx, sibling).acceptedMatch?.transactionId ===
          acceptedTransactionId
    );
    if (claimedBySibling) {
      evaluation.issues.push('duplicate_target');
    }
  }

  return evaluation;
};
