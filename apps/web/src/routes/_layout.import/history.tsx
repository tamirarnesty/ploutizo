import { createFileRoute } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { importHistoryInfiniteQueryOptions } from '@/lib/data-access/imports';
import { loadInfiniteForPage } from '@/lib/data-access/loadForPage';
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
    loadInfiniteForPage(context.queryClient, importHistoryInfiniteQueryOptions),
  component: ImportHistoryPage,
});
