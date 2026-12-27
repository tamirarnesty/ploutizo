import { createFileRoute } from '@tanstack/react-router';
import { loadForPage } from '@/lib/data-access/loadForPage';
import { getImportDraftRowsCollection } from '../../../lib/data-access/imports';
import { accountsQueryOptions } from '../../../lib/data-access/accounts';
import { householdMembersQueryOptions } from '../../../lib/data-access/household';
import { ImportReview } from '../../../components/imports/review/ImportReview';

const ImportReviewRoute = () => {
  const { draftId } = Route.useParams();
  return <ImportReview draftId={draftId} />;
};

export const Route = createFileRoute('/_layout/import/$draftId/')({
  /**
   * Preloading the rows collection fetches the draft and fans meta plus facts
   * into session collections before the route renders. TanStack DB collections
   * are client-only, as the parent route is.
   */
  loader: async ({ context, params }) => {
    // Only the table needs the members, so the page doesn't wait for them.
    void loadForPage(context.queryClient, householdMembersQueryOptions);
    await Promise.all([
      loadForPage(context.queryClient, accountsQueryOptions(true)),
      getImportDraftRowsCollection(params.draftId)
        .preload()
        .catch(() => undefined),
    ]);
  },
  component: ImportReviewRoute,
});
