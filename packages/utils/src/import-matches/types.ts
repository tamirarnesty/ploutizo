export type ImportMatchKind =
  | 'external_id'
  | 'identity'
  | 'same_place'
  | 'different_name'
  | 'settlement'
  | 'distant_settlement'
  | 'near_amount';

/** A recorded settlement this close to its statement line matches by itself. */
export const IMPORT_MATCH_SETTLEMENT_DAYS = 7;
/** A recorded settlement further away than that, up to this many days, asks. */
export const IMPORT_MATCH_DISTANT_SETTLEMENT_DAYS = 14;
/** Purchases and refunds: the gap between buying something and its billing. */
export const IMPORT_MATCH_PURCHASE_DAYS = 3;
export const IMPORT_MATCH_NEAR_AMOUNT_CENTS = 100;
export const IMPORT_MATCH_FUZZY_DESCRIPTION_MIN_SIMILARITY = 0.5;

export type ImportMatchIssue =
  | 'collision'
  | 'invalidated_decision'
  | 'advisory_unresolved'
  | 'missing_target'
  | 'wrong_account'
  | 'deleted_target'
  | 'duplicate_target';

export interface ImportMatchCandidate {
  transactionId: string;
  kind: ImportMatchKind;
  explanation: string;
  /** The recorded transaction, so a person can tell several apart. */
  description: string;
  date: string;
  amount: number;
}

export interface ImportAcceptedMatch {
  transactionId: string;
  kind: ImportMatchKind;
}

export interface ImportMatchEvaluation {
  /** The saved choice, while it still fits the row. */
  savedCandidate: ImportMatchCandidate | null;
  /** The transaction this row matches without asking. */
  autoCandidate: ImportMatchCandidate | null;
  /** Possible matches that only a person can confirm, closest date first. */
  advisoryCandidates: ImportMatchCandidate[];
  collisionRowIds: string[];
  /** What a selected row is recorded as. */
  acceptedMatch: ImportAcceptedMatch | null;
  acceptedMatchValid: boolean;
  /** Unresolved match reasons. Drives the `match` status blocker. */
  issues: ImportMatchIssue[];
}
