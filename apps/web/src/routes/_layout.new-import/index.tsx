import { createFileRoute } from '@tanstack/react-router';
import { StatementImportPage } from '@/components/imports/statements/StatementImportPage';
import { importCardsQueryOptions } from '@/lib/data-access/imports';
import { loadForPage } from '@/lib/data-access/loadForPage';

// Not in the menu until it replaces /import.
export const Route = createFileRoute('/_layout/new-import/')({
  loader: ({ context }) => {
    // The page draws its own loading rows, so a file can go in meanwhile.
    void loadForPage(context.queryClient, importCardsQueryOptions, 0);
  },
  component: StatementImportPage,
});
