import { createFileRoute } from '@tanstack/react-router';
import { Users } from 'lucide-react';
import { loadForPage } from '@/lib/data-access/loadForPage';
import { HouseholdSettings } from '@/components/settings/HouseholdSettings';
import {
  householdMembersQueryOptions,
  householdOverviewQueryOptions,
  householdSettingsQueryOptions,
} from '@/lib/data-access/household';
import { orgInvitationsQueryOptions } from '@/lib/data-access/org';

export const Route = createFileRoute('/_layout/settings/household')({
  staticData: {
    nav: {
      label: 'Household',
      icon: Users,
      keywords: ['settings', 'members', 'household'],
      group: 'settings',
      sidebar: false,
      order: 3,
    },
  },
  loader: ({ context }) =>
    Promise.all([
      loadForPage(context.queryClient, householdOverviewQueryOptions),
      loadForPage(context.queryClient, householdMembersQueryOptions),
      loadForPage(context.queryClient, orgInvitationsQueryOptions),
      loadForPage(context.queryClient, householdSettingsQueryOptions),
    ]),
  component: HouseholdSettings,
});
