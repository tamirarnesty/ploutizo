import { describe, expect, it } from 'vitest';
import {
  getCombinedDashboardQueryLiveState,
  getDashboardQueryLiveState,
} from './dashboardQueryLiveState';

const idle = {
  isFetchedAfterMount: false,
  isFetching: false,
  isLoadingError: false,
  isPending: false,
  isPlaceholderData: false,
};

describe('getDashboardQueryLiveState', () => {
  it('is busy on first load', () => {
    expect(
      getDashboardQueryLiveState({
        ...idle,
        data: undefined,
        isFetching: true,
        isPending: true,
      })
    ).toEqual({ showError: false, isBusy: true });
  });

  it('is busy while pending before the first fetch starts', () => {
    expect(
      getDashboardQueryLiveState(
        {
          ...idle,
          data: undefined,
          isPending: true,
        },
        { busyWhileRefetching: false }
      )
    ).toEqual({ showError: false, isBusy: true });
  });

  it('shows error after a failed first load settles', () => {
    expect(
      getDashboardQueryLiveState({
        ...idle,
        data: undefined,
        isFetchedAfterMount: true,
        isLoadingError: true,
      })
    ).toEqual({ showError: true, isBusy: false });
  });

  it.each([
    ['nothing else to show', { data: undefined, isPending: true }],
    [
      'the previous period as placeholder data',
      { data: { ok: true }, isPlaceholderData: true },
    ],
  ])('keeps the error, busy, while retrying with %s', (_label, retrying) => {
    expect(
      getDashboardQueryLiveState(
        { ...idle, isFetchedAfterMount: true, isFetching: true, ...retrying },
        { busyWhileRefetching: false }
      )
    ).toEqual({ showError: true, isBusy: true });
  });

  it('shows the previous period, not an error, while a new period first loads', () => {
    expect(
      getDashboardQueryLiveState({
        ...idle,
        data: { ok: true },
        isFetching: true,
        isPlaceholderData: true,
      })
    ).toEqual({ showError: false, isBusy: true });
  });

  it('is busy while refetching when busyWhileRefetching is true', () => {
    expect(
      getDashboardQueryLiveState({
        ...idle,
        data: { ok: true },
        isFetching: true,
      })
    ).toEqual({ showError: false, isBusy: true });
  });

  it('combines multiple queries with OR semantics', () => {
    expect(
      getCombinedDashboardQueryLiveState([
        {
          ...idle,
          data: { ok: true },
        },
        {
          ...idle,
          data: undefined,
          isFetching: true,
          isPending: true,
        },
      ])
    ).toEqual({ showError: false, isBusy: true });
  });

  it('is not busy while refetching cached data when busyWhileRefetching is false', () => {
    expect(
      getDashboardQueryLiveState(
        {
          ...idle,
          data: { ok: true },
          isFetching: true,
        },
        { busyWhileRefetching: false }
      )
    ).toEqual({ showError: false, isBusy: false });
  });
});
