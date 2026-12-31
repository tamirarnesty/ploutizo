import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrgContext, withOrgTx } from '@ploutizo/db/org';
import { systemDb } from '@ploutizo/db/system';
import {
  transactionAssignees,
  transactionTags,
  transactions,
} from '@ploutizo/db/schema';
import type { TransactionCreate } from '@/services/transaction-create';
import {
  deleteOrg,
  deleteUsers,
  seedAccount,
  seedCategory,
  seedOrg,
  seedOrgMember,
  seedTag,
  seedUser,
} from '@/__tests__/data';
import { createTransactionsInTx } from '@/services/transaction-create';

const ORG = `org_bulk_create_${crypto.randomUUID()}`;

let userId = '';
let memberId = '';
let accountId = '';
let categoryId = '';
let tagId = '';

beforeAll(async () => {
  await seedOrg(ORG, 'Bulk create');
  const user = await seedUser(
    `user_${crypto.randomUUID()}`,
    `${crypto.randomUUID()}@example.test`
  );
  userId = user.id;
  memberId = (await seedOrgMember(ORG, user.id)).id;
  accountId = (await seedAccount(ORG, 'Visa', null, 'credit_card')).id;
  categoryId = (await seedCategory(ORG, 'Coffee')).id;
  tagId = (await seedTag(ORG, 'Work')).id;
});

afterAll(async () => {
  await deleteOrg(ORG);
  await deleteUsers([userId]);
});

describe('createTransactionsInTx against Postgres', () => {
  it('writes a same-batch refund, tags, and chunked rows in one transaction', async () => {
    const expense = (id: string): TransactionCreate => ({
      id,
      input: {
        type: 'expense',
        accountId,
        amount: 1000,
        date: '2026-05-01',
        description: 'Coffee',
        categoryId,
        tagIds: [tagId],
        assignees: [{ memberId, amountCents: 1000, percentage: 100 }],
      },
    });
    const expenseIds = Array.from({ length: 2500 }, () => crypto.randomUUID());
    const refundId = crypto.randomUUID();
    const items: TransactionCreate[] = [
      {
        id: refundId,
        input: {
          type: 'refund',
          accountId,
          amount: 400,
          date: '2026-05-02',
          description: 'Coffee refund',
          categoryId,
          refundOf: expenseIds[2499],
          assignees: [{ memberId, amountCents: 400, percentage: 100 }],
        },
      },
      ...expenseIds.map(expense),
    ];

    const rows = await withOrgTx(createOrgContext(ORG), (otx) =>
      createTransactionsInTx(otx, items)
    );

    expect(rows.map((row) => row.id)).toEqual(items.map((item) => item.id));
    expect(rows[0]).toMatchObject({
      id: refundId,
      type: 'refund',
      refundOf: expenseIds[2499],
      orgId: ORG,
    });
    const ids = items.map((item) => item.id);
    const [persisted, assignees, tagLinks] = await Promise.all([
      systemDb
        .select({ id: transactions.id })
        .from(transactions)
        .where(inArray(transactions.id, ids)),
      systemDb
        .select({ id: transactionAssignees.transactionId })
        .from(transactionAssignees)
        .where(inArray(transactionAssignees.transactionId, ids)),
      systemDb
        .select({ id: transactionTags.transactionId })
        .from(transactionTags)
        .where(inArray(transactionTags.transactionId, ids)),
    ]);
    expect([persisted.length, assignees.length, tagLinks.length]).toEqual([
      2501, 2501, 2500,
    ]);
  }, 60_000);
});
