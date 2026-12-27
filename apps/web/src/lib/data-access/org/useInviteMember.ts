import { useMutation, useQueryClient } from '@tanstack/react-query';
import { householdMembersQueryOptions } from '@/lib/data-access/household/useGetHouseholdMembers';
import { apiSend } from '@/lib/queryClient';
import { orgInvitationsQueryKey } from './useGetOrgInvitations';

export const useInviteMember = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (email: string) =>
      apiSend('/api/households/invitations', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: householdMembersQueryOptions.queryKey,
      });
      void qc.invalidateQueries({ queryKey: orgInvitationsQueryKey });
    },
  });
};
