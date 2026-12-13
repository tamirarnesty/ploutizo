import { createFileRoute } from '@tanstack/react-router';
import { isHouseholdLoaderReady } from '@/lib/access/household-loader-ready';
import { getImportDraftRowsCollection } from '../../../lib/data-access/imports';
import { accountsQueryOptions } from '../../../lib/data-access/accounts';
import { ImportReview } from '../../../components/imports/review/ImportReview';

const ImportReviewRoute = () => {
  const { draftId } = Route.useParams();
  return <ImportReview draftId={draftId} />;
};

export const Route = createFileRoute('/_layout/import/$draftId/')({
  /**
   * TanStack DB collections are client-only. Preloading the rows collection
   * fetches the draft and fans meta plus facts into session collections
   * before the route renders.
   */
  loader: async ({ context, params }) => {
    if (!(await isHouseholdLoaderReady(context))) {
      return;
    }
    await context.queryClient.ensureQueryData(accountsQueryOptions(true));
    if (!import.meta.env.SSR) {
      await getImportDraftRowsCollection(params.draftId)
        .preload()
        .catch(() => undefined);
    }
  },
  component: ImportReviewRoute,
});
