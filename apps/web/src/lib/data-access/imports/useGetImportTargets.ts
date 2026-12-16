import { importTargetAccountSchema } from '@ploutizo/validators';
import { defineListQuery } from '@/lib/data-access/defineListQuery';
import { importTargetsQueryKey } from './queryKeys';

const list = defineListQuery({
  queryKey: importTargetsQueryKey,
  path: '/api/imports/targets',
  itemSchema: importTargetAccountSchema,
});

export const fetchImportTargets = list.fetch;
export const importTargetsQueryOptions = list.queryOptions;
export const useGetImportTargets = list.useQuery;
