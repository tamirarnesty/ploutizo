import { describe, expect, it } from 'vitest';
import type { ImportMatchDraftRow, MatchTargetFact } from '@ploutizo/types';
import {
  deriveImportMatchReviewUiState,
  evaluateImportMatches,
  importMatchTargetQueryBounds,
  importMatchTargetQueryInput,
  isImportMatchTargetOnAccount,
} from './import-matches';

const targetAccountId = 'account-1';

const row = (
  overrides: Partial<ImportMatchDraftRow> = {}
): ImportMatchDraftRow => ({
  id: 'row-1',
  externalId: 'visa-1001',
  reviewDate: '2026-05-02',
  parsedDate: '2026-05-02',
  reviewAmount: 4218,
  parsedAmount: 4218,
  reviewType: 'expense',
  parsedType: 'expense',
  reviewDescription: 'Coffee',
  parsedDescription: 'Coffee',
  sourceDescription: 'Coffee',
  selectedForImport: false,
  reviewMatchedTransactionId: null,
  reviewMatchDismissed: false,
  ...overrides,
});

const tx = (overrides: Partial<MatchTargetFact> = {}): MatchTargetFact => ({
  id: 'tx-1',
  accountId: targetAccountId,
  type: 'expense',
  date: '2026-05-02',
  amount: 4218,
  description: 'Coffee',
  rawDescription: 'Coffee',
  externalId: 'visa-1001',
  deleted: false,
  ...overrides,
});

const evaluate = (
  rows: ImportMatchDraftRow[],
  transactions: MatchTargetFact[]
) =>
  evaluateImportMatches(rows, {
    targetAccountId,
    existingTransactions: transactions,
  });

describe('importMatchTargetQueryBounds', () => {
  it('widens the date window to the furthest settlement worth asking about', () => {
    expect(
      importMatchTargetQueryBounds([
        { reviewDate: '2026-05-02', parsedDate: '2026-05-02' },
        { reviewDate: '2026-05-10', parsedDate: '2026-05-10' },
      ])
    ).toEqual({
      minDate: '2026-04-18',
      maxDate: '2026-05-24',
      externalIds: [],
    });
  });

  it('collects external IDs even when dates are missing', () => {
    expect(
      importMatchTargetQueryBounds([
        {
          reviewDate: null,
          parsedDate: null,
          externalId: 'visa-1001',
        },
        {
          reviewDate: null,
          parsedDate: null,
          externalId: ' visa-1002 ',
        },
      ])
    ).toEqual({
      minDate: null,
      maxDate: null,
      externalIds: ['visa-1001', 'visa-1002'],
    });
  });
});

describe('importMatchTargetQueryInput', () => {
  it('includes saved match ids with the date and external-id bounds', () => {
    expect(
      importMatchTargetQueryInput([
        {
          reviewDate: '2026-05-02',
          parsedDate: '2026-05-02',
          externalId: 'visa-1001',
          reviewMatchedTransactionId: 'tx-saved',
        },
      ])
    ).toEqual({
      extraIds: ['tx-saved'],
      minDate: '2026-04-18',
      maxDate: '2026-05-16',
      externalIds: ['visa-1001'],
    });
  });
});

describe('isImportMatchTargetOnAccount', () => {
  it('accepts a fact on the destination account and rejects others', () => {
    expect(
      isImportMatchTargetOnAccount(
        { accountId: targetAccountId },
        targetAccountId
      )
    ).toBe(true);
    expect(
      isImportMatchTargetOnAccount(
        { accountId: 'other-account' },
        targetAccountId
      )
    ).toBe(false);
    expect(isImportMatchTargetOnAccount(undefined, targetAccountId)).toBe(
      false
    );
  });
});

describe('evaluateImportMatches — exact external ID', () => {
  it('matches an active same-kind transaction on the target card by external ID', () => {
    const evaluation = evaluate([row()], [tx()]).get('row-1');

    expect(evaluation?.autoCandidate).toMatchObject({
      transactionId: 'tx-1',
      kind: 'external_id',
      explanation: 'Exact external ID match on this card.',
    });
    expect(evaluation?.acceptedMatch).toBeNull();
  });

  it('ignores soft-deleted transactions for external-ID duplicate protection', () => {
    const evaluation = evaluate([row()], [tx({ deleted: true })]).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
    expect(evaluation?.advisoryCandidates).toEqual([]);
  });

  it('ignores the same external ID on a different account', () => {
    const evaluation = evaluate([row()], [tx({ accountId: 'other-card' })]).get(
      'row-1'
    );

    expect(evaluation?.autoCandidate).toBeNull();
  });

  it('treats the same external ID as an exact match even when the kind differs', () => {
    const evaluation = evaluate([row()], [tx({ type: 'refund' })]).get('row-1');

    expect(evaluation?.autoCandidate).toMatchObject({
      transactionId: 'tx-1',
      kind: 'external_id',
      explanation: 'Exact external ID match on this card.',
    });
  });
});

describe('evaluateImportMatches — fallback identity', () => {
  it('matches kind, date, amount, and raw description when the row has no external ID', () => {
    const evaluation = evaluate(
      [row({ externalId: null })],
      [tx({ externalId: 'kept-from-prior-import' })]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toMatchObject({
      transactionId: 'tx-1',
      kind: 'identity',
      explanation:
        'Exact match on type, date, amount, and original description.',
    });
  });

  it('does not use identity matching when the row has an external ID', () => {
    const evaluation = evaluate(
      [row({ sourceDescription: 'Coffee' })],
      [
        tx({
          id: 'tx-identity',
          externalId: 'different-id',
        }),
      ]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
  });

  it('compares raw description, not the reviewed description', () => {
    const evaluation = evaluate(
      [
        row({
          externalId: null,
          reviewDescription: 'Morning coffee',
          sourceDescription: 'Coffee',
        }),
      ],
      [tx({ externalId: null, rawDescription: 'Coffee' })]
    ).get('row-1');

    expect(evaluation?.autoCandidate?.kind).toBe('identity');
  });
});

describe('evaluateImportMatches — same-import collisions', () => {
  it('flags a collision group as unresolved when no row is selected', () => {
    const rows = [
      row({ id: 'row-a', selectedForImport: false }),
      row({ id: 'row-b', selectedForImport: false }),
    ];
    const evaluations = evaluate(rows, []);

    expect(evaluations.get('row-a')?.collisionRowIds).toEqual(['row-b']);
    expect(evaluations.get('row-b')?.collisionRowIds).toEqual(['row-a']);
    expect(evaluations.get('row-a')?.issues).toContain('collision');
    expect(evaluations.get('row-b')?.issues).toContain('collision');
  });

  it('flags a collision group as unresolved when more than one row is selected', () => {
    const rows = [
      row({ id: 'row-a', selectedForImport: true }),
      row({ id: 'row-b', selectedForImport: true }),
    ];
    const evaluations = evaluate(rows, []);

    expect(evaluations.get('row-a')?.issues).toContain('collision');
    expect(evaluations.get('row-b')?.issues).toContain('collision');
  });

  it('clears the collision once exactly one colliding row is selected', () => {
    const rows = [
      row({ id: 'row-a', selectedForImport: true }),
      row({ id: 'row-b', selectedForImport: false }),
    ];
    const evaluations = evaluate(rows, []);

    expect(evaluations.get('row-a')?.issues).not.toContain('collision');
    expect(evaluations.get('row-b')?.issues).not.toContain('collision');
  });

  it('flags two selected rows that accept the same existing transaction', () => {
    const existing = tx({ id: 'tx-shared', externalId: null });
    const evaluations = evaluate(
      [
        row({
          id: 'row-a',
          externalId: null,
          selectedForImport: true,
          reviewMatchedTransactionId: 'tx-shared',
        }),
        row({
          id: 'row-b',
          externalId: null,
          selectedForImport: true,
          reviewMatchedTransactionId: 'tx-shared',
        }),
      ],
      [existing]
    );

    expect(evaluations.get('row-a')?.acceptedMatch?.transactionId).toBe(
      'tx-shared'
    );
    expect(evaluations.get('row-b')?.acceptedMatch?.transactionId).toBe(
      'tx-shared'
    );
    expect(evaluations.get('row-a')?.issues).toContain('duplicate_target');
    expect(evaluations.get('row-b')?.issues).toContain('duplicate_target');
  });
});

const settlementRow = (overrides: Partial<ImportMatchDraftRow> = {}) =>
  row({
    externalId: null,
    reviewType: 'settlement',
    parsedType: 'refund',
    reviewDate: '2026-12-15',
    parsedDate: '2026-12-15',
    reviewAmount: 120000,
    parsedAmount: 120000,
    sourceDescription: 'PAYMENT THANK YOU',
    parsedDescription: 'PAYMENT THANK YOU',
    reviewDescription: 'Bill Payment',
    ...overrides,
  });

const settlementTx = (overrides: Partial<MatchTargetFact> = {}) =>
  tx({
    type: 'settlement',
    date: '2026-12-15',
    amount: 120000,
    externalId: null,
    description: 'December card',
    rawDescription: null,
    ...overrides,
  });

describe('evaluateImportMatches — settlements', () => {
  it.each(['2026-12-15', '2026-12-08', '2026-12-22'])(
    'matches by itself a settlement recorded for %s, whatever it is called',
    (date) => {
      const evaluation = evaluate(
        [settlementRow()],
        [settlementTx({ date })]
      ).get('row-1');

      expect(evaluation?.autoCandidate?.transactionId).toBe('tx-1');
      expect(evaluation?.issues).toEqual([]);
    }
  );

  it('asks about one recorded more than seven days away', () => {
    const evaluation = evaluate(
      [settlementRow()],
      [settlementTx({ date: '2026-12-07' })]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
    expect(evaluation?.advisoryCandidates).toMatchObject([
      { transactionId: 'tx-1', kind: 'distant_settlement' },
    ]);
    expect(evaluation?.issues).toEqual(['advisory_unresolved']);
  });

  it('offers every recorded settlement that fits', () => {
    const evaluation = evaluate(
      [settlementRow()],
      [
        settlementTx({ id: 'tx-far', date: '2026-12-10' }),
        settlementTx({ id: 'tx-near', date: '2026-12-14' }),
      ]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
    expect(
      evaluation?.advisoryCandidates.map((item) => item.transactionId)
    ).toEqual(['tx-near', 'tx-far']);
    expect(evaluation?.issues).toEqual(['advisory_unresolved']);
  });

  it('pairs two payments of the same amount once one of them has a single fit', () => {
    const evaluations = evaluate(
      [
        settlementRow({ id: 'row-late' }),
        settlementRow({ id: 'row-early', reviewDate: '2026-12-02' }),
      ],
      [
        settlementTx({ id: 'tx-early', date: '2026-12-08' }),
        settlementTx({ id: 'tx-late', date: '2026-12-16' }),
      ]
    );

    expect(evaluations.get('row-early')?.autoCandidate?.transactionId).toBe(
      'tx-early'
    );
    expect(evaluations.get('row-late')?.autoCandidate?.transactionId).toBe(
      'tx-late'
    );
  });
});

describe('evaluateImportMatches — purchases and refunds', () => {
  const purchase = (overrides: Partial<ImportMatchDraftRow> = {}) =>
    row({
      externalId: null,
      reviewDate: '2026-12-12',
      reviewAmount: 5400,
      sourceDescription: 'PIZZERIA LIBRETTO TORONTO ON',
      reviewDescription: 'Pizzeria Libretto',
      ...overrides,
    });
  const recorded = (overrides: Partial<MatchTargetFact> = {}) =>
    tx({
      externalId: null,
      date: '2026-12-11',
      amount: 5400,
      description: 'Pizzeria Libretto',
      rawDescription: null,
      ...overrides,
    });

  it('matches the same place bought on Dec 11 and billed on Dec 12', () => {
    const evaluation = evaluate([purchase()], [recorded()]).get('row-1');

    expect(evaluation?.autoCandidate).toEqual({
      transactionId: 'tx-1',
      kind: 'same_place',
      explanation: 'Same place and amount, within 3 days.',
      description: 'Pizzeria Libretto',
      date: '2026-12-11',
      amount: 5400,
    });
  });

  it('does not match the same place four days apart', () => {
    const evaluation = evaluate(
      [purchase()],
      [recorded({ date: '2026-12-08' })]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
    expect(evaluation?.advisoryCandidates).toEqual([]);
  });

  it('matches a refund from the same place', () => {
    const evaluation = evaluate(
      [purchase({ reviewType: 'refund' })],
      [recorded({ type: 'refund' })]
    ).get('row-1');

    expect(evaluation?.autoCandidate?.kind).toBe('same_place');
  });

  it('asks about the same amount under a different name, even when selected', () => {
    const evaluation = evaluate(
      [purchase({ selectedForImport: true })],
      [recorded({ description: 'Dinner with Sam' })]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
    expect(evaluation?.acceptedMatch).toBeNull();
    expect(evaluation?.advisoryCandidates).toMatchObject([
      { kind: 'different_name', description: 'Dinner with Sam' },
    ]);
    expect(evaluation?.issues).toEqual(['advisory_unresolved']);
  });

  it('does not read part of a word as the same place', () => {
    const evaluation = evaluate(
      [purchase({ sourceDescription: 'CAFETERIA', reviewDescription: null })],
      [recorded({ description: 'Cafe' })]
    ).get('row-1');

    expect(evaluation?.advisoryCandidates[0]?.kind).toBe('different_name');
  });

  it('gives one recorded fare to one of three equal lines', () => {
    const fares = ['row-1', 'row-2', 'row-3'].map((id) =>
      purchase({
        id,
        reviewAmount: 330,
        sourceDescription: 'PRESTO FARE',
        reviewDescription: 'Presto',
      })
    );
    const evaluations = evaluate(fares, [
      recorded({ amount: 330, description: 'Presto' }),
    ]);

    const matched = fares.filter(
      ({ id }) => evaluations.get(id)?.autoCandidate
    );
    expect(matched).toHaveLength(1);
    for (const evaluation of evaluations.values()) {
      expect(evaluation.advisoryCandidates).toEqual([]);
      expect(evaluation.issues).toEqual([]);
    }
  });

  it('asks about a nearby amount on the same date', () => {
    const evaluation = evaluate(
      [row({ externalId: null, reviewAmount: 4318 })],
      [tx({ externalId: null })]
    ).get('row-1');

    expect(evaluation?.autoCandidate).toBeNull();
    expect(evaluation?.advisoryCandidates).toMatchObject([
      { kind: 'near_amount' },
    ]);
  });
});

describe('evaluateImportMatches — choices already made', () => {
  it('accepts an automatic match only on a selected row', () => {
    const accepted = (selectedForImport: boolean) =>
      evaluate([row({ selectedForImport })], [tx()]).get('row-1')
        ?.acceptedMatch;

    expect(accepted(true)).toEqual({
      transactionId: 'tx-1',
      kind: 'external_id',
    });
    expect(accepted(false)).toBeNull();
  });

  it('keeps a chosen match, and leaves the other line without it', () => {
    const chosen = settlementRow({
      id: 'row-chosen',
      reviewDate: '2026-12-09',
      reviewMatchedTransactionId: 'tx-1',
    });
    const closer = settlementRow({ id: 'row-closer' });
    const evaluations = evaluate([closer, chosen], [settlementTx()]);

    expect(evaluations.get('row-chosen')?.savedCandidate?.transactionId).toBe(
      'tx-1'
    );
    expect(evaluations.get('row-closer')).toMatchObject({
      autoCandidate: null,
      advisoryCandidates: [],
      issues: [],
    });
  });

  it('does not match again a line someone said is not a match', () => {
    const evaluation = evaluate(
      [settlementRow({ selectedForImport: true, reviewMatchDismissed: true })],
      [settlementTx()]
    ).get('row-1');

    expect(evaluation).toMatchObject({
      autoCandidate: null,
      acceptedMatch: null,
      issues: [],
    });
  });

  it('still matches a shared bank reference on a dismissed line', () => {
    const evaluation = evaluate(
      [row({ selectedForImport: true, reviewMatchDismissed: true })],
      [tx()]
    ).get('row-1');

    expect(evaluation?.acceptedMatch?.transactionId).toBe('tx-1');
  });

  it('keeps an external-ID decision after amount changes because the bank id still matches', () => {
    const evaluation = evaluate(
      [
        row({
          selectedForImport: true,
          reviewMatchedTransactionId: 'tx-1',
          reviewAmount: 5000,
        }),
      ],
      [tx()]
    ).get('row-1');

    expect(evaluation?.acceptedMatch?.kind).toBe('external_id');
    expect(evaluation?.acceptedMatchValid).toBe(true);
  });

  it('blocks a chosen match that an edit made wrong, without replacing it', () => {
    const evaluation = evaluate(
      [
        row({
          externalId: null,
          selectedForImport: true,
          reviewMatchedTransactionId: 'tx-1',
          reviewAmount: 9000,
        }),
      ],
      [
        tx({ externalId: null }),
        tx({ id: 'tx-2', externalId: null, amount: 9000 }),
      ]
    ).get('row-1');

    expect(evaluation?.acceptedMatch).toBeNull();
    expect(evaluation?.autoCandidate).toBeNull();
    expect(evaluation?.issues).toEqual(['invalidated_decision']);
    expect(evaluation?.acceptedMatchValid).toBe(false);
    expect(evaluation?.advisoryCandidates).toMatchObject([
      { transactionId: 'tx-2' },
    ]);
  });
});

describe('deriveImportMatchReviewUiState', () => {
  it('lets the person clear an invalid choice when nothing else is offered', () => {
    const saved = row({
      externalId: null,
      reviewMatchedTransactionId: 'tx-gone',
    });
    const ui = deriveImportMatchReviewUiState(
      saved,
      evaluate([saved], []).get('row-1')
    );

    expect(ui).toMatchObject({ canClear: true, canDismiss: false, offers: [] });
  });

  it('lets the person turn down a guess but not a shared bank reference', () => {
    const canDismiss = (line: ImportMatchDraftRow, target: MatchTargetFact) =>
      deriveImportMatchReviewUiState(
        line,
        evaluate([line], [target]).get('row-1')
      ).canDismiss;

    expect(canDismiss(settlementRow(), settlementTx())).toBe(true);
    expect(canDismiss(row(), tx())).toBe(false);
  });
});
