import { createFileRoute } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { whenHouseholdLoaderReady } from '@/lib/access/household-loader-ready';
import { importHistoryInfiniteQueryOptions } from '@/lib/data-access/imports';
import { ImportHistoryPage } from '../../components/imports/hub/ImportHistoryPage';

export const Route = createFileRoute('/_layout/import/history')({
  staticData: {
    nav: {
      label: 'Import History',
      icon: History,
      keywords: ['import', 'history'],
      order: 0,
    },
  },
  loader: ({ context }) =>
    whenHouseholdLoaderReady(context, () =>
      context.queryClient.prefetchInfiniteQuery(
        importHistoryInfiniteQueryOptions
      )
    ),
  component: ImportHistoryPage,
});
