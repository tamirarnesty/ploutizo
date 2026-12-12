import { createFileRoute } from '@tanstack/react-router';
import { History } from 'lucide-react';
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
  component: ImportHistoryPage,
});
