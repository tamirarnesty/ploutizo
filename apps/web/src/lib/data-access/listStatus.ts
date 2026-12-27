import type { UseQueryResult } from '@tanstack/react-query';

export type ListStatus = 'pending' | 'error' | 'success';

/** A list already loaded stays loaded, even when refreshing it fails. */
export const getListStatus = ({
  data,
  status,
}: Pick<UseQueryResult, 'data' | 'status'>): ListStatus =>
  data ? 'success' : status;

/**
 * True until a list first loads or fails, offline included. A retry is pending
 * too, but by then the screen can hold unsaved edits, so it must stay mounted.
 */
export const isFirstListLoad = ({
  isPending,
  isFetchedAfterMount,
}: Pick<UseQueryResult, 'isPending' | 'isFetchedAfterMount'>): boolean =>
  isPending && !isFetchedAfterMount;
