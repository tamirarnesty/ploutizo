import { Outlet, createFileRoute } from '@tanstack/react-router';
import { FileUp } from 'lucide-react';

export const Route = createFileRoute('/_layout/import')({
  staticData: {
    nav: {
      label: 'Import',
      icon: FileUp,
      keywords: ['import', 'upload', 'csv', 'file'],
      order: 2,
    },
  },
  component: Outlet,
});
