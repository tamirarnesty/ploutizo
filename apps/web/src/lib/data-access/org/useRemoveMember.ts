import type { OrgMember } from '@ploutizo/validators';
import { householdMembersQueryOptions } from '@/lib/data-access/household/useGetHouseholdMembers';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiSend } from '@/lib/queryClient';

export const useRemoveMember = () =>
  useOptimisticListMutation<OrgMember, string>({
    queryKey: householdMembersQueryOptions.queryKey,
    mutationFn: (memberId: string) =>
      apiSend(`/api/households/members/${memberId}`, {
        method: 'DELETE',
      }),
    failureMessage: "Couldn't remove the member. Try again.",
    updateCache: (items, memberId) => items.filter((m) => m.id !== memberId),
  });
