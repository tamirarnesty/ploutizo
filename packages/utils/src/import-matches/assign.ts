import type { ImportMatchDraftRow, MatchTargetFact } from '@ploutizo/types';
import {
  classifyAgainstTransaction,
  importMatchRowFacts,
  importMatchTarget,
} from './classify';
import { IMPORT_MATCH_NEAR_AMOUNT_CENTS } from './types';
import type { ClassifiedImportMatch, ImportMatchRowFacts } from './classify';
import type { ImportMatchCandidate } from './types';

export interface ImportMatchAssignments {
  saved: ReadonlyMap<string, ImportMatchCandidate>;
  auto: ReadonlyMap<string, ImportMatchCandidate>;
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

  const saved = new Map<string, ImportMatchCandidate>();
  const auto = new Map<string, ImportMatchCandidate>();
  const advisory = new Map<string, ImportMatchCandidate[]>();
  const claimed = new Set<string>();

  const claim = (
    matches: Map<string, ImportMatchCandidate>,
    rowId: string,
    candidate: ImportMatchCandidate
  ) => {
    matches.set(rowId, candidate);
    claimed.add(candidate.transactionId);
  };

  const rowFacts = rows.map((row) => ({
    row,
    facts: importMatchRowFacts(row),
  }));

  for (const { row, facts } of rowFacts) {
    const savedTarget = targetsById.get(row.reviewMatchedTransactionId ?? '');
    const savedMatch =
      savedTarget && classifyAgainstTransaction(facts, savedTarget);
    if (savedMatch) {
      claim(saved, row.id, savedMatch.candidate);
      continue;
    }

    const referenceTarget = targetsByReference.get(facts.externalId ?? '');
    const reference =
      referenceTarget && classifyAgainstTransaction(facts, referenceTarget);
    if (reference) claim(auto, row.id, reference.candidate);
  }

  const unmatched = rowFacts.filter(
    ({ row }) => !saved.has(row.id) && !auto.has(row.id)
  );

  const sameAmount = ({ facts }: RowFacts): ClassifiedImportMatch[] =>
    (targetsByAmount.get(`${facts.type}|${facts.amount}`) ?? []).flatMap(
      (target) => {
        // Two different bank references are two different transactions.
        if (facts.externalId && target.externalId) return [];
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

  const purchasePairs = undecided
    .filter(({ facts }) => facts.type !== 'settlement')
    .flatMap(({ row }) =>
      available(row.id)
        .filter(isPurchaseMatch)
        .map((match) => ({ rowId: row.id, match }))
    )
    .sort(
      (left, right) =>
        Number(right.match.candidate.kind === 'identity') -
          Number(left.match.candidate.kind === 'identity') ||
        left.match.days - right.match.days
    );
  for (const { rowId, match } of purchasePairs) {
    if (auto.has(rowId) || claimed.has(match.candidate.transactionId)) continue;
    claim(auto, rowId, match.candidate);
  }

  /**
   * Claim the closest settlement that is some line's only fit, then look
   * again, because each claim can leave another line with one fit. Lines that
   * still have several are left to ask.
   */
  const claimOnlyFits = (
    settlements: readonly RowFacts[],
    isFit: (match: ClassifiedImportMatch) => boolean
  ) => {
    for (;;) {
      const closest = settlements
        .filter(({ row }) => !auto.has(row.id))
        .flatMap(({ row }) => {
          const fits = available(row.id).filter(isFit);
          return fits.length === 1 ? [{ rowId: row.id, match: fits[0] }] : [];
        })
        .sort((left, right) => left.match.days - right.match.days)
        .at(0);
      if (!closest) return;
      claim(auto, closest.rowId, closest.match.candidate);
    }
  };
  const settlementsByAmount = groupBy(
    undecided.filter(({ facts }) => facts.type === 'settlement'),
    ({ facts }) => String(facts.amount)
  );
  for (const settlements of settlementsByAmount.values()) {
    claimOnlyFits(
      settlements,
      ({ candidate }) => candidate.kind === 'identity'
    );
    claimOnlyFits(settlements, isSettlementMatch);
  }

  const nearAmount = ({ facts }: RowFacts): ClassifiedImportMatch[] =>
    (targetsByDate.get(`${facts.type}|${facts.date}`) ?? []).flatMap(
      (target) => {
        const { id, amount } = target.transaction;
        if (facts.amount === null || amount === facts.amount) return [];
        if (Math.abs(amount - facts.amount) > IMPORT_MATCH_NEAR_AMOUNT_CENTS) {
          return [];
        }
        if (claimed.has(id) || (facts.externalId && target.externalId)) {
          return [];
        }
        const match = classifyAgainstTransaction(facts, target);
        return match ? [match] : [];
      }
    );

  for (const entry of unmatched) {
    const { row } = entry;
    if (auto.has(row.id)) continue;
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

  return { saved, auto, advisory };
};
