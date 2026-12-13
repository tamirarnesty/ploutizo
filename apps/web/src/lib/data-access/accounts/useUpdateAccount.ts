import { useQueryClient } from '@tanstack/react-query';
import { accountSchema, dataEnvelope } from '@ploutizo/validators';
import type { Account } from '@ploutizo/validators';
import { invalidateImportTargetsQuery } from '@/lib/data-access/imports/invalidateImportTargetsQuery';
import { useOptimisticListMutation } from '@/lib/data-access/optimisticListMutation';
import { apiFetch } from '@/lib/queryClient';
import { accountMembersQueryKey } from './useGetAccountMembers';
import { accountsQueryRootKey } from './useGetAccounts';

interface UpdateAccountBody {
  name?: string;
  type?: string;
  institutionId?: string | null;
  lastFour?: string | null;
  statementDueDay?: number | null;
  memberIds?: string[];
}

export const updateAccount = async (
  id: string,
  body: UpdateAccountBody
): Promise<Account> => {
  const r = await apiFetch(`/api/accounts/${id}`, dataEnvelope(accountSchema), {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return r.data;
};

export const useUpdateAccount = (id: string) => {
  const qc = useQueryClient();
  return useOptimisticListMutation<Account, UpdateAccountBody, Account>({
    queryKey: accountsQueryRootKey,
    mutationFn: (body) => updateAccount(id, body),
    updateCache: (items, body) =>
      items.map((a) =>
        a.id === id
          ? ({
              ...a,
              name: body.name ?? a.name,
              type: body.type ?? a.type,
              institutionId:
                body.institutionId !== undefined
                  ? body.institutionId
                  : a.institutionId,
              lastFour:
                body.lastFour !== undefined ? body.lastFour : a.lastFour,
              statementDueDay:
                body.statementDueDay !== undefined
                  ? body.statementDueDay
                  : a.statementDueDay,
            } as Account)
          : a
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: accountMembersQueryKey(id) });
      invalidateImportTargetsQuery(qc);
    },
  });
};
