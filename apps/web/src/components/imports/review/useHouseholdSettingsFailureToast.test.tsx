import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getQueryClient } from '@/lib/queryClient';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import type * as QueryClientModule from '@/lib/queryClient';
import { useHouseholdSettingsFailureToast } from './useHouseholdSettingsFailureToast';

const toastMocks = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }));
const apiFetch = vi.hoisted(() => vi.fn());

vi.mock('@ploutizo/ui/components/sonner-api', () => ({ toast: toastMocks }));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch,
}));

describe('useHouseholdSettingsFailureToast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toastMocks.error.mockReturnValue('toast_1');
    getQueryClient().clear();
    getQueryClient().setDefaultOptions({ queries: { retry: false } });
  });

  it('says the settings failed, and a retry that works clears it', async () => {
    apiFetch.mockRejectedValueOnce(new Error('failed'));
    renderHook(() => useHouseholdSettingsFailureToast(), {
      wrapper: HouseholdHookWrapper,
    });

    await waitFor(() => expect(toastMocks.error).toHaveBeenCalledTimes(1));
    expect(toastMocks.dismiss).not.toHaveBeenCalled();
    const [message, options] = toastMocks.error.mock.calls[0];
    expect(message).toMatch(/^Couldn't load household settings\./);

    apiFetch.mockResolvedValue({
      data: { settlementThreshold: null, autoCheckImportRowWhenReady: true },
    });
    act(() => {
      options.action.onClick({ preventDefault() {} });
    });

    await waitFor(() =>
      expect(toastMocks.dismiss).toHaveBeenCalledWith(
        'import-review-household-settings-failed'
      )
    );
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    expect(toastMocks.error).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when the settings load', async () => {
    apiFetch.mockResolvedValue({
      data: { settlementThreshold: null, autoCheckImportRowWhenReady: false },
    });
    renderHook(() => useHouseholdSettingsFailureToast(), {
      wrapper: HouseholdHookWrapper,
    });

    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(toastMocks.error).not.toHaveBeenCalled();
  });
});
