export {
  type ImportMatchKind,
  type ImportMatchIssue,
  type ImportMatchCandidate,
  type ImportAcceptedMatch,
  type ImportMatchEvaluation,
} from './types';

export {
  normalizeImportMatchDescription,
  importDescriptionsAreSimilar,
} from './description';

export { collisionGroups } from './collisions';

export {
  collectMatchedTransactionIds,
  importMatchTargetQueryBounds,
  importMatchTargetQueryInput,
  type ImportMatchTargetQueryBounds,
  type ImportMatchTargetQueryInput,
} from './query-bounds';

export {
  evaluateImportMatches,
  resolvedImportMatch,
  withAcceptedImportMatches,
  type EvaluateImportMatchesOptions,
  type ImportMatchDraftRowSource,
} from './evaluate';

export {
  deriveImportMatchReviewUiState,
  type ImportMatchReviewUiState,
} from './review-state';

export { IMPORT_MATCH_ISSUE_COPY } from './presentation';

export { isImportMatchTargetOnAccount } from './targets';
