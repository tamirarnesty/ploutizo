import { cancelScheduledImportDraftWorkingCopyRederive } from './importDraftRowOptimisticPatch';
import { deleteImportDraftReviewRuntime } from './importDraftReviewRuntime';
import { getReviewPersistence } from './reviewPersistence';

/** Review persistence, evaluations, and debounced rederive for one draft. */
export const releaseImportDraftReviewRuntime = (draftId: string) => {
  cancelScheduledImportDraftWorkingCopyRederive(draftId);
  getReviewPersistence(draftId).release();
  deleteImportDraftReviewRuntime(draftId);
};
