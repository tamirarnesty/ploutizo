import { createFileRoute } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { isHouseholdLoaderReady } from '@/lib/access/household-loader-ready';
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
  loader: async ({ context }) => {
    if (!(await isHouseholdLoaderReady(context))) {
      return;
    }
    await context.queryClient.ensureQueryData(accountsQueryOptions());
  },
  component: Accounts,
});
