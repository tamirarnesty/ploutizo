import { differenceInCalendarDays } from 'date-fns';
import type {
  ImportMatchDraftRow,
  ImportTransactionType,
  MatchTargetFact,
} from '@ploutizo/types';
import { resolveReviewedImportValues } from '../reviewed-import-values';
import {
  importDescriptionsAreSimilar,
  importDescriptionsNameSamePlace,
  normalizeImportMatchDescription,
} from './description';
import {
  IMPORT_MATCH_DISTANT_SETTLEMENT_DAYS,
  IMPORT_MATCH_NEAR_AMOUNT_CENTS,
  IMPORT_MATCH_PURCHASE_DAYS,
  IMPORT_MATCH_SETTLEMENT_DAYS,
} from './types';
import type { ImportMatchCandidate, ImportMatchKind } from './types';

const MATCH_EXPLANATIONS: Record<ImportMatchKind, string> = {
  external_id: 'Exact external ID match on this card.',
  identity: 'Exact match on type, date, amount, and original description.',
  same_place: `Same place and amount, within ${IMPORT_MATCH_PURCHASE_DAYS} days.`,
  different_name: `Same amount within ${IMPORT_MATCH_PURCHASE_DAYS} days, but a different name.`,
  settlement: `Same amount, within ${IMPORT_MATCH_SETTLEMENT_DAYS} days.`,
  distant_settlement: `Same amount, but more than ${IMPORT_MATCH_SETTLEMENT_DAYS} days apart.`,
  near_amount: 'Possible match with a nearby amount on the same date.',
};

export interface ImportMatchRowFacts {
  externalId: string | null;
  type: ImportTransactionType | null;
  date: string | null;
  /** The date in the file, whatever it was changed to in review. */
  lineDate: string | null;
  amount: number | null;
  /** The bank's own wording. */
  description: string;
  /** The bank's wording and the name shown in review. */
  names: string[];
}

export const importMatchRowFacts = (
  row: ImportMatchDraftRow
): ImportMatchRowFacts => {
  const values = resolveReviewedImportValues(row);
  const description = normalizeImportMatchDescription(
    row.sourceDescription ?? row.parsedDescription
  );
  return {
    externalId: row.externalId?.trim() || null,
    type: values.type,
    date: values.date,
    lineDate: row.parsedDate ?? values.date,
    amount: values.amount,
    description,
    names: [description, normalizeImportMatchDescription(values.description)],
  };
};

export interface ImportMatchTarget {
  transaction: MatchTargetFact;
  externalId: string | null;
  description: string;
  names: string[];
}

export const importMatchTarget = (
  transaction: MatchTargetFact
): ImportMatchTarget => {
  const name = normalizeImportMatchDescription(transaction.description);
  const description =
    transaction.rawDescription === null
      ? name
      : normalizeImportMatchDescription(transaction.rawDescription);
  return {
    transaction,
    externalId: transaction.externalId?.trim() || null,
    description,
    names: [description, name],
  };
};

/**
 * Whether the two can be the same purchase at all. Two different bank
 * references can't, nor can a transaction that an earlier import already took
 * from a line with another date.
 */
export const canBeSamePurchase = (
  row: ImportMatchRowFacts,
  { transaction, externalId }: ImportMatchTarget
): boolean =>
  !(row.externalId && externalId) &&
  (transaction.importedLineDates.length === 0 ||
    (row.lineDate !== null &&
      transaction.importedLineDates.includes(row.lineDate)));

export interface ClassifiedImportMatch {
  candidate: ImportMatchCandidate;
  days: number;
}

const settlementKind = (days: number): ImportMatchKind | null => {
  if (days <= IMPORT_MATCH_SETTLEMENT_DAYS) return 'settlement';
  if (days <= IMPORT_MATCH_DISTANT_SETTLEMENT_DAYS) return 'distant_settlement';
  return null;
};

const purchaseKind = (
  row: ImportMatchRowFacts,
  target: ImportMatchTarget,
  days: number
): ImportMatchKind | null => {
  if (days > IMPORT_MATCH_PURCHASE_DAYS) return null;
  const samePlace = row.names.some((name) =>
    target.names.some((other) => importDescriptionsNameSamePlace(name, other))
  );
  return samePlace ? 'same_place' : 'different_name';
};

const matchKind = (
  row: ImportMatchRowFacts,
  target: ImportMatchTarget,
  days: number
): ImportMatchKind | null => {
  const amountDiff = Math.abs(target.transaction.amount - (row.amount ?? 0));
  if (amountDiff > 0) {
    return days === 0 &&
      amountDiff <= IMPORT_MATCH_NEAR_AMOUNT_CENTS &&
      importDescriptionsAreSimilar(row.description, target.description)
      ? 'near_amount'
      : null;
  }
  if (days === 0 && row.description === target.description) return 'identity';
  return row.type === 'settlement'
    ? settlementKind(days)
    : purchaseKind(row, target, days);
};

/** How one statement line relates to one recorded transaction on its card. */
export const classifyAgainstTransaction = (
  row: ImportMatchRowFacts,
  target: ImportMatchTarget
): ClassifiedImportMatch | null => {
  const { transaction } = target;
  const sameReference =
    row.externalId !== null && row.externalId === target.externalId;
  const days =
    row.date === null
      ? 0
      : Math.abs(differenceInCalendarDays(row.date, transaction.date));

  let kind: ImportMatchKind | null = null;
  if (sameReference) {
    kind = 'external_id';
  } else if (
    row.type !== null &&
    row.type === transaction.type &&
    row.date !== null &&
    row.amount !== null
  ) {
    kind = matchKind(row, target, days);
  }
  if (!kind) return null;

  return {
    days,
    candidate: {
      transactionId: transaction.id,
      kind,
      explanation: MATCH_EXPLANATIONS[kind],
      description: transaction.description,
      date: transaction.date,
      amount: transaction.amount,
    },
  };
};
