import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemDb } from '@ploutizo/db/system';
import {
  importBatchRows,
  transactionAssignees,
  transactions,
} from '@ploutizo/db/schema';
import { eq, inArray } from 'drizzle-orm';
import {
  deleteOrg,
  deleteUsers,
  seedAccount,
  seedCategory,
  seedImportBatch,
  seedImportDraftRow,
  seedOrg,
  seedOrgMember,
  seedTag,
  seedUser,
} from './data';
import { DomainError, NotFoundError } from '@/lib/errors';
import { updateImportDraftRows } from '@/services/imports';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG_A = `org_impbatch_a_${suffix}`;
const ORG_B = `org_impbatch_b_${suffix}`;
const MISSING_UUID = '99999999-9999-4999-8999-999999999999';

let userId = '';
let memberId = '';
let cardAccountId = '';
let chequingAccountId = '';
let otherOrgAccountId = '';
let categoryId = '';
let tagId = '';
let batchId = '';
let row1Id = '';
let row2Id = '';
let otherOrgRowId = '';
let expenseTxId = '';
let otherAccountTxId = '';

const getDraftRow = async (id: string) => {
  const rows = await systemDb
    .select()
    .from(importBatchRows)
    .where(eq(importBatchRows.id, id));
  return rows.at(0);
};

beforeAll(async () => {
  await seedOrg(ORG_A);
  await seedOrg(ORG_B);
  const user = await seedUser(
    `impbatch-${suffix}`,
    `impbatch-${suffix}@test.dev`
  );
  userId = user.id;
  const member = await seedOrgMember(ORG_A, user.id);
  memberId = member.id;

  const card = await seedAccount(ORG_A, 'Visa', null, 'credit_card');
  cardAccountId = card.id;
  const chequing = await seedAccount(ORG_A, 'Chequing');
  chequingAccountId = chequing.id;
  const otherOrgAccount = await seedAccount(
    ORG_B,
    'Other card',
    null,
    'credit_card'
  );
  otherOrgAccountId = otherOrgAccount.id;

  categoryId = (await seedCategory(ORG_A, 'Dining')).id;
  tagId = (await seedTag(ORG_A, 'meals')).id;

  const batch = await seedImportBatch(ORG_A, cardAccountId);
  batchId = batch.id;
  row1Id = (await seedImportDraftRow(ORG_A, batchId, 1)).id;
  row2Id = (await seedImportDraftRow(ORG_A, batchId, 2)).id;

  const otherOrgBatch = await seedImportBatch(ORG_B, otherOrgAccountId);
  otherOrgRowId = (await seedImportDraftRow(ORG_B, otherOrgBatch.id, 1)).id;

  const [expenseTx] = await systemDb
    .insert(transactions)
    .values({
      orgId: ORG_A,
      type: 'expense',
      accountId: cardAccountId,
      amount: 4218,
      date: '2026-05-10',
      description: 'Coffee',
    })
    .returning({ id: transactions.id });
  expenseTxId = expenseTx.id;
  await systemDb.insert(transactionAssignees).values({
    transactionId: expenseTxId,
    memberId,
    amountCents: 4218,
    percentage: '100.000',
  });

  const [otherTx] = await systemDb
    .insert(transactions)
    .values({
      orgId: ORG_A,
      type: 'expense',
      accountId: chequingAccountId,
      amount: 1000,
      date: '2026-05-11',
      description: 'Transfer',
    })
    .returning({ id: transactions.id });
  otherAccountTxId = otherTx.id;
});

afterAll(async () => {
  await systemDb
    .delete(transactionAssignees)
    .where(eq(transactionAssignees.transactionId, expenseTxId));
  await systemDb
    .delete(transactions)
    .where(inArray(transactions.id, [expenseTxId, otherAccountTxId]));
  await deleteOrg(ORG_A);
  await deleteOrg(ORG_B);
  await deleteUsers([userId]);
});

describe('updateImportDraftRows (integration oracle)', () => {
  it('persists multi-row patches including date and jsonb array fields', async () => {
    const result = await updateImportDraftRows(ORG_A, batchId, {
      rows: [
        {
          id: row1Id,
          reviewNotes: 'a',
          reviewCategoryId: categoryId,
          reviewTagIds: [tagId],
          reviewDate: '2026-05-03',
        },
        { id: row2Id, reviewAmount: 5000, reviewDescription: 'Tea' },
      ],
    });

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      id: row1Id,
      reviewNotes: 'a',
      reviewCategoryId: categoryId,
      reviewDate: '2026-05-03',
    });
    const stored1 = await getDraftRow(row1Id);
    expect(stored1?.reviewNotes).toBe('a');
    expect(stored1?.reviewCategoryId).toBe(categoryId);
    expect(stored1?.reviewTagIds).toEqual([tagId]);
    expect(stored1?.reviewDate).toBe('2026-05-03');
    const stored2 = await getDraftRow(row2Id);
    expect(stored2?.reviewAmount).toBe(5000);
    expect(stored2?.reviewDescription).toBe('Tea');
  });

  it('rejects duplicate row ids', async () => {
    await expect(
      updateImportDraftRows(ORG_A, batchId, {
        rows: [
          { id: row1Id, reviewNotes: 'x' },
          { id: row1Id, reviewNotes: 'y' },
        ],
      })
    ).rejects.toBeInstanceOf(DomainError);
    expect((await getDraftRow(row1Id))?.reviewNotes).toBe('a');
  });

  it('404s for an unknown draft', async () => {
    await expect(
      updateImportDraftRows(ORG_A, MISSING_UUID, {
        rows: [{ id: row1Id, reviewNotes: 'x' }],
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('404s for a row that is not on the draft', async () => {
    await expect(
      updateImportDraftRows(ORG_A, batchId, {
        rows: [{ id: MISSING_UUID, reviewNotes: 'x' }],
      })
    ).rejects.toMatchObject({ message: 'Import draft row not found.' });
  });

  it('404s for a row from another org and leaves it unchanged', async () => {
    await expect(
      updateImportDraftRows(ORG_A, batchId, {
        rows: [{ id: otherOrgRowId, reviewNotes: 'x' }],
      })
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await getDraftRow(otherOrgRowId))?.reviewNotes).toBeNull();
  });

  it('rejects an unknown category without persisting', async () => {
    await expect(
      updateImportDraftRows(ORG_A, batchId, {
        rows: [{ id: row1Id, reviewCategoryId: MISSING_UUID }],
      })
    ).rejects.toMatchObject({ message: 'Category not found' });
    expect((await getDraftRow(row1Id))?.reviewCategoryId).toBe(categoryId);
  });

  it('returns refundTargetFacts when reviewRefundOf is patched', async () => {
    const result = await updateImportDraftRows(ORG_A, batchId, {
      rows: [{ id: row2Id, reviewRefundOf: expenseTxId }],
    });

    expect(result.refundTargetFacts?.[expenseTxId]).toMatchObject({
      id: expenseTxId,
      accountId: cardAccountId,
      amount: 4218,
    });
    expect((await getDraftRow(row2Id))?.reviewRefundOf).toBe(expenseTxId);
  });

  it('rejects a cross-account match without persisting', async () => {
    await expect(
      updateImportDraftRows(ORG_A, batchId, {
        rows: [{ id: row1Id, reviewMatchedTransactionId: otherAccountTxId }],
      })
    ).rejects.toMatchObject({ message: 'Transaction not found' });
    expect((await getDraftRow(row1Id))?.reviewMatchedTransactionId).toBeNull();
  });
});
