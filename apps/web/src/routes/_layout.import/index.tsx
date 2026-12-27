import { createFileRoute } from '@tanstack/react-router';
import { loadForPage } from '@/lib/data-access/loadForPage';
import {
  activeImportDraftsQueryOptions,
  importHistoryPageQueryOptions,
  importTargetsQueryOptions,
} from '@/lib/data-access/imports';
import { Import } from '../../components/imports/hub/Import';

export const Route = createFileRoute('/_layout/import/')({
  loader: ({ context }) =>
    Promise.all([
      loadForPage(context.queryClient, importTargetsQueryOptions),
      loadForPage(context.queryClient, importHistoryPageQueryOptions()),
      // Always asked again: a draft may have been finished elsewhere.
      loadForPage(context.queryClient, activeImportDraftsQueryOptions, 0),
    ]),
  component: Import,
});
