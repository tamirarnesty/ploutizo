import {
  dateSpan,
  evaluateImportDraft,
  importLineGroup,
  memberFullLabel,
  resolvedImportMatch,
  toImportDraftDurableRowFromDraftRow,
} from '@ploutizo/utils';
import { resolveReviewedImportValues } from '@ploutizo/utils/reviewed-import-values';
import type { Category, ImportDraft, OrgMember } from '@ploutizo/validators';
import type {
  ImportRowReviewBlocker,
  ImportTransactionType,
} from '@ploutizo/types';

export type StatementLineGroup = ReturnType<typeof importLineGroup>;

export interface StatementLine {
  id: string;
  group: StatementLineGroup;
  /** Null when it can't be read, and then `fileDate` is what the file says. */
  date: string | null;
  fileDate: string | null;
  amount: number | null;
  fileAmount: string | null;
  type: ImportTransactionType | null;
  description: string | null;
  /** The bank's own wording. */
  bankDescription: string | null;
  category: Category | null;
  /** It has a category, but one that is archived and so has no name here. */
  hasArchivedCategory: boolean;
  /** The account that paid a settlement. */
  paidFrom: string | null;
  assignees: OrgMember[];
  note: string | null;
  /** What a person still has to answer. */
  questions: readonly ImportRowReviewBlocker[];
}

export interface StatementLineNames {
  categories: readonly Category[];
  members: readonly OrgMember[];
  accounts: readonly { id: string; name: string }[];
}

/** An import's lines, each in its group and with its names filled in. */
export const toStatementLines = (
  draft: ImportDraft,
  { categories, members, accounts }: StatementLineNames
): StatementLine[] => {
  const evaluations = evaluateImportDraft(
    // Every line goes in, so a refund can count on the line it refunds.
    draft.rows.map((row) => toImportDraftDurableRowFromDraftRow(row, true)),
    {
      targetAccountId: draft.account.id,
      existingExpenses: new Map(Object.entries(draft.refundTargetFacts)),
      existingTransactions: Object.values(draft.matchTargetFacts),
      priorRefundsByTarget: new Map(Object.entries(draft.priorRefundsByTarget)),
    }
  );

  return draft.rows.map((row) => {
    const evaluation = evaluations.get(row.id)!;
    const values = resolveReviewedImportValues(row);
    const category =
      categories.find(({ id }) => id === values.categoryId) ?? null;
    const match = resolvedImportMatch(evaluation.match);
    const payerId =
      (match &&
        draft.matchTargetFacts[match.transactionId].counterpartAccountId) ??
      values.counterpartAccountId;
    const assigneeIds = new Set(values.assigneeMemberIds);
    return {
      id: row.id,
      group: importLineGroup(evaluation),
      date: values.date,
      fileDate: row.sourceDate,
      amount: values.amount,
      fileAmount: row.sourceAmount,
      type: values.type,
      description: values.description,
      bankDescription: row.sourceDescription,
      category,
      hasArchivedCategory: values.categoryId !== null && !category,
      paidFrom: accounts.find(({ id }) => id === payerId)?.name ?? null,
      assignees: members.filter(({ id }) => assigneeIds.has(id)),
      note: values.notes,
      questions: evaluation.blockers,
    };
  });
};

/** Looks in the description, the bank's own wording and the note. */
export const searchStatementLines = (
  lines: readonly StatementLine[],
  search: string
): readonly StatementLine[] => {
  const wanted = search.trim().toLowerCase();
  if (!wanted) return lines;
  return lines.filter(({ description, bankDescription, note }) =>
    [description, bankDescription, note].some((text) =>
      text?.toLowerCase().includes(wanted)
    )
  );
};

/** First and last date, or null when no line has one. */
export const statementLineDates = (lines: readonly StatementLine[]) =>
  dateSpan(lines.flatMap(({ date }) => date ?? []));

export const sumStatementLines = (
  lines: readonly StatementLine[],
  type: ImportTransactionType
) =>
  lines.reduce(
    (sum, line) => (line.type === type ? sum + (line.amount ?? 0) : sum),
    0
  );

const SORT_VALUES = {
  date: (line) => line.date,
  type: (line) => line.type,
  description: (line) => line.description?.toLowerCase(),
  category: (line) => (line.category?.name ?? line.paidFrom)?.toLowerCase(),
  assignees: (line) => line.assignees.map(memberFullLabel).join(),
  note: (line) => line.note?.toLowerCase(),
  // Money in counts against money out, as the signs on screen do.
  amount: (line) =>
    line.amount === null || line.type === 'expense'
      ? line.amount
      : -line.amount,
} satisfies Record<
  string,
  (line: StatementLine) => string | number | null | undefined
>;

export type StatementSort = { id: keyof typeof SORT_VALUES; desc: boolean };

/** Lines with nothing in that column stay last, either way round. */
export const sortStatementLines = (
  lines: readonly StatementLine[],
  { id, desc }: StatementSort
): StatementLine[] => {
  const valueOf: (line: StatementLine) => string | number | null | undefined =
    SORT_VALUES[id];
  const isEmpty = (value: unknown) => value == null || value === '';
  return [...lines].sort((a, b) => {
    const [left, right] = [valueOf(a), valueOf(b)];
    if (isEmpty(left) || isEmpty(right)) {
      return Number(isEmpty(left)) - Number(isEmpty(right));
    }
    const order =
      typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), 'en-CA');
    return desc ? -order : order;
  });
};
