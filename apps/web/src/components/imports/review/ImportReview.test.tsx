import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import {
  IMPORT_REVIEW_PREPARE_AGAIN_MESSAGE,
  importDraftQueryKey,
  useImportReviewSession,
} from '@/lib/data-access/imports';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '../test-fixtures/importDraft';
import { ImportReview } from './ImportReview';

const reviewToastMocks = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@ploutizo/ui/components/sonner-api', () => ({
  toast: {
    info: reviewToastMocks.info,
    error: reviewToastMocks.error,
    dismiss: vi.fn(),
  },
}));

vi.mock('@ploutizo/ui/components/date-picker', () => ({
  DatePicker: () => <div>Date picker</div>,
}));

vi.mock('@/components/currency/CurrencyInput', () => ({
  CurrencyInput: () => <input aria-label="Amount" />,
}));

vi.mock('@/components/categories/CategorySelect', () => ({
  CategorySelect: () => <div>Category select</div>,
}));

vi.mock('./ImportAssigneeField', () => ({
  ImportAssigneeField: () => <div>Assignee field</div>,
}));

vi.mock('@/components/transactions/TransactionTagPicker', () => ({
  TransactionTagPicker: () => <div>Tag picker</div>,
}));

vi.mock('@/lib/data-access/imports/useImportReviewSession', () => ({
  useImportReviewSession: vi.fn(),
}));

const continueMocks = vi.hoisted(() => ({
  continueImport: vi.fn(),
  isPending: false,
  error: null as unknown,
  reset: vi.fn(),
}));

vi.mock('@/lib/data-access/imports/useContinueImportDraft', () => ({
  useContinueImportDraft: () => ({
    continueImport: continueMocks.continueImport,
    isPending: continueMocks.isPending,
    error: continueMocks.error,
    reset: continueMocks.reset,
  }),
}));

vi.mock('@/lib/data-access/imports/useImportDiscardInProgressDraft', () => ({
  useImportDiscardInProgressDraft: () => ({
    discard: vi.fn(),
    isDiscarding: false,
    discardingThisDraft: false,
  }),
}));

vi.mock('@/lib/data-access/categories', () => ({
  useGetCategories: () => ({
    data: [{ id: 'cat_1', name: 'Dining' }],
  }),
}));

const membersMocks = vi.hoisted(() => ({ isPending: false }));

vi.mock('@/lib/data-access/household', () => ({
  useGetHouseholdSettings: () => ({ isLoadingError: false }),
  useGetHouseholdMembers: () => ({
    isPending: membersMocks.isPending,
    data: membersMocks.isPending
      ? undefined
      : [
          {
            id: 'member_1',
            email: 'tamir@example.com',
            firstName: 'Tamir',
            lastName: 'Arnesty',
            imageUrl: null,
          },
        ],
  }),
}));

vi.mock('@/lib/data-access/accounts', () => ({
  useGetAccounts: () => ({
    data: [],
    status: 'success',
    refetch: vi.fn(),
  }),
}));

vi.mock('@/hooks/persistedPageSize', () => ({
  usePersistedPageSize: () => ({
    pagination: { pageIndex: 0, pageSize: 25 },
    setPagination: vi.fn(),
  }),
}));

const draft = makeImportDraft({
  rowCount: 1,
  validRowCount: 1,
  invalidRowCount: 0,
  rows: [makeImportDraftRow()],
});

const toSession = (value = draft) => {
  const { rows, ...meta } = value;
  return {
    meta,
    rows,
    isLoading: false,
    isError: false,
    updateRow: vi.fn(),
    setSelection: vi.fn(),
    retryAutosave: vi.fn(),
    flush: vi.fn(() => Promise.resolve(true)),
    resetSelectionToEntryDefaults: vi.fn(),
  };
};

const newQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const renderReview = (
  draftId = 'draft_1',
  queryClient = newQueryClient(),
  state?: Record<string, unknown>
) =>
  renderWithRouter(
    <QueryClientProvider client={queryClient}>
      <ImportReview draftId={draftId} />
    </QueryClientProvider>,
    { at: `/import/${draftId}`, state }
  );

describe('ImportReview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    continueMocks.error = null;
    continueMocks.isPending = false;
    membersMocks.isPending = false;
    continueMocks.continueImport.mockResolvedValue({
      batchId: 'draft_1',
      rowCount: 1,
      counts: { created: 0, matched: 0, skipped: 0, invalid: 0 },
      created: [],
      matched: [],
    });
  });

  const renderFailed = async (failure: unknown) => {
    vi.mocked(useImportReviewSession).mockReturnValue({
      ...toSession(),
      meta: undefined,
      rows: [],
      isLoading: false,
      isError: true,
    });
    const queryClient = newQueryClient();
    await queryClient
      .query({
        queryKey: importDraftQueryKey('draft_1'),
        queryFn: () => Promise.reject(failure),
      })
      .catch(() => undefined);
    await renderReview('draft_1', queryClient);
  };

  it('shows a missing draft empty state', async () => {
    await renderFailed({ error: { code: 'NOT_FOUND' }, status: 404 });

    expect(screen.getByText('Draft not available')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to import' })
    ).toHaveAttribute('href', '/import');
  });

  it('does not call a draft gone when it could not be loaded', async () => {
    await renderFailed(new TypeError('Failed to fetch'));

    expect(screen.getByText(/Couldn't load this draft\./)).toBeInTheDocument();
    expect(screen.queryByText('Draft not available')).not.toBeInTheDocument();
  });

  it('renders the review grid for an active draft from the working-copy session', async () => {
    vi.mocked(useImportReviewSession).mockReturnValue(toSession());

    await renderReview();

    expect(useImportReviewSession).toHaveBeenCalledWith('draft_1');
    expect(
      screen.getByRole('heading', { name: 'Visa · TD · ••1234' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('statement.csv · 1 transaction')
    ).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('shows the header while the household members load', async () => {
    membersMocks.isPending = true;
    vi.mocked(useImportReviewSession).mockReturnValue(toSession());

    await renderReview();

    expect(
      screen.getByRole('heading', { name: 'Visa · TD · ••1234' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('shows an empty state when no rows are reviewable', async () => {
    const emptyDraft = makeImportDraft({
      validRowCount: 0,
      invalidRowCount: 1,
      rowCount: 1,
      rows: [
        makeImportDraftRow({
          status: 'invalid',
          invalidReason: 'Amount must be a positive number.',
        }),
      ],
    });
    vi.mocked(useImportReviewSession).mockReturnValue(toSession(emptyDraft));

    await renderReview();

    expect(screen.getByText('No transactions to review')).toBeInTheDocument();
    expect(
      screen.getByText(/Every row in this draft is invalid/)
    ).toBeInTheDocument();
  });

  it('toasts a prepare-again message and refetches the draft from inbound router state', async () => {
    vi.mocked(useImportReviewSession).mockReturnValue(toSession());

    const { router } = await renderReview('draft_1', newQueryClient(), {
      importReview: { prepareAgain: true },
    });

    await waitFor(() =>
      expect(reviewToastMocks.info).toHaveBeenCalledWith(
        IMPORT_REVIEW_PREPARE_AGAIN_MESSAGE
      )
    );
    // Back or a reload must not say it again.
    await waitFor(() =>
      expect(currentLocation(router).state.importReview).toBeUndefined()
    );
    expect(currentLocation(router).pathname).toBe('/import/draft_1');
    expect(router.history.length).toBe(1);
  });
});
