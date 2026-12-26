import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { dataEnvelope } from '@ploutizo/validators';
import { useHouseholdQuery } from '@/lib/data-access/useHouseholdQuery';
import { apiFetch } from '@/lib/queryClient';
import type { UseQueryResult } from '@tanstack/react-query';

interface DefineListQueryConfig<TItem, TQueryKey extends readonly string[]> {
  queryKey: TQueryKey;
  path: string;
  itemSchema: z.ZodType<TItem>;
}

export const defineListQuery = <
  TItem,
  const TQueryKey extends readonly string[],
>({
  queryKey,
  path,
  itemSchema,
}: DefineListQueryConfig<TItem, TQueryKey>) => {
  const listSchema = dataEnvelope(z.array(itemSchema));

  const fetch = async (signal?: AbortSignal): Promise<TItem[]> => {
    const r = await apiFetch(path, listSchema, { signal });
    return r.data;
  };

  const options = queryOptions({
    queryKey,
    queryFn: ({ signal }) => fetch(signal),
  });

  return {
    queryKey,
    fetch,
    queryOptions: options,
    useQuery: (): UseQueryResult<TItem[]> => useHouseholdQuery(options),
  };
};
