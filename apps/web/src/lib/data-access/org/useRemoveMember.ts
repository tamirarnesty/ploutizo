import type { OrgMember } from '@ploutizo/validators';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiSend } from '@/lib/queryClient';

export const useRemoveMember = () =>
  useOptimisticListMutation<OrgMember, string>({
    queryKey: ['members'],
    mutationFn: (memberId: string) =>
      apiSend(`/api/households/members/${memberId}`, {
        method: 'DELETE',
      }),
    updateCache: (items, memberId) => items.filter((m) => m.id !== memberId),
  });
