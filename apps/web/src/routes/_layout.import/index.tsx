import { createFileRoute } from '@tanstack/react-router';
import { whenHouseholdLoaderReady } from '@/lib/access/household-loader-ready';
import {
  activeImportDraftsQueryOptions,
  importHistoryPageQueryOptions,
  importTargetsQueryOptions,
} from '@/lib/data-access/imports';
import { Import } from '../../components/imports/hub/Import';

export const Route = createFileRoute('/_layout/import/')({
  loader: ({ context }) =>
    whenHouseholdLoaderReady(context, () =>
      Promise.all([
        context.queryClient.ensureQueryData(importTargetsQueryOptions),
        context.queryClient.ensureQueryData(importHistoryPageQueryOptions()),
        context.queryClient.fetchQuery({
          ...activeImportDraftsQueryOptions,
          staleTime: 0,
        }),
      ])
    ),
  component: Import,
});
