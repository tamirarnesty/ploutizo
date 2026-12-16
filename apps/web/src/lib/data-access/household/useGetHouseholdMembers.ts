import { orgMemberSchema } from '@ploutizo/validators';
import { defineListQuery } from '@/lib/data-access/defineListQuery';

const list = defineListQuery({
  queryKey: ['members'],
  path: '/api/households/members',
  itemSchema: orgMemberSchema,
});

export const fetchHouseholdMembers = list.fetch;
export const householdMembersQueryOptions = list.queryOptions;
export const useGetHouseholdMembers = list.useQuery;
