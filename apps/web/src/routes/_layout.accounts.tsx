import { createFileRoute } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { useEffect, useState } from 'react';
import { whenHouseholdLoaderReady } from '@/lib/access/household-loader-ready';
import { accountsQueryOptions } from '@/lib/data-access/accounts';
import { Accounts } from '../components/accounts/Accounts';

const MovingAccounts = () => {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      {late ? <p className="p-6">Late banner</p> : null}
      <Accounts />
    </>
  );
};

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
    whenHouseholdLoaderReady(context, () =>
      context.queryClient.ensureQueryData(accountsQueryOptions())
    ),
  component: MovingAccounts,
});
