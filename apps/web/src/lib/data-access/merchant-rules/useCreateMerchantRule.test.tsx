import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MerchantRule } from '@ploutizo/validators';
import { getQueryClient } from '@/lib/queryClient';
import { fakeApi } from '@/test/fakeApi';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { useCreateMerchantRule } from './useCreateMerchantRule';
import { merchantRulesQueryKey } from './useGetMerchantRules';

const existingRule: MerchantRule = {
  id: 'rule-1',
  orgId: 'org-1',
  pattern: 'existing',
  matchType: 'contains',
  renameTo: null,
  categoryId: null,
  assigneeId: null,
  priority: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const createdRule: MerchantRule = {
  ...existingRule,
  id: 'rule-2',
  pattern: 'created',
  priority: 5,
};

const createBody = {
  pattern: 'created',
  matchType: 'contains',
  priority: 5,
};

describe('useCreateMerchantRule', () => {
  afterEach(() => {
    getQueryClient().clear();
  });

  it('appends the created rule to a loaded list and still invalidates on settle', async () => {
    const qc = getQueryClient();
    qc.setQueryData(merchantRulesQueryKey, [existingRule]);
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    fakeApi.answer = () => ({ data: createdRule });

    const { result } = renderHook(() => useCreateMerchantRule(), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync(createBody);
    });

    expect(qc.getQueryData(merchantRulesQueryKey)).toEqual([
      existingRule,
      createdRule,
    ]);
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: merchantRulesQueryKey })
    );
  });

  it('writes nothing when the list has not loaded, leaving the settle refetch to populate it', async () => {
    const qc = getQueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    fakeApi.answer = () => ({ data: createdRule });

    const { result } = renderHook(() => useCreateMerchantRule(), {
      wrapper: HouseholdHookWrapper,
    });

    await act(async () => {
      await result.current.mutateAsync(createBody);
    });

    expect(qc.getQueryData(merchantRulesQueryKey)).toBeUndefined();
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: merchantRulesQueryKey })
    );
  });
});
