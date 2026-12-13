import { useQueryClient } from '@tanstack/react-query';
import { useHouseholdMutation } from '@/lib/data-access/useHouseholdQuery';
import type {
  HouseholdMutationFunctionContext,
  HouseholdMutationOptions,
} from '@/lib/data-access/useHouseholdQuery';
import type { QueryKey } from '@tanstack/react-query';

type OptimisticListContext<TItem> = {
  snapshots: [QueryKey, TItem[] | undefined][];
};

type OptimisticListMutationConfig<TItem, TVariables, TData, TError> = {
  queryKey: QueryKey;
  mutationFn: (variables: TVariables) => Promise<TData>;
  updateCache: (items: TItem[], variables: TVariables) => TItem[];
} & Omit<
  HouseholdMutationOptions<
    TData,
    TError,
    TVariables,
    OptimisticListContext<TItem>
  >,
  'mutationFn' | 'onMutate'
>;

/**
 * TanStack Query mutation with optimistic list cache update + rollback + invalidate.
 * The query key is a prefix: every cached variant under it (for example accounts
 * with and without archived rows) is updated and snapshotted for rollback.
 */
export const useOptimisticListMutation = <
  TItem,
  TVariables,
  TData = unknown,
  TError = Error,
>(
  config: OptimisticListMutationConfig<TItem, TVariables, TData, TError>
) => {
  const qc = useQueryClient();
  const {
    queryKey,
    mutationFn,
    updateCache,
    onSettled: userOnSettled,
    onError: userOnError,
    ...rest
  } = config;

  return useHouseholdMutation({
    ...rest,
    mutationFn,
    onMutate: async (variables, context: HouseholdMutationFunctionContext) => {
      await qc.cancelQueries({ queryKey });
      context.checkpointWorkingSet();
      const snapshots = qc.getQueriesData<TItem[]>({
        queryKey,
      });
      qc.setQueriesData<TItem[]>({ queryKey }, (old) =>
        old === undefined ? old : updateCache(old, variables)
      );
      return { snapshots };
    },
    onError: (...args) => {
      const context = args[2];
      if (context?.snapshots) {
        for (const [snapshotKey, previous] of context.snapshots) {
          qc.setQueryData(snapshotKey, previous);
        }
      }
      userOnError?.(...args);
    },
    onSettled: (...args) => {
      void qc.invalidateQueries({ queryKey });
      userOnSettled?.(...args);
    },
  });
};
