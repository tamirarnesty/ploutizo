import type { ImportMatchDraftRow, MatchTargetFact } from '@ploutizo/types';
import {
  canBeSamePurchase,
  classifyAgainstTransaction,
  importMatchRowFacts,
  importMatchTarget,
} from './classify';
import { IMPORT_MATCH_NEAR_AMOUNT_CENTS } from './types';
import type { ClassifiedImportMatch, ImportMatchRowFacts } from './classify';
import type { ImportMatchCandidate } from './types';

export interface ImportMatchAssignments {
  /** Saved choices and automatic matches. */
  matched: ReadonlyMap<string, ImportMatchCandidate>;
  advisory: ReadonlyMap<string, ImportMatchCandidate[]>;
}

interface RowFacts {
  row: ImportMatchDraftRow;
  facts: ImportMatchRowFacts;
}

const groupBy = <T>(items: readonly T[], keyOf: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
};

/** Same order on the server and in the browser, whatever order facts load in. */
const byDateThenId = (left: MatchTargetFact, right: MatchTargetFact) =>
  left.date.localeCompare(right.date) || left.id.localeCompare(right.id);

const isPurchaseMatch = ({ candidate }: ClassifiedImportMatch) =>
  candidate.kind === 'identity' || candidate.kind === 'same_place';

const isSettlementMatch = ({ candidate }: ClassifiedImportMatch) =>
  candidate.kind === 'identity' || candidate.kind === 'settlement';

/** Exact pairs: nothing about another line should move them. */
const isSameDay = ({ days }: ClassifiedImportMatch) => days === 0;

/**
 * Pair statement lines with recorded transactions, each transaction with one
 * line at most. In order: choices already saved, bank references, then the
 * amount and date rules. Rows come in file order, which settles ties.
 */
export const assignImportMatches = (
  rows: readonly ImportMatchDraftRow[],
  transactions: readonly MatchTargetFact[]
): ImportMatchAssignments => {
  const targets = [...transactions].sort(byDateThenId).map(importMatchTarget);
  const targetsById = new Map(
    targets.map((target) => [target.transaction.id, target])
  );
  const targetsByReference = new Map(
    targets.flatMap((target) =>
      target.externalId ? [[target.externalId, target] as const] : []
    )
  );
  const targetsByAmount = groupBy(
    targets,
    ({ transaction }) => `${transaction.type}|${transaction.amount}`
  );
  const targetsByDate = groupBy(
    targets,
    ({ transaction }) => `${transaction.type}|${transaction.date}`
  );

  const matched = new Map<string, ImportMatchCandidate>();
  const advisory = new Map<string, ImportMatchCandidate[]>();
  const claimed = new Set<string>();

  const claim = (rowId: string, candidate: ImportMatchCandidate) => {
    matched.set(rowId, candidate);
    claimed.add(candidate.transactionId);
  };

  const rowFacts = rows.map((row) => ({
    row,
    facts: importMatchRowFacts(row),
  }));

  // Of lines sharing a bank reference, only the one picked takes a transaction.
  // Another copy holding it would leave the picked line to add it again.
  const pickedReferences = new Set(
    rowFacts.flatMap(({ row, facts }) =>
      row.selectedForImport && facts.externalId ? [facts.externalId] : []
    )
  );
  const isPassedOverCopy = ({ row, facts }: RowFacts) =>
    !row.selectedForImport && pickedReferences.has(facts.externalId ?? '');
  const inPlay = rowFacts.filter((entry) => !isPassedOverCopy(entry));

  for (const { row, facts } of inPlay) {
    const savedTarget = targetsById.get(row.reviewMatchedTransactionId ?? '');
    const savedMatch =
      savedTarget && classifyAgainstTransaction(facts, savedTarget);
    if (savedMatch) {
      claim(row.id, savedMatch.candidate);
      continue;
    }

    const referenceTarget = targetsByReference.get(facts.externalId ?? '');
    const reference =
      referenceTarget && classifyAgainstTransaction(facts, referenceTarget);
    if (reference) claim(row.id, reference.candidate);
  }

  const unmatched = inPlay.filter(({ row }) => !matched.has(row.id));

  const sameAmount = ({ facts }: RowFacts): ClassifiedImportMatch[] =>
    (targetsByAmount.get(`${facts.type}|${facts.amount}`) ?? []).flatMap(
      (target) => {
        if (!canBeSamePurchase(facts, target)) return [];
        const match = classifyAgainstTransaction(facts, target);
        return match ? [match] : [];
      }
    );
  const sameAmountByRow = new Map(
    unmatched.map((entry) => [entry.row.id, sameAmount(entry)])
  );
  const available = (rowId: string) =>
    (sameAmountByRow.get(rowId) ?? []).filter(
      ({ candidate }) => !claimed.has(candidate.transactionId)
    );

  // A row with a saved choice keeps it, even one that no longer fits.
  const undecided = unmatched.filter(
    ({ row }) => !row.reviewMatchedTransactionId && !row.reviewMatchDismissed
  );

  const purchaseMatches = new Map(
    undecided
      .filter(({ facts }) => facts.type !== 'settlement')
      .map(({ row }) => [row.id, available(row.id).filter(isPurchaseMatch)])
  );
  const closestPairs = [...purchaseMatches]
    .flatMap(([rowId, matches]) => matches.map((match) => ({ rowId, match })))
    .sort(
      (left, right) =>
        Number(right.match.candidate.kind === 'identity') -
          Number(left.match.candidate.kind === 'identity') ||
        left.match.days - right.match.days
    );
  const pairedRows = new Map<
    string,
    { rowId: string; match: ClassifiedImportMatch }
  >();
  const pairPurchase = (rowId: string, match: ClassifiedImportMatch) => {
    claim(rowId, match.candidate);
    pairedRows.set(match.candidate.transactionId, { rowId, match });
  };
  for (const { rowId, match } of closestPairs) {
    if (matched.has(rowId) || claimed.has(match.candidate.transactionId)) {
      continue;
    }
    pairPurchase(rowId, match);
  }

  /**
   * The closest pairs can leave a line without the only purchase it fits. Give
   * it that one when the line holding it fits another.
   */
  const makeRoom = (rowId: string, tried: Set<string>): boolean =>
    (purchaseMatches.get(rowId) ?? []).some((match) => {
      const { transactionId } = match.candidate;
      if (tried.has(transactionId)) return false;
      tried.add(transactionId);
      const holder = pairedRows.get(transactionId);
      if (holder && (isSameDay(holder.match) || !makeRoom(holder.rowId, tried)))
        return false;
      pairPurchase(rowId, match);
      return true;
    });
  for (const rowId of purchaseMatches.keys()) {
    if (!matched.has(rowId)) makeRoom(rowId, new Set());
  }

  /**
   * Claim the closest settlement that is some line's only fit, then look
   * again, because each claim can leave another line with one fit. Lines that
   * still have several are left to ask.
   */
  const claimOnlyFits = (settlements: readonly RowFacts[]) => {
    for (;;) {
      const closest = settlements
        .filter(({ row }) => !matched.has(row.id))
        .flatMap(({ row }) => {
          const fits = available(row.id).filter(isSettlementMatch);
          return fits.length === 1 ? [{ rowId: row.id, match: fits[0] }] : [];
        })
        .sort((left, right) => left.match.days - right.match.days)
        .at(0);
      if (!closest) return;
      claim(closest.rowId, closest.match.candidate);
    }
  };
  const settlementsByAmount = groupBy(
    undecided.filter(({ facts }) => facts.type === 'settlement'),
    ({ facts }) => String(facts.amount)
  );
  for (const settlements of settlementsByAmount.values()) {
    claimOnlyFits(settlements);
  }

  const nearAmount = ({ facts }: RowFacts): ClassifiedImportMatch[] =>
    (targetsByDate.get(`${facts.type}|${facts.date}`) ?? []).flatMap(
      (target) => {
        const { id, amount } = target.transaction;
        if (facts.amount === null || amount === facts.amount) return [];
        if (Math.abs(amount - facts.amount) > IMPORT_MATCH_NEAR_AMOUNT_CENTS) {
          return [];
        }
        if (claimed.has(id) || !canBeSamePurchase(facts, target)) return [];
        const match = classifyAgainstTransaction(facts, target);
        return match ? [match] : [];
      }
    );

  for (const entry of unmatched) {
    const { row } = entry;
    if (matched.has(row.id)) continue;
    const matches = available(row.id);
    const close = matches.filter(
      ({ candidate }) => candidate.kind !== 'distant_settlement'
    );
    const offered = [
      ...(close.length > 0 ? close : matches),
      ...nearAmount(entry),
    ].sort((left, right) => left.days - right.days);
    advisory.set(
      row.id,
      offered.map(({ candidate }) => candidate)
    );
  }

  return { matched, advisory };
};
