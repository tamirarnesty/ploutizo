import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImportReviewRow } from '@ploutizo/types';
import type { ImportDraftRowEvaluation } from '@ploutizo/utils';
import type { Category } from '@ploutizo/validators';
import { evaluateImportDraftWorkingCopy } from '@/lib/data-access/imports/rederiveImportDraftWorkingCopy';
import { loadedLists } from '../test-fixtures/loadedLists';
import { ImportDraftReviewProvider } from './ImportDraftReviewContext';
import { ImportDraftReviewRowDetails } from './ImportDraftReviewRowDetails';
import { ImportReviewDescriptionCell } from './importReviewCells';
import { ImportReviewRowScopeFixture } from './ImportReviewRowScope';

const mockCategory: Category = {
  id: 'cat_1',
  orgId: 'org_1',
  name: 'Dining',
  icon: null,
  colour: 'rose-500',
  sortOrder: 0,
  archivedAt: null,
  createdAt: '2026-05-20T12:00:00Z',
};

const cardAccountId = '99999999-9999-4999-8999-999999999999';

const updateRow = vi.fn();

const evaluationByRowId = vi.hoisted(
  () => new Map<string, ImportDraftRowEvaluation>()
);

vi.mock('@/lib/data-access/imports/importReviewEvaluations', () => ({
  getImportReviewRowEvaluation: (_draftId: string, rowId: string) =>
    evaluationByRowId.get(rowId) ?? null,
  useImportReviewRowEvaluation: (_draftId: string, rowId: string) =>
    evaluationByRowId.get(rowId) ?? null,
  subscribeImportReviewEvaluations: () => () => undefined,
  publishImportReviewEvaluations: vi.fn(),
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

vi.mock('@/lib/data-access/imports/rederiveImportDraftWorkingCopy', () => ({
  evaluateImportDraftWorkingCopy: vi.fn(),
  rederiveImportDraftWorkingCopy: vi.fn(),
}));

vi.mock('@/lib/data-access/imports/useImportReviewAutosave', () => ({
  useImportReviewAutosaveRowFailed: () => false,
}));

const recorded = {
  description: 'Dinner with Sam',
  date: '2026-05-01',
  amount: 4218,
};

const baseRow = (): ImportReviewRow => ({
  id: '33333333-3333-4333-8333-333333333333',
  batchId: '11111111-1111-4111-8111-111111111111',
  rowNumber: 1,
  status: 'ready',
  invalidReason: null,
  rawData: {},
  externalId: null,
  sourceDate: '2026-05-02',
  sourceAmount: '42.18',
  sourceDescription: 'Coffee',
  sourceType: 'expense',
  parsedDate: '2026-05-02',
  parsedAmount: 4218,
  parsedType: 'expense',
  parsedDescription: 'Coffee',
  reviewDate: '2026-05-02',
  reviewAmount: 4218,
  reviewType: 'expense',
  reviewDescription: 'Coffee',
  reviewCategoryId: 'cat_1',
  reviewAssigneeMemberIds: ['44444444-4444-4444-8444-444444444444'],
  reviewCounterpartAccountId: null,
  reviewRefundOf: null,
  reviewRefundOfBatchRowId: null,
  reviewRefundLinkHint: null,
  reviewMatchedTransactionId: null,
  reviewMatchDismissed: false,
  reviewNotes: null,
  reviewTagIds: [],
  selectedForImport: false,
  createdAt: '2026-05-20T12:00:00Z',
  updatedAt: '2026-05-20T12:00:00Z',
});

const renderRowFields = (row: ImportReviewRow) =>
  render(
    <TooltipProvider delay={0}>
      <ImportDraftReviewProvider
        {...loadedLists}
        draftId={row.batchId}
        cardAccountId={cardAccountId}
        accounts={[]}
        categories={[mockCategory]}
        orgMembers={[]}
        updateRow={updateRow}
      >
        <ImportReviewRowScopeFixture row={row}>
          <ImportReviewDescriptionCell />
          <ImportDraftReviewRowDetails />
        </ImportReviewRowScopeFixture>
      </ImportDraftReviewProvider>
    </TooltipProvider>
  );

describe('ImportDraftReviewRow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    evaluationByRowId.clear();
  });

  it('writes description and notes through the working-copy write API', () => {
    const row = baseRow();
    renderRowFields(row);

    const descriptionInput = screen.getByLabelText('Description for Coffee');
    const notesInput = screen.getByLabelText('Notes for Coffee');

    fireEvent.change(descriptionInput, { target: { value: 'Updated coffee' } });
    expect(updateRow).toHaveBeenCalledWith(row.id, {
      reviewDescription: 'Updated coffee',
    });

    fireEvent.change(notesInput, { target: { value: 'Still editing notes' } });
    expect(updateRow).toHaveBeenCalledWith(row.id, {
      reviewNotes: 'Still editing notes',
    });
  });

  it('shows the full original description when it differs', () => {
    const row = {
      ...baseRow(),
      reviewDescription: 'Amazon',
      parsedDescription: 'AMAZON.CA*5O5BA0SV0 866-216-1072',
      sourceDescription: 'AMAZON.CA*5O5BA0SV0 866-216-1072',
    };
    renderRowFields(row);

    const original = screen.getByText(
      'Original: AMAZON.CA*5O5BA0SV0 866-216-1072'
    );
    expect(original).not.toHaveClass('truncate');
  });

  it('explains an exact match and keeps it as a suggestion until selected', () => {
    evaluationByRowId.set(baseRow().id, {
      status: 'ready',
      blockers: [],
      invalidReason: null,
      refundLink: null,
      refundSuggestion: null,
      match: {
        savedCandidate: null,
        autoCandidate: {
          transactionId: 'tx-1',
          kind: 'external_id',
          explanation: 'Exact external ID match on this card.',
          ...recorded,
        },
        advisoryCandidates: [],
        collisionRowIds: [],
        acceptedMatch: null,
        acceptedMatchValid: true,
        issues: [],
      },
    });

    renderRowFields(baseRow());

    expect(
      screen.getByText(
        /Exact external ID match on this card\. Leave unselected to skip, or select to record as matched\./
      )
    ).toBeInTheDocument();
  });

  it('lets the user accept or dismiss an advisory match without mutating the existing transaction', async () => {
    const user = userEvent.setup();
    const row = baseRow();
    evaluationByRowId.set(row.id, {
      status: 'needs_review',
      blockers: ['match'],
      invalidReason: null,
      refundLink: null,
      refundSuggestion: null,
      match: {
        savedCandidate: null,
        autoCandidate: null,
        advisoryCandidates: [
          {
            transactionId: 'tx-1',
            kind: 'different_name',
            explanation: 'Same amount within 3 days, but a different name.',
            ...recorded,
          },
        ],
        collisionRowIds: ['row-other'],
        acceptedMatch: null,
        acceptedMatchValid: true,
        issues: ['collision'],
      },
    });

    renderRowFields(row);

    expect(
      screen.getByText(
        'Another row in this import uses the same external ID. Select one row and leave the other unselected.'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText('Same amount within 3 days, but a different name.')
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Use this match/ }));
    expect(updateRow).toHaveBeenCalledWith(row.id, {
      reviewMatchedTransactionId: 'tx-1',
      reviewMatchDismissed: false,
    });

    await user.click(screen.getByRole('button', { name: 'Not a match' }));
    expect(updateRow).toHaveBeenCalledWith(row.id, {
      reviewMatchedTransactionId: null,
      reviewMatchDismissed: true,
    });
  });

  it('lets the user clear an invalidated saved match', async () => {
    const user = userEvent.setup();
    const row = {
      ...baseRow(),
      reviewMatchedTransactionId: 'tx-1',
    };
    evaluationByRowId.set(row.id, {
      status: 'needs_review',
      blockers: ['match'],
      invalidReason: null,
      refundLink: null,
      refundSuggestion: null,
      match: {
        savedCandidate: null,
        autoCandidate: null,
        advisoryCandidates: [],
        collisionRowIds: [],
        acceptedMatch: null,
        acceptedMatchValid: false,
        issues: ['invalidated_decision'],
      },
    });

    renderRowFields(row);

    expect(
      screen.getByText(
        'The saved match is no longer valid. Clear it or restore the original values to continue.'
      )
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear match' }));
    expect(updateRow).toHaveBeenCalledWith(row.id, {
      reviewMatchedTransactionId: null,
      reviewMatchDismissed: true,
    });
  });

  it('restores advisory controls when a saved match was invalidated', () => {
    const row = {
      ...baseRow(),
      reviewMatchedTransactionId: 'tx-1',
    };
    evaluationByRowId.set(row.id, {
      status: 'needs_review',
      blockers: ['match'],
      invalidReason: null,
      refundLink: null,
      refundSuggestion: null,
      match: {
        savedCandidate: null,
        autoCandidate: null,
        advisoryCandidates: [
          {
            transactionId: 'tx-2',
            kind: 'different_name',
            explanation: 'Same amount within 3 days, but a different name.',
            ...recorded,
          },
        ],
        collisionRowIds: [],
        acceptedMatch: null,
        acceptedMatchValid: false,
        issues: ['invalidated_decision'],
      },
    });

    renderRowFields(row);

    expect(
      screen.getByRole('button', { name: /^Use this match/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Not a match' })
    ).toBeInTheDocument();
  });

  it('offers every recorded transaction that could be this line', async () => {
    const user = userEvent.setup();
    const row = baseRow();
    const offer = (transactionId: string, date: string) => ({
      transactionId,
      kind: 'settlement' as const,
      explanation: 'Same amount, within 7 days.',
      description: 'Card payment',
      date,
      amount: 120000,
    });
    evaluationByRowId.set(row.id, {
      status: 'needs_review',
      blockers: ['match'],
      invalidReason: null,
      refundLink: null,
      refundSuggestion: null,
      match: {
        savedCandidate: null,
        autoCandidate: null,
        advisoryCandidates: [
          offer('tx-1', '2026-05-01'),
          offer('tx-2', '2026-05-04'),
        ],
        collisionRowIds: [],
        acceptedMatch: null,
        acceptedMatchValid: true,
        issues: ['advisory_unresolved'],
      },
    });

    renderRowFields(row);

    await user.click(
      screen.getByRole('button', { name: /^Use this match.*May 4/ })
    );
    expect(updateRow).toHaveBeenCalledWith(row.id, {
      reviewMatchedTransactionId: 'tx-2',
      reviewMatchDismissed: false,
    });
    expect(
      screen.getByRole('button', { name: 'None of these' })
    ).toBeInTheDocument();
  });
});
