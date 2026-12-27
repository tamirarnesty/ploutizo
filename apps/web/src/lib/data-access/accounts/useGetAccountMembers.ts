import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { accountMemberSchema, dataEnvelope } from '@ploutizo/validators';
import type { AccountMember } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';
import type { UseQueryResult } from '@tanstack/react-query';

export const fetchAccountMembers = async (
  accountId: string,
  signal?: AbortSignal
): Promise<AccountMember[]> => {
  const r = await apiFetch(
    `/api/accounts/${accountId}/members`,
    dataEnvelope(z.array(accountMemberSchema)),
    { signal }
  );
  return r.data;
};

export const accountMembersQueryKey = (accountId: string | null) =>
  ['account-members', accountId] as const;

export const useGetAccountMembers = (
  accountId: string | null
): UseQueryResult<AccountMember[]> => {
  return useQuery({
    queryKey: accountMembersQueryKey(accountId),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchAccountMembers(accountId as string, signal),
    enabled: accountId !== null,
  });
};
