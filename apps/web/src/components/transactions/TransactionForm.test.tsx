import '@/test/mockTanstackRouter';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TransactionForm } from '@/components/transactions/TransactionForm';
import { mockAccount, mockTransactionRow } from '@/test/overlayFixtures';

vi.mock('@/lib/data-access/transactions', () => ({
  useGetTransaction: () => ({ data: undefined, isLoading: false }),
  useGetTransactions: () => ({
    data: { data: [], total: 0 },
    isLoading: false,
  }),
  useSearchTransactions: () => ({ data: [], isLoading: false }),
  useCreateTransaction: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useUpdateTransaction: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useDeleteTransaction: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

vi.mock('@/lib/data-access/accounts', () => ({
  useGetAccounts: () => ({ data: [mockAccount()], isLoading: false }),
}));

vi.mock('@/lib/data-access/categories', () => ({
  useGetCategories: () => ({ data: [], isLoading: false }),
}));

vi.mock('@/lib/data-access/household', () => ({
  useGetHouseholdMembers: () => ({ data: [], isLoading: false }),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: [], isLoading: false }),
  useCreateTag: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

describe('TransactionForm dirtyRef', () => {
  it('reports dirty synchronously via dirtyRef, clears at the exact default description, and resets on unmount', async () => {
    const user = userEvent.setup();
    const dirtyRef = { current: () => false };
    const { unmount } = render(
      <TransactionForm
        transaction={mockTransactionRow()}
        onClose={vi.fn()}
        dirtyRef={dirtyRef}
      />
    );

    const descriptionInput = screen.getByLabelText('Description');
    await user.type(descriptionInput, 'x');
    expect(dirtyRef.current()).toBe(true);

    await user.clear(descriptionInput);
    await user.type(descriptionInput, 'Coffee');
    expect(dirtyRef.current()).toBe(false);

    await user.type(descriptionInput, 'x');
    expect(dirtyRef.current()).toBe(true);

    unmount();
    expect(dirtyRef.current()).toBe(false);
  });
});
