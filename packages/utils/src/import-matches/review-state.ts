import type { ImportMatchDraftRow } from '@ploutizo/types';
import type {
  ImportMatchCandidate,
  ImportMatchEvaluation,
  ImportMatchIssue,
} from './types';

export interface ImportMatchReviewUiState {
  issues: ImportMatchIssue[];
  /** The transaction this row matches, chosen or automatic. */
  matched: ImportMatchCandidate | null;
  /** Transactions the person can pick from. */
  offers: ImportMatchCandidate[];
  canDismiss: boolean;
  canClear: boolean;
}

export const deriveImportMatchReviewUiState = (
  row: Pick<
    ImportMatchDraftRow,
    'reviewMatchedTransactionId' | 'reviewMatchDismissed'
  >,
  match: ImportMatchEvaluation | null | undefined
): ImportMatchReviewUiState => {
  const savedMatchIsInvalid =
    Boolean(row.reviewMatchedTransactionId) &&
    match?.acceptedMatchValid === false;
  const matched = match?.savedCandidate ?? match?.autoCandidate ?? null;
  const offers =
    matched || row.reviewMatchDismissed
      ? []
      : (match?.advisoryCandidates ?? []);

  return {
    issues: match?.issues ?? [],
    matched,
    offers,
    // A shared bank reference is proof, so there is nothing to turn down.
    canDismiss: matched ? matched.kind !== 'external_id' : offers.length > 0,
    canClear: savedMatchIsInvalid && offers.length === 0,
  };
};
