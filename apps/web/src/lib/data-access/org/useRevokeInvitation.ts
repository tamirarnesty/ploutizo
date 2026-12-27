import type { PendingInvitation } from '@ploutizo/validators';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiSend } from '@/lib/queryClient';
import { orgInvitationsQueryKey } from './useGetOrgInvitations';

export const useRevokeInvitation = () =>
  useOptimisticListMutation<PendingInvitation, string>({
    queryKey: orgInvitationsQueryKey,
    mutationFn: (invitationId: string) =>
      apiSend(`/api/households/invitations/${invitationId}`, {
        method: 'DELETE',
      }),
    failureMessage: "Couldn't revoke the invitation. Try again.",
    updateCache: (items, invitationId) =>
      items.filter((i) => i.id !== invitationId),
  });
