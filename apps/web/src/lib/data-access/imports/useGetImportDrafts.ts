import { importDraftSummarySchema } from '@ploutizo/validators';
import type { ImportDraftSummary } from '@ploutizo/validators';
import { defineListQuery } from '@/lib/data-access/defineListQuery';
import { useHouseholdQuery } from '@/lib/data-access/useHouseholdQuery';
import { activeImportDraftsQueryKey } from './queryKeys';
import type { UseQueryResult } from '@tanstack/react-query';

const list = defineListQuery({
  queryKey: activeImportDraftsQueryKey,
  path: '/api/imports/drafts',
  itemSchema: importDraftSummarySchema,
});

export const fetchActiveImportDrafts = list.fetch;
export const activeImportDraftsQueryOptions = list.queryOptions;

type UseGetImportDraftsOptions = {
  enabled?: boolean;
};

export const useGetImportDrafts = (
  options?: UseGetImportDraftsOptions
): UseQueryResult<ImportDraftSummary[]> => {
  return useHouseholdQuery({
    ...list.queryOptions,
    enabled: options?.enabled ?? true,
  });
};
