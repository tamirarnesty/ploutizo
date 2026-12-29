import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getQueryClient } from '@/lib/queryClient';
import { fakeApi } from '@/test/fakeApi';
import type { ApiAnswer } from '@/test/fakeApi';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { useHouseholdSettingsFailureToast } from './useHouseholdSettingsFailureToast';

const toastMocks = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }));

vi.mock('@ploutizo/ui/components/sonner-api', () => ({ toast: toastMocks }));

/** Answers each request for the settings. */
const settings = vi.fn<ApiAnswer>();

describe('useHouseholdSettingsFailureToast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settings.mockReset();
    fakeApi.answer = settings;
    toastMocks.error.mockReturnValue('toast_1');
    getQueryClient().clear();
    getQueryClient().setDefaultOptions({ queries: { retry: false } });
  });

  it('says the settings failed, and a retry that works clears it', async () => {
    settings.mockRejectedValueOnce(new TypeError('failed'));
    renderHook(() => useHouseholdSettingsFailureToast(), {
      wrapper: HouseholdHookWrapper,
    });

    await waitFor(() => expect(toastMocks.error).toHaveBeenCalledTimes(1));
    expect(toastMocks.dismiss).not.toHaveBeenCalled();
    const [message, options] = toastMocks.error.mock.calls[0];
    expect(message).toMatch(/^Couldn't load household settings\./);

    settings.mockResolvedValue({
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
    await waitFor(() => expect(settings).toHaveBeenCalledTimes(2));
    expect(toastMocks.error).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when the settings load', async () => {
    settings.mockResolvedValue({
      data: { settlementThreshold: null, autoCheckImportRowWhenReady: false },
    });
    renderHook(() => useHouseholdSettingsFailureToast(), {
      wrapper: HouseholdHookWrapper,
    });

    await waitFor(() => expect(settings).toHaveBeenCalled());
    expect(toastMocks.error).not.toHaveBeenCalled();
  });
});
