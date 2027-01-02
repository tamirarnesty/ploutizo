import { describe, expect, it } from 'vitest';
import { searchStatementLines, sortStatementLines } from './statementLines';
import type { StatementLine } from './statementLines';

const line = (id: string, fields: Partial<StatementLine>): StatementLine => ({
  id,
  group: 'ready',
  date: '2026-12-01',
  fileDate: null,
  amount: 100,
  fileAmount: null,
  type: 'expense',
  description: id,
  bankDescription: null,
  category: null,
  hasArchivedCategory: false,
  paidFrom: null,
  assignees: [],
  note: null,
  questions: [],
  ...fields,
});

const ids = (lines: readonly StatementLine[]) => lines.map(({ id }) => id);

describe('searching statement lines', () => {
  it("finds a line by its name, the bank's wording or its note", () => {
    const lines = [
      line('amazon', {
        description: 'Amazon',
        bankDescription: 'AMZN Mktp CA',
      }),
      line('indigo', { description: 'Indigo', note: 'Gift for Ada' }),
      line('presto', { description: 'Presto' }),
    ];

    expect(ids(searchStatementLines(lines, 'amzn'))).toEqual(['amazon']);
    expect(ids(searchStatementLines(lines, ' gift '))).toEqual(['indigo']);
    expect(ids(searchStatementLines(lines, 'PRES'))).toEqual(['presto']);
  });
});

describe('sorting statement lines', () => {
  it('keeps lines with nothing in the column last, either way round', () => {
    const lines = [
      line('unread', { date: null }),
      line('late', { date: '2026-12-23' }),
      line('early', { date: '2026-12-02' }),
    ];

    expect(ids(sortStatementLines(lines, { id: 'date', desc: false }))).toEqual(
      ['early', 'late', 'unread']
    );
    expect(ids(sortStatementLines(lines, { id: 'date', desc: true }))).toEqual([
      'late',
      'early',
      'unread',
    ]);
  });

  it('puts money in before money out', () => {
    const lines = [
      line('spent', { amount: 500 }),
      line('refund', { amount: 900, type: 'refund' }),
    ];

    expect(
      ids(sortStatementLines(lines, { id: 'amount', desc: false }))
    ).toEqual(['refund', 'spent']);
  });
});
