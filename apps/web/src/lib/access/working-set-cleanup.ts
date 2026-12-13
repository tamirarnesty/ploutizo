import { endImportDraftReviewRuntime } from '@/lib/data-access/imports/releaseImportDraftReviewRuntime';
import { endImportDraftRowsCollections } from '@/lib/data-access/imports/getImportDraftRowsCollection';
import { endImportDraftSessionCollections } from '@/lib/data-access/imports/importDraftSessionCollections';
import { clearAllPendingImportDraftPatchStores } from '@/lib/data-access/imports/pendingImportDraftPatches';
import { registerWorkingSetCleanup } from './working-set-registry';

registerWorkingSetCleanup(endImportDraftReviewRuntime);
registerWorkingSetCleanup(() => {
  void endImportDraftRowsCollections();
});
registerWorkingSetCleanup(() => {
  void endImportDraftSessionCollections();
});
registerWorkingSetCleanup(() => {
  void clearAllPendingImportDraftPatchStores();
});
