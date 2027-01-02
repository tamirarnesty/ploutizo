import { createFileRoute } from '@tanstack/react-router';
import { StatementReviewPage } from '@/components/imports/statements/grid/StatementReviewPage';
import { accountsQueryOptions } from '@/lib/data-access/accounts';
import { categoriesQueryOptions } from '@/lib/data-access/categories';
import { householdMembersQueryOptions } from '@/lib/data-access/household';
import { statementImportQueryOptions } from '@/lib/data-access/imports';
import { loadForPage } from '@/lib/data-access/loadForPage';

const StatementReviewRoute = () => {
  const { importId } = Route.useParams();
  return <StatementReviewPage key={importId} importId={importId} />;
};

export const Route = createFileRoute('/_layout/new-import/$importId')({
  // A phone gets a list and a desktop a sheet, and the server can't tell them apart.
  ssr: false,
  staticData: { mainContentLayout: 'viewport', foldsSidebar: true },
  loader: ({ context: { queryClient }, params }) => {
    // The page draws grey rows while these load.
    void loadForPage(
      queryClient,
      statementImportQueryOptions(params.importId),
      0
    );
    void loadForPage(queryClient, categoriesQueryOptions);
    void loadForPage(queryClient, householdMembersQueryOptions);
    void loadForPage(queryClient, accountsQueryOptions(true));
  },
  component: StatementReviewRoute,
});
