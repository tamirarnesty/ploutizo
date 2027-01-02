import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Category, ImportDraft } from '@ploutizo/validators';
import { StatementGrid } from './StatementGrid';
import { toStatementLines } from './statementLines';

const ACCOUNT = 'visa';

const GROCERIES: Category = {
  id: 'groceries',
  name: 'Groceries',
  icon: null,
  colour: 'green-500',
  orgId: 'org',
  sortOrder: 0,
  archivedAt: null,
  createdAt: '2026-12-02T12:00:00Z',
};

const row = (id: string, fields: Partial<ImportDraft['rows'][number]>) =>
  ({
    id,
    batchId: 'import',
    rowNumber: 1,
    rawData: {},
    externalId: null,
    sourceDate: '2026-12-02',
    sourceAmount: '42.18',
    sourceDescription: id,
    sourceType: null,
    parsedDate: '2026-12-02',
    parsedAmount: 4218,
    parsedType: 'expense',
    parsedDescription: id,
    reviewDate: null,
    reviewAmount: null,
    reviewType: null,
    reviewDescription: null,
    reviewCategoryId: 'groceries',
    reviewAssigneeMemberIds: ['ada'],
    reviewCounterpartAccountId: null,
    reviewRefundOf: null,
    reviewRefundOfBatchRowId: null,
    reviewRefundLinkHint: null,
    reviewMatchedTransactionId: null,
    reviewMatchDismissed: false,
    reviewNotes: null,
    reviewTagIds: [],
    createdAt: '2026-12-02T12:00:00Z',
    updatedAt: '2026-12-02T12:00:00Z',
    status: 'ready',
    invalidReason: null,
    ...fields,
  }) satisfies ImportDraft['rows'][number];

const draft: ImportDraft = {
  id: 'import',
  account: { id: ACCOUNT, name: 'Visa', institutionId: null, lastFour: null },
  contentProfileId: null,
  status: 'draft',
  fileName: 'december.csv',
  rowCount: 4,
  validRowCount: 4,
  invalidRowCount: 0,
  importedAt: '2026-12-02T12:00:00Z',
  completedAt: null,
  discardedAt: null,
  createdAt: '2026-12-02T12:00:00Z',
  updatedAt: '2026-12-02T12:00:00Z',
  refundTargetFacts: {},
  priorRefundsByTarget: {},
  matchTargetFacts: {
    payment: {
      id: 'payment',
      accountId: ACCOUNT,
      type: 'settlement',
      date: '2026-12-02',
      amount: 60000,
      description: 'Card bill',
      rawDescription: null,
      externalId: null,
      counterpartAccountId: 'chequing',
      importedLineDates: [],
      deleted: false,
    },
    recorded: {
      id: 'recorded',
      accountId: ACCOUNT,
      type: 'expense',
      date: '2026-12-02',
      amount: 999,
      description: 'Presto',
      rawDescription: 'Presto',
      externalId: null,
      counterpartAccountId: null,
      importedLineDates: [],
      deleted: false,
    },
  },
  rows: [
    row('Loblaws', {}),
    row('Loblaws refund', {
      parsedType: 'refund',
      parsedAmount: 1000,
      reviewRefundOfBatchRowId: 'Loblaws',
    }),
    row('Hudson', { parsedDate: null, sourceDate: 'Dec 41' }),
    row('Presto', { parsedAmount: 999 }),
    row('Payment', { parsedType: 'settlement', parsedAmount: 60000 }),
    row('Lost refund', {
      parsedType: 'refund',
      parsedAmount: 500,
      reviewRefundOf: 'gone',
    }),
  ],
};

const lines = toStatementLines(draft, {
  categories: [GROCERIES],
  members: [],
  accounts: [{ id: 'chequing', name: 'Joint Chequing' }],
});

/** The descriptions on screen, from the top. */
const shown = () =>
  screen
    .getAllByRole('row')
    .map((line) => within(line).queryAllByRole('cell').at(2)?.textContent)
    .filter(Boolean);

const clickHeading = (column: string) =>
  userEvent.click(screen.getByRole('button', { name: column }));

describe('the lines of an import', () => {
  beforeEach(() => {
    // The grid only draws rows that fit, and nothing has a size here.
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sorts each line into its group, with a linked refund ready', () => {
    expect(
      Object.fromEntries(lines.map(({ id, group }) => [id, group]))
    ).toEqual({
      Loblaws: 'ready',
      'Loblaws refund': 'ready',
      Hudson: 'needs_attention',
      Presto: 'matched',
      Payment: 'matched',
      'Lost refund': 'needs_attention',
    });
  });

  it('keeps matched lines folded until they are asked for', async () => {
    render(<StatementGrid lines={lines} search="" />);

    expect(screen.getByText('Loblaws')).toBeVisible();
    expect(screen.getByText('Dec 41')).toBeVisible();
    expect(screen.queryByText('Presto')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Matched/ }));

    expect(screen.getByText('Presto')).toBeVisible();
  });

  it('says which account paid a matched settlement', async () => {
    render(<StatementGrid lines={lines} search="payment" />);

    await userEvent.click(screen.getByRole('button', { name: /Matched/ }));

    expect(screen.getByText('From Joint Chequing')).toBeVisible();
  });

  it('asks about a broken refund link even with a category set', () => {
    render(<StatementGrid lines={lines} search="lost refund" />);

    expect(screen.getByText('Select purchase')).toBeVisible();
  });

  it('leaves out a group with no line in it', () => {
    render(<StatementGrid lines={lines} search="hudson" />);

    expect(
      screen.getByRole('button', { name: /Needs attention/ })
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Ready to add/ })
    ).not.toBeInTheDocument();
  });

  it("finds a line by its name, the bank's wording or its note", () => {
    const named = [
      { ...lines[0], id: 'a', description: 'Amazon', bankDescription: 'AMZN' },
      { ...lines[0], id: 'b', description: 'Indigo', note: 'Gift for Ada' },
      { ...lines[0], id: 'c', description: 'Tim Hortons' },
    ];
    const { rerender } = render(<StatementGrid lines={named} search="amzn" />);
    expect(shown()).toEqual(['Amazon']);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 lines');

    rerender(<StatementGrid lines={named} search=" gift " />);
    expect(shown()).toEqual(['Indigo']);

    rerender(<StatementGrid lines={named} search="TIM" />);
    expect(shown()).toEqual(['Tim Hortons']);
  });

  it('sorts inside each group, with an empty cell last either way', async () => {
    const dated = [
      { ...lines[0], id: 'a', description: 'Unread', date: null },
      { ...lines[0], id: 'b', description: 'Late', date: '2026-12-23' },
      { ...lines[0], id: 'c', description: 'Early', date: '2026-12-02' },
      {
        ...lines[0],
        id: 'd',
        group: 'needs_attention' as const,
        description: 'Asks',
        date: '2026-12-30',
      },
    ];
    render(<StatementGrid lines={dated} search="" />);

    await clickHeading('Date');
    expect(shown()).toEqual(['Asks', 'Early', 'Late', 'Unread']);

    await clickHeading('Date');
    expect(shown()).toEqual(['Asks', 'Late', 'Early', 'Unread']);
  });

  it('sorts money in before money out', async () => {
    const amounts = [
      { ...lines[0], id: 'a', description: 'Spent', amount: 500 },
      {
        ...lines[0],
        id: 'b',
        description: 'Back',
        amount: 900,
        type: 'refund' as const,
      },
    ];
    render(<StatementGrid lines={amounts} search="" />);

    await clickHeading('Amount');
    expect(shown()).toEqual(['Back', 'Spent']);
  });

  it('sorts an accented name among its own letter', async () => {
    const named = ['Zara', 'Épicerie', 'Esso'].map((description) => ({
      ...lines[0],
      id: description,
      description,
    }));
    render(<StatementGrid lines={named} search="" />);

    await clickHeading('Description');
    expect(shown()).toEqual(['Épicerie', 'Esso', 'Zara']);
  });

  it('says "Review match" once for a line on a phone', () => {
    const { matchMedia } = window;
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: query.includes('max-width'),
    }));
    render(
      <StatementGrid
        lines={[
          { ...lines[0], group: 'needs_attention', questions: ['match'] },
        ]}
        search=""
      />
    );

    expect(screen.getByText('Review match')).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader')).not.toBeInTheDocument();
  });
});
