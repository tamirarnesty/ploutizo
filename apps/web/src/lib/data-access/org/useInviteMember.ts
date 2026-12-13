import { useQueryClient } from '@tanstack/react-query';
import { useHouseholdMutation } from '@/lib/data-access/useHouseholdQuery';
import { apiSend } from '@/lib/queryClient';

export const useInviteMember = () => {
  const qc = useQueryClient();
  return useHouseholdMutation({
    mutationFn: (email: string) =>
      apiSend('/api/households/invitations', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['members'] }),
        qc.invalidateQueries({ queryKey: ['invitations'] }),
      ]);
    },
  });
};
