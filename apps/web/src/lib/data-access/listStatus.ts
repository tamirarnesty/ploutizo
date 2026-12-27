import type { UseQueryResult } from '@tanstack/react-query';

/** `retrying` is a load that follows a failed one, with still nothing to show. */
export type ListStatus = 'pending' | 'error' | 'retrying' | 'success';
export type FailedListStatus = Extract<ListStatus, 'error' | 'retrying'>;

/** A list already loaded stays loaded, even when refreshing it fails. */
export const getListStatus = ({
  data,
  status,
  isFetchedAfterMount,
}: Pick<
  UseQueryResult,
  'data' | 'status' | 'isFetchedAfterMount'
>): ListStatus => {
  if (data) return 'success';
  return status === 'pending' && isFetchedAfterMount ? 'retrying' : status;
};

/** A failed list keeps its message until it loads, through every retry. */
export const isFailedList = (status: ListStatus): status is FailedListStatus =>
  status === 'error' || status === 'retrying';

/**
 * True until a list first loads or fails, offline included. A retry is pending
 * too, but by then the screen can hold unsaved edits, so it must stay mounted.
 */
export const isFirstListLoad = ({
  isPending,
  isFetchedAfterMount,
}: Pick<UseQueryResult, 'isPending' | 'isFetchedAfterMount'>): boolean =>
  isPending && !isFetchedAfterMount;
