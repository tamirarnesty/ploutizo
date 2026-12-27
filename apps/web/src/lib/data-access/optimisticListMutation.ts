import { useMutation, useQueryClient } from '@tanstack/react-query';
import { showFailureToast } from '@/lib/showFailureToast';
import type { QueryKey, UseMutationOptions } from '@tanstack/react-query';

type OptimisticListContext<TItem> = {
  snapshots: [QueryKey, TItem[]][];
};

type OptimisticListMutationConfig<TItem, TVariables, TData, TError> = {
  queryKey: QueryKey;
  mutationFn: (variables: TVariables) => Promise<TData>;
  updateCache?: (items: TItem[], variables: TVariables) => TItem[];
  /** Shown when the change fails. Leave out only when a form shows the error. */
  failureMessage?: string;
} & Omit<
  UseMutationOptions<TData, TError, TVariables, OptimisticListContext<TItem>>,
  'mutationFn' | 'onMutate'
>;

/**
 * TanStack Query mutation with optimistic list cache update + rollback + invalidate.
 * The query key is a prefix: every cached variant under it (for example accounts
 * with and without archived rows) is updated and snapshotted for rollback.
 *
 * Cache writes are paint only. They apply solely to entries with complete data.
 * Correctness comes from the unconditional settle-time invalidation, which
 * refetches from the server whether the cache was absent, pending, or variant-keyed
 * when the mutation ran. Hooks must not treat a cache write as a refetch replacement.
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
    failureMessage,
    onSettled: userOnSettled,
    onError: userOnError,
    ...rest
  } = config;

  return useMutation({
    ...rest,
    mutationFn,
    onMutate: async (variables) => {
      await qc.cancelQueries({ queryKey });
      if (!updateCache) {
        return { snapshots: [] };
      }
      const snapshots = qc
        .getQueriesData<TItem[]>({ queryKey })
        .filter(
          (entry): entry is [QueryKey, TItem[]] => entry[1] !== undefined
        );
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
      if (failureMessage) showFailureToast(failureMessage);
      userOnError?.(...args);
    },
    onSettled: (...args) => {
      void qc.invalidateQueries({ queryKey });
      userOnSettled?.(...args);
    },
  });
};
