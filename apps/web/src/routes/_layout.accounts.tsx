import { createFileRoute } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { loadForPage } from '@/lib/data-access/loadForPage';
import { accountsQueryOptions } from '@/lib/data-access/accounts';
import { Accounts } from '../components/accounts/Accounts';

export const Route = createFileRoute('/_layout/accounts')({
  staticData: {
    nav: {
      label: 'Accounts',
      icon: CreditCard,
      keywords: ['accounts', 'cards', 'credit'],
      order: 3,
    },
  },
  loader: ({ context }) =>
    loadForPage(context.queryClient, accountsQueryOptions()),
  component: Accounts,
});
