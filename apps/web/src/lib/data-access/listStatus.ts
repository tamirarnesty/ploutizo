import type { UseQueryResult } from '@tanstack/react-query';

export type ListStatus = 'pending' | 'error' | 'success';

/** A list already loaded stays loaded, even when refreshing it fails. */
export const getListStatus = ({
  data,
  status,
}: Pick<UseQueryResult, 'data' | 'status'>): ListStatus =>
  data ? 'success' : status;

/**
 * True until a list first loads or fails. A retry is loading too, but by then
 * the screen can hold unsaved edits, so it must stay mounted.
 */
export const isFirstListLoad = ({
  isLoading,
  isFetchedAfterMount,
}: Pick<UseQueryResult, 'isLoading' | 'isFetchedAfterMount'>): boolean =>
  isLoading && !isFetchedAfterMount;
