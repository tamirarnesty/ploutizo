import { act, fireEvent, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@ploutizo/ui/components/sonner';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { getQueryClient } from '@/lib/queryClient';
import type * as QueryClientModule from '@/lib/queryClient';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { useArchiveAccount } from './accounts';
import { useArchiveCategory, useReorderCategories } from './categories';
import {
  useDeleteMerchantRule,
  useReorderMerchantRules,
} from './merchant-rules';
import { useRemoveMember, useRevokeInvitation } from './org';
import { useArchiveTag, useCreateTag } from './tags';
import type { ReactNode } from 'react';

vi.mock('@/lib/queryClient', async (importOriginal) => {
  const fail = () => Promise.reject(new Error('made-up failure'));
  return {
    ...(await importOriginal<typeof QueryClientModule>()),
    apiFetch: fail,
    apiSend: fail,
  };
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <HouseholdHookWrapper>
    {children}
    <Toaster />
  </HouseholdHookWrapper>
);

const useActions = () => {
  const archiveAccount = useArchiveAccount();
  const archiveCategory = useArchiveCategory();
  const reorderCategories = useReorderCategories();
  const deleteRule = useDeleteMerchantRule();
  const reorderRules = useReorderMerchantRules();
  const archiveTag = useArchiveTag();
  const createTag = useCreateTag();
  const removeMember = useRemoveMember();
  const revokeInvitation = useRevokeInvitation();
  return {
    'archive the account': () => archiveAccount.mutate('1'),
    'archive the category': () => archiveCategory.mutate('1'),
    'reorder the categories': () => reorderCategories.mutate(['1']),
    'delete the merchant rule': () => deleteRule.mutate('1'),
    'reorder the merchant rules': () => reorderRules.mutate(['1']),
    'archive the tag': () => archiveTag.mutate('1'),
    'create the tag': () => createTag.mutate({ name: 'Holiday' }),
    'remove the member': () => removeMember.mutate('1'),
    'revoke the invitation': () => revokeInvitation.mutate('1'),
  };
};

const ACTIONS = [
  'archive the account',
  'archive the category',
  'reorder the categories',
  'delete the merchant rule',
  'reorder the merchant rules',
  'archive the tag',
  'create the tag',
  'remove the member',
  'revoke the invitation',
] as const;

describe('Changes that fail', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    toast.dismiss();
    getQueryClient().clear();
  });

  it.each(ACTIONS)("say they couldn't %s until dismissed", async (action) => {
    const { result } = renderHook(useActions, { wrapper });
    const message = `Couldn't ${action}. Try again.`;

    act(() => result.current[action]());
    expect(await screen.findByText(message)).toBeInTheDocument();

    // Well past the few seconds that a toast stays by default.
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByText(message)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close toast' }));
    await vi.waitFor(() =>
      expect(screen.queryByText(message)).not.toBeInTheDocument()
    );
  });
});
