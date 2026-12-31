import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrgContext, withOrgDb } from '@ploutizo/db/org';
import {
  deleteOrg,
  deleteUsers,
  getTransactionById,
  seedAccount,
  seedCategory,
  seedOrg,
  seedOrgMember,
  seedTag,
  seedTransaction,
  seedTransactionAssignee,
  seedTransactionTag,
  seedUser,
} from './data';
import type { TransactionListParams } from '@/data/transactions';
import {
  countOrgTransactions,
  enrichOrgTransactions,
  fetchTransactionById,
  listOrgTransactions,
  replaceTransactionAssignees,
  replaceTransactionTags,
  restoreTransactionById,
  softDeleteTransactionById,
  updateTransactionRow,
} from '@/data/transactions';
import {
  fetchSettlementSharedParticipantIds,
  listSettlementBalances,
} from '@/data/settlements';
import {
  fetchNetSpendByBucket,
  fetchNetSpendByCategory,
  fetchSpendDateBounds,
} from '@/data/dashboard';
import { createTransaction } from '@/services/transaction-create';
import { updateTransaction } from '@/services/transactions';
import { DomainError } from '@/lib/errors';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG_A = `org_plo160_a_${suffix}`;
const ORG_B = `org_plo160_b_${suffix}`;

const listParams = (overrides: Partial<TransactionListParams> = {}) => ({
  page: 1,
  limit: 50,
  sort: 'date' as const,
  order: 'asc' as const,
  ...overrides,
});

let accountAId = '';
let accountBId = '';
let categoryAId = '';
let categoryBId = '';
let creditCardAId = '';
let creditCardBId = '';
let memberAId = '';
let memberA2Id = '';
let memberBId = '';
let memberB2Id = '';
let tagAId = '';
let tagBId = '';
let txnAId = '';
let txnAMutableId = '';
let txnBId = '';
let txnBMutableId = '';
let crossTxnAId = '';
const userIds: string[] = [];

beforeAll(async () => {
  await seedOrg(ORG_A, 'Alpha Org');
  await seedOrg(ORG_B, 'Beta Org');

  const accountA = await seedAccount(ORG_A, 'alpha-chequing');
  accountAId = accountA.id;
  const accountB = await seedAccount(ORG_B, 'beta-chequing');
  accountBId = accountB.id;
  const creditCardA = await seedAccount(
    ORG_A,
    'alpha-card',
    null,
    'credit_card'
  );
  creditCardAId = creditCardA.id;
  const creditCardB = await seedAccount(
    ORG_B,
    'beta-card',
    null,
    'credit_card'
  );
  creditCardBId = creditCardB.id;

  const categoryA = await seedCategory(ORG_A, 'AlphaCategory');
  categoryAId = categoryA.id;
  const categoryB = await seedCategory(ORG_B, 'BetaCategory');
  categoryBId = categoryB.id;

  const tagA = await seedTag(ORG_A, 'alpha-tag');
  tagAId = tagA.id;
  const tagB = await seedTag(ORG_B, 'beta-tag');
  tagBId = tagB.id;

  const userA = await seedUser(
    `user_plo160_a_${suffix}`,
    `a-${suffix}@example.com`
  );
  const userB = await seedUser(
    `user_plo160_b_${suffix}`,
    `b-${suffix}@example.com`
  );
  const userA2 = await seedUser(
    `user_plo160_a2_${suffix}`,
    `a2-${suffix}@example.com`
  );
  const userB2 = await seedUser(
    `user_plo160_b2_${suffix}`,
    `b2-${suffix}@example.com`
  );
  userIds.push(userA.id, userB.id, userA2.id, userB2.id);
  const memberA = await seedOrgMember(ORG_A, userA.id);
  memberAId = memberA.id;
  const memberB = await seedOrgMember(ORG_B, userB.id);
  memberBId = memberB.id;
  const memberA2 = await seedOrgMember(ORG_A, userA2.id);
  memberA2Id = memberA2.id;
  const memberB2 = await seedOrgMember(ORG_B, userB2.id);
  memberB2Id = memberB2.id;

  const txnA = await seedTransaction(ORG_A, accountAId, {
    amount: 1000,
    date: '2026-03-05',
    description: 'Alpha groceries',
    categoryId: categoryAId,
  });
  txnAId = txnA.id;
  await seedTransactionAssignee(txnAId, memberAId, 1000);
  await seedTransactionTag(txnAId, tagAId);

  const txnAMutable = await seedTransaction(ORG_A, accountAId, {
    amount: 2000,
    date: '2026-03-10',
    description: 'Alpha mutable',
    categoryId: categoryAId,
  });
  txnAMutableId = txnAMutable.id;
  await seedTransactionAssignee(txnAMutableId, memberAId, 2000);
  await seedTransactionTag(txnAMutableId, tagAId);

  const txnB = await seedTransaction(ORG_B, accountBId, {
    amount: 9999,
    date: '2026-03-07',
    description: 'Beta groceries',
    categoryId: categoryBId,
  });
  txnBId = txnB.id;
  await seedTransactionAssignee(txnBId, memberBId, 9999);
  await seedTransactionTag(txnBId, tagBId);

  const txnBMutable = await seedTransaction(ORG_B, accountBId, {
    amount: 8888,
    date: '2026-03-08',
    description: 'Beta mutable',
    categoryId: categoryBId,
  });
  txnBMutableId = txnBMutable.id;
  await seedTransactionAssignee(txnBMutableId, memberBId, 8888);

  const settleA = await seedTransaction(ORG_A, creditCardAId, {
    amount: 5000,
    date: '2026-03-01',
    description: 'Alpha card expense',
  });
  await seedTransactionAssignee(settleA.id, memberAId, 5000);

  const settleB = await seedTransaction(ORG_B, creditCardBId, {
    amount: 7000,
    date: '2026-03-02',
    description: 'Beta card expense',
  });
  await seedTransactionAssignee(settleB.id, memberBId, 7000);

  const sharedA = await seedTransaction(ORG_A, creditCardAId, {
    amount: 10000,
    date: '2026-03-03',
    description: 'Alpha shared card expense',
  });
  await seedTransactionAssignee(sharedA.id, memberAId, 6000);
  await seedTransactionAssignee(sharedA.id, memberA2Id, 4000);

  const sharedB = await seedTransaction(ORG_B, creditCardBId, {
    amount: 20000,
    date: '2026-03-04',
    description: 'Beta shared card expense',
  });
  await seedTransactionAssignee(sharedB.id, memberBId, 12000);
  await seedTransactionAssignee(sharedB.id, memberB2Id, 8000);

  // Cross-org links on org A rows (bare FKs allow them): org B category,
  // member, and tag. Org predicates must hide these from org A reads.
  const crossA = await seedTransaction(ORG_A, accountAId, {
    amount: 4321,
    date: '2026-03-10',
    description: 'Alpha cross-linked',
    categoryId: categoryBId,
  });
  crossTxnAId = crossA.id;
  await seedTransactionAssignee(crossTxnAId, memberBId, 4321);
  await seedTransactionTag(crossTxnAId, tagBId);

  const crossSharedA = await seedTransaction(ORG_A, creditCardAId, {
    amount: 1000,
    date: '2026-03-11',
    description: 'Alpha shared cross-linked',
  });
  await seedTransactionAssignee(crossSharedA.id, memberAId, 600);
  await seedTransactionAssignee(crossSharedA.id, memberBId, 400);

  await seedTransaction(ORG_A, accountAId, {
    amount: 1000,
    date: '2026-04-05',
    description: 'Alpha april categorized',
    categoryId: categoryAId,
  });
  await seedTransaction(ORG_A, accountAId, {
    amount: 3000,
    date: '2026-04-20',
    description: 'Alpha april uncategorized',
  });
  await seedTransaction(ORG_B, accountBId, {
    amount: 99999,
    date: '2026-04-06',
    description: 'Beta april categorized',
    categoryId: categoryBId,
  });
});

afterAll(async () => {
  await deleteOrg(ORG_A);
  await deleteOrg(ORG_B);
  await deleteUsers(userIds);
});

const orgA = () => withOrgDb(createOrgContext(ORG_A));
const orgB = () => withOrgDb(createOrgContext(ORG_B));

describe('data transactions org scoping', () => {
  it("list and count return only the caller's transactions", async () => {
    const rowsA = await listOrgTransactions(orgA(), listParams());
    expect(rowsA.map((row) => row.id)).toContain(txnAId);
    expect(rowsA.map((row) => row.id)).not.toContain(txnBId);
    expect(rowsA.every((row) => row.orgId === ORG_A)).toBe(true);
    expect(await countOrgTransactions(orgA(), listParams())).toBe(rowsA.length);

    const rowsB = await listOrgTransactions(orgB(), listParams());
    expect(rowsB.map((row) => row.id)).toContain(txnBId);
    expect(rowsB.every((row) => row.orgId === ORG_B)).toBe(true);
    expect(await countOrgTransactions(orgB(), listParams())).toBe(rowsB.length);
  });

  it("search matches only the caller's transactions", async () => {
    const rowsA = await listOrgTransactions(
      orgA(),
      listParams({ search: 'groceries' })
    );
    expect(rowsA.map((row) => row.description)).toEqual(['Alpha groceries']);
    expect(
      await countOrgTransactions(orgA(), listParams({ search: 'groceries' }))
    ).toBe(1);

    const rowsB = await listOrgTransactions(
      orgB(),
      listParams({ search: 'groceries' })
    );
    expect(rowsB.map((row) => row.description)).toEqual(['Beta groceries']);
  });

  it('search does not surface another org category or tag names', async () => {
    for (const term of ['BetaCategory', 'beta-tag']) {
      const rows = await listOrgTransactions(
        orgA(),
        listParams({ search: term })
      );
      expect(rows).toEqual([]);
      expect(
        await countOrgTransactions(orgA(), listParams({ search: term }))
      ).toBe(0);
    }
  });

  it('enrich does not surface another org assignee or tag on a caller transaction', async () => {
    const { assigneeMap, tagMap } = await enrichOrgTransactions(orgA(), [
      { id: crossTxnAId },
    ]);
    expect(assigneeMap[crossTxnAId] ?? []).toEqual([]);
    expect(tagMap[crossTxnAId] ?? []).toEqual([]);
  });

  it('fetch by id returns null for another org transaction', async () => {
    expect(await fetchTransactionById(orgA(), txnBId)).toBeNull();
    expect((await fetchTransactionById(orgA(), txnAId))?.id).toBe(txnAId);
    expect((await fetchTransactionById(orgB(), txnBId))?.id).toBe(txnBId);
  });

  it('update for another org transaction changes nothing', async () => {
    expect(
      await updateTransactionRow(orgA(), txnBId, { description: 'hijacked' })
    ).toBeNull();
    const untouched = await getTransactionById(txnBId);
    expect(untouched?.description).toBe('Beta groceries');
    expect(untouched?.orgId).toBe(ORG_B);

    const updated = await updateTransactionRow(orgA(), txnAMutableId, {
      description: 'Alpha updated',
    });
    expect(updated?.description).toBe('Alpha updated');
  });

  it('soft-delete for another org transaction changes nothing', async () => {
    expect(await softDeleteTransactionById(orgA(), txnBMutableId)).toBeNull();
    expect((await getTransactionById(txnBMutableId))?.deletedAt).toBeNull();

    expect((await softDeleteTransactionById(orgA(), txnAMutableId))?.id).toBe(
      txnAMutableId
    );
    expect(await fetchTransactionById(orgA(), txnAMutableId)).toBeNull();
  });

  it('restore for another org deleted transaction changes nothing', async () => {
    expect(await restoreTransactionById(orgB(), txnAMutableId)).toBeNull();
    expect((await getTransactionById(txnAMutableId))?.deletedAt).not.toBeNull();

    expect((await restoreTransactionById(orgA(), txnAMutableId))?.id).toBe(
      txnAMutableId
    );
    expect((await getTransactionById(txnAMutableId))?.deletedAt).toBeNull();
  });

  it('create against another org account is rejected and changes nothing', async () => {
    const countBefore = await countOrgTransactions(orgA(), listParams());
    await expect(
      createTransaction(createOrgContext(ORG_A), {
        type: 'expense',
        accountId: accountBId,
        amount: 100,
        date: '2026-03-15',
        categoryId: categoryAId,
        description: 'cross-org create attempt',
        assignees: [{ memberId: memberAId, amountCents: 100, percentage: 100 }],
      })
    ).rejects.toThrow('Account not found');
    expect(await countOrgTransactions(orgA(), listParams())).toBe(countBefore);

    const created = await createTransaction(createOrgContext(ORG_A), {
      type: 'expense',
      accountId: accountAId,
      amount: 100,
      date: '2026-03-15',
      categoryId: categoryAId,
      description: 'own-org create',
      assignees: [{ memberId: memberAId, amountCents: 100, percentage: 100 }],
    });
    expect(created.orgId).toBe(ORG_A);
  });
});

describe('data transaction assignee and tag replacement org scoping', () => {
  it('replacing assignees with a foreign member among valid ones is rejected and keeps existing links', async () => {
    await expect(
      replaceTransactionAssignees(orgA(), txnAId, [
        { memberId: memberAId, amountCents: 600, percentage: 60 },
        { memberId: memberBId, amountCents: 400, percentage: 40 },
      ])
    ).rejects.toThrow('Member not found in this household');

    const afterMixed = await enrichOrgTransactions(orgA(), [{ id: txnAId }]);
    expect(afterMixed.assigneeMap[txnAId].map((row) => row.memberId)).toEqual([
      memberAId,
    ]);
  });

  it('replacing assignees on another org transaction is rejected and changes nothing', async () => {
    await expect(
      replaceTransactionAssignees(orgA(), txnBId, [
        { memberId: memberAId, amountCents: 9999, percentage: 100 },
      ])
    ).rejects.toThrow('Transaction not found.');

    const { assigneeMap } = await enrichOrgTransactions(orgB(), [
      { id: txnBId },
    ]);
    expect(assigneeMap[txnBId].map((row) => row.memberId)).toEqual([memberBId]);
  });

  it('duplicate memberIds are rejected and keep existing assignees', async () => {
    const error = await replaceTransactionAssignees(orgA(), txnAId, [
      { memberId: memberAId, amountCents: 500, percentage: 50 },
      { memberId: memberAId, amountCents: 500, percentage: 50 },
    ]).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).statusCode).toBe(400);
    expect((error as DomainError).message).toBe(
      'Duplicate assignee member ids.'
    );

    const { assigneeMap } = await enrichOrgTransactions(orgA(), [
      { id: txnAId },
    ]);
    expect(assigneeMap[txnAId].map((row) => row.memberId)).toEqual([memberAId]);
    expect(assigneeMap[txnAId].map((row) => row.amountCents)).toEqual([1000]);
  });

  it('PATCH with a foreign assignee leaves the scalar row and links unchanged', async () => {
    await expect(
      updateTransaction(createOrgContext(ORG_A), txnAId, {
        type: 'expense',
        accountId: accountAId,
        amount: 1000,
        date: '2026-03-05',
        description: 'should not persist',
        categoryId: categoryAId,
        assignees: [
          { memberId: memberBId, amountCents: 1000, percentage: 100 },
        ],
      })
    ).rejects.toThrow('Member not found in this household');

    const row = await getTransactionById(txnAId);
    expect(row?.description).toBe('Alpha groceries');
    const { assigneeMap } = await enrichOrgTransactions(orgA(), [
      { id: txnAId },
    ]);
    expect(assigneeMap[txnAId].map((r) => r.memberId)).toEqual([memberAId]);
  });

  it("replacing the caller's assignees succeeds", async () => {
    await replaceTransactionAssignees(orgA(), txnAId, [
      { memberId: memberAId, amountCents: 1000, percentage: 100 },
    ]);
    const { assigneeMap } = await enrichOrgTransactions(orgA(), [
      { id: txnAId },
    ]);
    expect(assigneeMap[txnAId].map((row) => row.memberId)).toEqual([memberAId]);
  });

  it('replacing tags with a foreign tag among valid ones is rejected and keeps existing links', async () => {
    await expect(
      replaceTransactionTags(orgA(), txnAId, [tagAId, tagBId])
    ).rejects.toThrow('Tag not found');

    const afterMixed = await enrichOrgTransactions(orgA(), [{ id: txnAId }]);
    expect(afterMixed.tagMap[txnAId].map((row) => row.id)).toEqual([tagAId]);
  });

  it('replacing tags on another org transaction is rejected and changes nothing', async () => {
    await expect(
      replaceTransactionTags(orgA(), txnBId, [tagAId])
    ).rejects.toThrow('Transaction not found.');

    const { tagMap } = await enrichOrgTransactions(orgB(), [{ id: txnBId }]);
    expect(tagMap[txnBId].map((row) => row.id)).toEqual([tagBId]);
  });

  it("replacing the caller's tags succeeds", async () => {
    await replaceTransactionTags(orgA(), txnAId, []);
    const cleared = await enrichOrgTransactions(orgA(), [{ id: txnAId }]);
    expect(Object.keys(cleared.tagMap)).toEqual([]);

    await replaceTransactionTags(orgA(), txnAId, [tagAId]);
    const { tagMap } = await enrichOrgTransactions(orgA(), [{ id: txnAId }]);
    expect(tagMap[txnAId].map((row) => row.id)).toEqual([tagAId]);
  });
});

describe('data settlements org scoping', () => {
  const sortedIds = (ids: string[]) =>
    [...ids].sort((a, b) => a.localeCompare(b));

  it("balances return only the caller's org cards and members", async () => {
    const rowsA = await listSettlementBalances(orgA());
    expect(rowsA.map((row) => row.accountId)).toEqual([
      creditCardAId,
      creditCardAId,
    ]);
    expect(sortedIds(rowsA.map((row) => row.memberId))).toEqual(
      sortedIds([memberAId, memberA2Id])
    );
    const byMemberA = new Map(rowsA.map((row) => [row.memberId, row]));
    expect(byMemberA.get(memberAId)?.personalBalanceCents).toBe(5000);
    expect(byMemberA.get(memberA2Id)?.personalBalanceCents).toBe(0);
    for (const row of rowsA) {
      // 10000 shared seed + 1000 cross-linked shared seed.
      expect(row.sharedBalanceCents).toBe(11000);
      expect(sortedIds(row.sharedParticipantIds)).toEqual(
        sortedIds([memberAId, memberA2Id])
      );
    }

    const rowsB = await listSettlementBalances(orgB());
    expect(rowsB.map((row) => row.accountId)).toEqual([
      creditCardBId,
      creditCardBId,
    ]);
    const byMemberB = new Map(rowsB.map((row) => [row.memberId, row]));
    expect(byMemberB.get(memberBId)?.personalBalanceCents).toBe(7000);
    expect(byMemberB.get(memberB2Id)?.personalBalanceCents).toBe(0);
    for (const row of rowsB) {
      expect(row.sharedBalanceCents).toBe(20000);
      expect(sortedIds(row.sharedParticipantIds)).toEqual(
        sortedIds([memberBId, memberB2Id])
      );
    }
  });

  it('shared participants resolve only within the caller org', async () => {
    expect(
      sortedIds(
        await fetchSettlementSharedParticipantIds(orgA(), creditCardAId)
      )
    ).toEqual(sortedIds([memberAId, memberA2Id]));
    expect(
      await fetchSettlementSharedParticipantIds(orgA(), creditCardBId)
    ).toEqual([]);

    expect(
      sortedIds(
        await fetchSettlementSharedParticipantIds(orgB(), creditCardBId)
      )
    ).toEqual(sortedIds([memberBId, memberB2Id]));
    expect(
      await fetchSettlementSharedParticipantIds(orgB(), creditCardAId)
    ).toEqual([]);
  });
});

describe('data dashboard org scoping', () => {
  const april = { from: '2026-04-01', to: '2026-04-30' };

  it('a foreign category counts as uncategorised, not under its own name', async () => {
    const march = { from: '2026-03-01', to: '2026-03-31' };
    const resultA = await fetchNetSpendByCategory(orgA(), march);
    expect(resultA.categories).toEqual([
      {
        categoryId: categoryAId,
        name: 'AlphaCategory',
        colour: 'green-500',
        amountCents: 3100,
      },
    ]);
    expect(resultA.uncategorisedCents).toBe(20321);
  });

  it("category net spend returns only the caller's org", async () => {
    const resultA = await fetchNetSpendByCategory(orgA(), april);
    expect(resultA.categories).toEqual([
      {
        categoryId: categoryAId,
        name: 'AlphaCategory',
        colour: 'green-500',
        amountCents: 1000,
      },
    ]);
    expect(resultA.uncategorisedCents).toBe(3000);

    const resultB = await fetchNetSpendByCategory(orgB(), april);
    expect(resultB.categories.map((row) => row.amountCents)).toEqual([99999]);
    expect(resultB.uncategorisedCents).toBe(0);
  });

  it("bucket net spend returns only the caller's org", async () => {
    const rowsA = await fetchNetSpendByBucket(orgA(), 'month', april);
    expect(rowsA).toEqual([{ bucketStart: '2026-04-01', amountCents: 4000 }]);

    const rowsB = await fetchNetSpendByBucket(orgB(), 'month', april);
    expect(rowsB).toEqual([{ bucketStart: '2026-04-01', amountCents: 99999 }]);
  });

  it("spend date bounds return only the caller's org range", async () => {
    const boundsA = await fetchSpendDateBounds(orgA());
    expect(boundsA).toEqual({ first: '2026-03-01', last: '2026-04-20' });

    const boundsB = await fetchSpendDateBounds(orgB());
    expect(boundsB).toEqual({ first: '2026-03-02', last: '2026-04-06' });
  });
});
