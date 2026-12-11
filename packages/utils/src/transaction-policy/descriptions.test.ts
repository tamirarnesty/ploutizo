import { describe, expect, it } from 'vitest';
import {
  formatGeneratedTransactionDescription,
  formatGeneratedTransactionDescriptionFromAccounts,
  formatSettlementDescription,
} from './descriptions';

describe('formatSettlementDescription', () => {
  it('falls back to card-only when paid-from is absent', () => {
    expect(formatSettlementDescription('TD Visa')).toBe('Settlement: TD Visa');
    expect(formatSettlementDescription('TD Visa', null)).toBe(
      'Settlement: TD Visa'
    );
  });
});

describe('formatGeneratedTransactionDescription', () => {
  it('builds settlement descriptions from account names', () => {
    expect(
      formatGeneratedTransactionDescription({
        type: 'settlement',
        accountName: 'Amex Cobalt',
        counterpartAccountName: 'Emily WS',
      })
    ).toBe('Settlement from Emily WS to Amex Cobalt');
  });

  it('uses card-only settlement copy when paid-from is absent', () => {
    expect(
      formatGeneratedTransactionDescription({
        type: 'settlement',
        accountName: 'Amex Cobalt',
      })
    ).toBe('Settlement: Amex Cobalt');
  });

  it('returns empty refund text when no linked transaction is selected', () => {
    expect(
      formatGeneratedTransactionDescription({
        type: 'refund',
        accountName: 'Chequing',
        refundOf: '',
      })
    ).toBe('');
  });

  it('builds linked-refund copy from the original description', () => {
    expect(
      formatGeneratedTransactionDescription({
        type: 'refund',
        accountName: 'Chequing',
        refundOf: 'tx-1',
        refundOriginalDescription: 'Coffee',
      })
    ).toBe('Refund of Coffee');
  });

  it('builds transfer and contribution copy from account names', () => {
    expect(
      formatGeneratedTransactionDescription({
        type: 'transfer',
        accountName: 'Chequing',
        counterpartAccountName: 'Savings',
      })
    ).toBe('Transfer from Chequing to Savings');
    expect(
      formatGeneratedTransactionDescription({
        type: 'contribution',
        accountName: 'Chequing',
        counterpartAccountName: 'FHSA',
      })
    ).toBe('Contribution from Chequing to FHSA');
  });

  it('returns empty text for manual transaction types', () => {
    expect(
      formatGeneratedTransactionDescription({
        type: 'expense',
        accountName: 'Chequing',
      })
    ).toBe('');
  });
});

describe('formatGeneratedTransactionDescriptionFromAccounts', () => {
  it('resolves account names from the provided account list', () => {
    expect(
      formatGeneratedTransactionDescriptionFromAccounts(
        {
          type: 'transfer',
          accountId: 'source-1',
          counterpartAccountId: 'dest-1',
        },
        [
          { id: 'source-1', name: 'Chequing' },
          { id: 'dest-1', name: 'Savings' },
        ]
      )
    ).toBe('Transfer from Chequing to Savings');
  });

  it('uses card-only settlement copy when counterpart account is not selected', () => {
    expect(
      formatGeneratedTransactionDescriptionFromAccounts(
        {
          type: 'settlement',
          accountId: 'card-1',
          counterpartAccountId: '',
        },
        [{ id: 'card-1', name: 'Amex Cobalt' }]
      )
    ).toBe('Settlement: Amex Cobalt');
  });

  it('builds linked-refund copy when the original description is provided', () => {
    expect(
      formatGeneratedTransactionDescriptionFromAccounts(
        {
          type: 'refund',
          accountId: 'card-1',
          refundOf: 'tx-1',
          refundOriginalDescription: 'Coffee',
        },
        [{ id: 'card-1', name: 'Amex Cobalt' }]
      )
    ).toBe('Refund of Coffee');
  });

  it('builds contribution copy from the provided account list', () => {
    expect(
      formatGeneratedTransactionDescriptionFromAccounts(
        {
          type: 'contribution',
          accountId: 'source-1',
          counterpartAccountId: 'dest-1',
        },
        [
          { id: 'source-1', name: 'Chequing' },
          { id: 'dest-1', name: 'FHSA' },
        ]
      )
    ).toBe('Contribution from Chequing to FHSA');
  });
});
