import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createOrgContext, openOrgDb } from '@ploutizo/db/org';
import { systemDb } from '@ploutizo/db/system';
import {
  accountMembers,
  accounts,
  categories,
  importBatchRows,
  importBatches,
  importTransactionLinks,
  merchantRules,
  transactionAssignees,
  transactionTags,
  transactions,
} from '@ploutizo/db/schema';
import {
  deleteOrg,
  deleteUsers,
  getAccountById,
  getTransactionById,
  seedAccount,
  seedAccountMember,
  seedCategory,
  seedImportBatch,
  seedImportDraftRow,
  seedMerchantRule,
  seedOrg,
  seedOrgMember,
  seedTag,
  seedTransaction,
  seedTransactionAssignee,
  seedTransactionTag,
  seedUser,
} from './data';
import { listAccountMemberDetails } from '@/data/accounts';
import { listRefundTargetExpensesByIds } from '@/data/import-refund-targets';
import { completeImportBatch, insertImportBatchRows } from '@/data/imports';
import { listSettlementBalances } from '@/data/settlements';
import {
  insertTransactionTags,
  replaceTransactionTags,
} from '@/data/transactions';
import { createAccount, updateAccount } from '@/services/accounts';
import { reorderCategories } from '@/services/categories';
import { finalizeImportDraft } from '@/services/import-finalize';
import { createImportDraft, updateImportDraftRows } from '@/services/imports';
import { reorderMerchantRules } from '@/services/merchant-rules';
import { getSettlementBalances } from '@/services/settlements';
import { createTransaction } from '@/services/transaction-create';
import { updateTransaction } from '@/services/transactions';

// Every data call runs for real against Postgres. A test makes one late call
// in a block fail, then checks that the block's earlier writes are gone.
vi.mock('@/data/accounts', { spy: true });
vi.mock('@/data/import-refund-targets', { spy: true });
vi.mock('@/data/imports', { spy: true });
vi.mock('@/data/settlements', { spy: true });
vi.mock('@/data/transactions', { spy: true });

const ORG = `org_atomicity_${crypto.randomUUID()}`;
const ctx = createOrgContext(ORG);
const BOOM = new Error('late failure');

const userIds: string[] = [];
let memberId = '';
let otherMemberId = '';
let accountId = '';
let categoryId = '';
let tagId = '';

const seedMember = async () => {
  const id = crypto.randomUUID();
  const user = await seedUser(`user_${id}`, `${id}@example.test`);
  userIds.push(user.id);
  return (await seedOrgMember(ORG, user.id)).id;
};

const expense = (overrides: { amount: number; description: string }) => ({
  type: 'expense' as const,
  accountId,
  date: '2026-05-01',
  categoryId,
  ...overrides,
});

beforeAll(async () => {
  await seedOrg(ORG);
  memberId = await seedMember();
  otherMemberId = await seedMember();
  accountId = (await seedAccount(ORG, 'Chequing')).id;
  categoryId = (await seedCategory(ORG, 'Dining')).id;
  tagId = (await seedTag(ORG, 'work')).id;
});

afterAll(async () => {
  await deleteOrg(ORG);
  await deleteUsers(userIds);
});

describe('account writes', () => {
  it('create leaves no account when a later step fails', async () => {
    vi.mocked(listAccountMemberDetails).mockRejectedValueOnce(BOOM);

    await expect(
      createAccount(ctx, {
        name: 'Half made',
        type: 'chequing',
        institutionId: 'td',
        lastFour: undefined,
        memberIds: [memberId],
        statementDueDay: null,
      })
    ).rejects.toThrow(BOOM);

    const rows = await systemDb
      .select()
      .from(accounts)
      .where(eq(accounts.name, 'Half made'));
    expect(rows).toEqual([]);
  });

  it('update keeps the old name and members when a later step fails', async () => {
    const account = await seedAccount(ORG, 'Before');
    await seedAccountMember(account.id, memberId);
    vi.mocked(listAccountMemberDetails).mockRejectedValueOnce(BOOM);

    await expect(
      updateAccount(ctx, account.id, {
        name: 'After',
        institutionId: 'td',
        memberIds: [otherMemberId],
      })
    ).rejects.toThrow(BOOM);

    expect((await getAccountById(account.id))?.name).toBe('Before');
    const members = await systemDb
      .select()
      .from(accountMembers)
      .where(eq(accountMembers.accountId, account.id));
    expect(members.map((row) => row.memberId)).toEqual([memberId]);
  });
});

describe('transaction writes', () => {
  it('create leaves no transaction or assignees when tags fail', async () => {
    const assigneesBefore = await systemDb.$count(
      transactionAssignees,
      eq(transactionAssignees.memberId, memberId)
    );
    vi.mocked(insertTransactionTags).mockRejectedValueOnce(BOOM);

    await expect(
      createTransaction(ctx, {
        ...expense({ amount: 1000, description: 'Half created' }),
        tagIds: [tagId],
        assignees: [{ memberId, amountCents: 1000, percentage: 100 }],
      })
    ).rejects.toThrow(BOOM);

    const rows = await systemDb
      .select()
      .from(transactions)
      .where(eq(transactions.description, 'Half created'));
    expect(rows).toEqual([]);
    expect(
      await systemDb.$count(
        transactionAssignees,
        eq(transactionAssignees.memberId, memberId)
      )
    ).toBe(assigneesBefore);
  });

  it('update keeps the old row, assignees and tags when tags fail', async () => {
    const transaction = await seedTransaction(ORG, accountId, {
      categoryId,
      description: 'Before',
    });
    await seedTransactionAssignee(transaction.id, memberId, 1000);
    await seedTransactionTag(transaction.id, tagId);
    vi.mocked(replaceTransactionTags).mockRejectedValueOnce(BOOM);

    await expect(
      updateTransaction(ctx, transaction.id, {
        ...expense({ amount: 2000, description: 'After' }),
        tagIds: [],
        assignees: [
          { memberId: otherMemberId, amountCents: 2000, percentage: 100 },
        ],
      })
    ).rejects.toThrow(BOOM);

    expect(await getTransactionById(transaction.id)).toMatchObject({
      amount: 1000,
      description: 'Before',
    });
    const assignees = await systemDb
      .select()
      .from(transactionAssignees)
      .where(eq(transactionAssignees.transactionId, transaction.id));
    expect(assignees.map((row) => row.memberId)).toEqual([memberId]);
    expect(
      await systemDb.$count(
        transactionTags,
        eq(transactionTags.transactionId, transaction.id)
      )
    ).toBe(1);
  });
});

describe('import writes', () => {
  it('upload leaves no draft when its rows fail', async () => {
    const card = await seedAccount(ORG, 'Upload card', null, 'credit_card');
    vi.mocked(insertImportBatchRows).mockRejectedValueOnce(BOOM);

    await expect(
      createImportDraft(ctx, {
        accountId: card.id,
        fileName: 'statement.csv',
        content:
          'date,amount,description,type\n2026-05-02,42.18,Coffee,expense',
        selection: { kind: 'profile', profileId: 'internal' },
      })
    ).rejects.toThrow(BOOM);

    expect(insertImportBatchRows).toHaveBeenCalledOnce();
    expect(
      await systemDb.$count(importBatches, eq(importBatches.accountId, card.id))
    ).toBe(0);
  });

  it('row edits are undone when loading refund facts fails', async () => {
    const card = await seedAccount(ORG, 'Edit card', null, 'credit_card');
    const target = await seedTransaction(ORG, card.id);
    const batch = await seedImportBatch(ORG, card.id);
    const row = await seedImportDraftRow(ORG, batch.id, 1);
    vi.mocked(listRefundTargetExpensesByIds).mockRejectedValueOnce(BOOM);

    await expect(
      updateImportDraftRows(ctx, batch.id, {
        rows: [
          { id: row.id, reviewNotes: 'edited', reviewRefundOf: target.id },
        ],
      })
    ).rejects.toThrow(BOOM);

    const [stored] = await systemDb
      .select()
      .from(importBatchRows)
      .where(eq(importBatchRows.id, row.id));
    expect(stored).toMatchObject({ reviewNotes: null, reviewRefundOf: null });
  });

  it('finalize leaves the draft open with no transactions or links when it fails after completing the batch', async () => {
    const card = await seedAccount(ORG, 'Finalize card', null, 'credit_card');
    const batch = await seedImportBatch(ORG, card.id, { rowCount: 1 });
    const row = await seedImportDraftRow(ORG, batch.id, 1, {
      reviewCategoryId: categoryId,
      reviewAssigneeMemberIds: [memberId],
    });
    const actual = await vi.importActual<{
      completeImportBatch: typeof completeImportBatch;
    }>('@/data/imports');
    vi.mocked(completeImportBatch).mockImplementationOnce(async (o, values) => {
      const completed = await actual.completeImportBatch(o, values);
      expect(completed).not.toBeNull();
      throw BOOM;
    });
    const request = { batchId: batch.id, rowIds: [row.id] };

    await expect(finalizeImportDraft(ctx, request)).rejects.toThrow(BOOM);

    const [stored] = await systemDb
      .select()
      .from(importBatches)
      .where(eq(importBatches.id, batch.id));
    expect(stored.status).toBe('draft');
    expect(
      await systemDb.$count(transactions, eq(transactions.accountId, card.id))
    ).toBe(0);
    expect(
      await systemDb.$count(
        importTransactionLinks,
        eq(importTransactionLinks.batchId, batch.id)
      )
    ).toBe(0);

    // Nothing was left half done, so the same request then goes through.
    await expect(finalizeImportDraft(ctx, request)).resolves.toMatchObject({
      status: 'completed',
      createdCount: 1,
    });
  });
});

describe('reordering', () => {
  // The last id is not a uuid, so Postgres rejects that update.
  it('categories keep their order when one update fails', async () => {
    const first = await seedCategory(ORG, 'First');
    const second = await seedCategory(ORG, 'Second');

    await expect(
      reorderCategories(ctx, [categoryId, first.id, second.id, 'not-a-uuid'])
    ).rejects.toThrow();

    const rows = await systemDb
      .select({ sortOrder: categories.sortOrder })
      .from(categories)
      .where(eq(categories.orgId, ORG));
    expect(rows.map((row) => row.sortOrder)).toEqual([0, 0, 0]);
  });

  it('merchant rules keep their order when one update fails', async () => {
    const rules = [
      await seedMerchantRule(ORG, 'one'),
      await seedMerchantRule(ORG, 'two'),
    ];
    const before = rules.map((rule) => rule.priority);

    await expect(
      reorderMerchantRules(ctx, [
        ...rules.map((rule) => rule.id).reverse(),
        'not-a-uuid',
      ])
    ).rejects.toThrow();

    const rows = await systemDb
      .select({ priority: merchantRules.priority })
      .from(merchantRules)
      .where(eq(merchantRules.orgId, ORG));
    expect(rows.map((row) => row.priority)).toEqual(before);
  });
});

describe('settlement balances', () => {
  it('read inside one repeatable-read, read-only snapshot', async () => {
    let settings: unknown;
    vi.mocked(listSettlementBalances).mockImplementationOnce(async (o) => {
      const result = await openOrgDb(o).exec.execute(
        sql`select current_setting('transaction_isolation') as isolation,
          current_setting('transaction_read_only') as read_only`
      );
      settings = result.rows[0];
      return [];
    });

    await getSettlementBalances(ctx);

    expect(settings).toEqual({ isolation: 'repeatable read', read_only: 'on' });
  });
});
