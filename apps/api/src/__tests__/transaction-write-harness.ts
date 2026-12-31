import { vi } from 'vitest';
import { createOrgContext } from '@ploutizo/db/org';
import type { AccountType } from '@ploutizo/types';
import type { AccountWriteReference } from '@/data/accounts';
import {
  fetchAccountWriteReference,
  lockAccountWriteReferences,
} from '@/data/accounts';
import { categoryExistsInOrg, listCategoryIdsInOrg } from '@/data/categories';
import { allOrgMembersInOrg, listOrgMemberIdsInOrg } from '@/data/org-members';
import { allTagsInOrg, listTagIdsInOrg } from '@/data/tags';

import { fetchImportBatchInOrg } from '@/data/imports';

import {
  insertTransactionAssignees,
  insertTransactionRows,
  insertTransactionTags,
  listTransactionIdsInOrg,
  transactionExistsInOrg,
} from '@/data/transactions';

export const ORG = 'org_a';
export const CTX = createOrgContext(ORG);
export const ACCOUNT = '550e8400-e29b-41d4-a716-446655440010';
export const FUNDING = '550e8400-e29b-41d4-a716-446655440011';
export const MEMBER = '550e8400-e29b-41d4-a716-446655440020';
export const CATEGORY = '550e8400-e29b-41d4-a716-446655440030';
export const TAG = '550e8400-e29b-41d4-a716-446655440035';
export const BATCH = '550e8400-e29b-41d4-a716-446655440040';
export const TXN = '550e8400-e29b-41d4-a716-446655440080';

type InsertTable =
  'transactions' | 'transaction_assignees' | 'transaction_tags';

type InsertCall = { table: InsertTable; rows: Record<string, unknown>[] };

export const insertCalls: InsertCall[] = [];
const insertErrors = new Map<InsertTable, unknown>();

export const failInsert = (table: InsertTable, error: unknown) => {
  insertErrors.set(table, error);
};

export const insertedRows = (table: InsertTable) =>
  insertCalls.filter((call) => call.table === table).flatMap((c) => c.rows);

/** Records one multi-row INSERT, or fails it when the test asked for that. */
const recordInsert = (
  table: InsertTable,
  rows: readonly Record<string, unknown>[]
) => {
  insertCalls.push({ table, rows: [...rows] });
  const error = insertErrors.get(table);
  return error === undefined ? Promise.resolve() : Promise.reject(error);
};

vi.mock('@ploutizo/db/org', () => import('@/__tests__/org-db-mock'));

vi.mock('@/data/transactions', () => ({
  enrichOrgTransactions: vi.fn(),
  fetchTransactionById: vi.fn(),
  updateTransactionRow: vi.fn(),
  replaceTransactionAssignees: vi.fn(),
  replaceTransactionTags: vi.fn(),
  listOrgTransactions: vi.fn(),
  countOrgTransactions: vi.fn(),
  transactionExistsInOrg: vi.fn(),
  listTransactionIdsInOrg: vi.fn(),
  insertTransactionRows: vi.fn(),
  insertTransactionAssignees: vi.fn(),
  insertTransactionTags: vi.fn(),
  softDeleteTransactionById: vi.fn(),
  restoreTransactionById: vi.fn(),
}));

vi.mock('@/data/accounts', () => ({
  fetchAccountWriteReference: vi.fn(),
  lockAccountWriteReferences: vi.fn(),
}));

vi.mock('@/data/categories', () => ({
  categoryExistsInOrg: vi.fn(),
  listCategoryIdsInOrg: vi.fn(),
}));

vi.mock('@/data/org-members', () => ({
  allOrgMembersInOrg: vi.fn(),
  listOrgMemberIdsInOrg: vi.fn(),
}));

vi.mock('@/data/tags', () => ({
  allTagsInOrg: vi.fn(),
  listTagIdsInOrg: vi.fn(),
}));

vi.mock('@/data/imports', async (importOriginal) => {
  const actual = await importOriginal();
  if (typeof actual !== 'object' || actual === null) {
    throw new Error('Unexpected @/data/imports module shape.');
  }
  return { ...actual, fetchImportBatchInOrg: vi.fn() };
});

export const accountRef = (
  id: string,
  type: AccountType,
  archivedAt: Date | null = null
): AccountWriteReference => ({ id, type, archivedAt });

export type OrgState = {
  accounts?: AccountWriteReference[];
  categoryIds?: string[];
  tagIds?: string[];
  memberIds?: string[];
  transactionIds?: string[];
  importBatchIds?: string[];
};

/**
 * Wire the mocked org-scoped queries to one in-memory org. RETURNING echoes
 * the inserted rows in reverse so callers that rely on VALUES order fail.
 */
export const seedOrg = (state: OrgState) => {
  const accounts = new Map(
    (state.accounts ?? []).map((account) => [account.id, account])
  );
  const inOrg =
    (ids: string[] = []) =>
    (_o: unknown, requested: readonly string[]) =>
      Promise.resolve(new Set(requested.filter((id) => ids.includes(id))));
  const allInOrg =
    (ids: string[] = []) =>
    (_o: unknown, requested: string[]) =>
      Promise.resolve(requested.every((id) => ids.includes(id)));

  vi.mocked(lockAccountWriteReferences).mockImplementation((_o, ids) =>
    Promise.resolve(
      ids.flatMap((id) => {
        const account = accounts.get(id);
        return account ? [account] : [];
      })
    )
  );
  vi.mocked(listCategoryIdsInOrg).mockImplementation(inOrg(state.categoryIds));
  vi.mocked(listTagIdsInOrg).mockImplementation(inOrg(state.tagIds));
  vi.mocked(listOrgMemberIdsInOrg).mockImplementation(inOrg(state.memberIds));
  vi.mocked(listTransactionIdsInOrg).mockImplementation(
    inOrg(state.transactionIds)
  );
  vi.mocked(fetchImportBatchInOrg).mockImplementation((_orgId, id) =>
    Promise.resolve(state.importBatchIds?.includes(id) ? { id } : null)
  );

  vi.mocked(insertTransactionRows).mockImplementation(async (o, rows) => {
    const { orgId } = o as unknown as { orgId: string };
    const stored = rows.map((row) => ({ ...row, orgId }));
    await recordInsert('transactions', stored);
    return stored.reverse() as never;
  });
  vi.mocked(insertTransactionAssignees).mockImplementation((_o, rows) =>
    recordInsert('transaction_assignees', rows)
  );
  vi.mocked(insertTransactionTags).mockImplementation((_o, rows) =>
    recordInsert('transaction_tags', rows)
  );

  vi.mocked(fetchAccountWriteReference).mockImplementation((_o, id) =>
    Promise.resolve(accounts.get(id) ?? null)
  );
  vi.mocked(transactionExistsInOrg).mockImplementation((_o, id) =>
    Promise.resolve(Boolean(state.transactionIds?.includes(id)))
  );
  vi.mocked(categoryExistsInOrg).mockImplementation((_o, id) =>
    Promise.resolve(Boolean(state.categoryIds?.includes(id)))
  );
  vi.mocked(allTagsInOrg).mockImplementation(allInOrg(state.tagIds));
  vi.mocked(allOrgMembersInOrg).mockImplementation(allInOrg(state.memberIds));
};

export const resetTransactionWriteHarness = () => {
  vi.clearAllMocks();
  insertCalls.length = 0;
  insertErrors.clear();
};

const queriedWithIds = (
  calls: readonly (readonly unknown[])[],
  idArgIndex: number
) =>
  calls.filter((call) => (call[idArgIndex] as readonly string[]).length > 0)
    .length;

/** Database round trips issued so far; empty id lists never reach the database. */
export const roundTrips = () => ({
  accountLocks: queriedWithIds(
    vi.mocked(lockAccountWriteReferences).mock.calls,
    1
  ),
  categories: queriedWithIds(vi.mocked(listCategoryIdsInOrg).mock.calls, 1),
  tags: queriedWithIds(vi.mocked(listTagIdsInOrg).mock.calls, 1),
  members: queriedWithIds(vi.mocked(listOrgMemberIdsInOrg).mock.calls, 1),
  refundTargets: queriedWithIds(
    vi.mocked(listTransactionIdsInOrg).mock.calls,
    1
  ),
  importBatches: vi.mocked(fetchImportBatchInOrg).mock.calls.length,
  inserts: insertCalls.map((call) => call.table),
});
