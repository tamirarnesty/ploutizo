import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemDb } from '@ploutizo/db/system';
import {
  importBatchRows,
  transactionAssignees,
  transactions,
} from '@ploutizo/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { createOrgContext, withOrgTx } from '@ploutizo/db/org';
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
import {
  applyImportDraftRowPatches,
  lockImportDraftBatch,
} from '@/data/import-draft-rows';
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

describe('applyImportDraftRowPatches (U1 prototype oracle)', () => {
  const ORG_C = `org_impbatch_c_${suffix}`;
  let batchCId = '';
  let rowC1Id = '';
  let rowC2Id = '';
  let rowC3Id = '';
  let categoryCId = '';
  let tagCId = '';

  const applyC = async (
    patches: Parameters<typeof applyImportDraftRowPatches>[2]
  ) =>
    withOrgTx(createOrgContext(ORG_C), async (o) => {
      await lockImportDraftBatch(o, batchCId);
      return applyImportDraftRowPatches(o, batchCId, patches);
    });

  beforeAll(async () => {
    await seedOrg(ORG_C);
    const member = await seedOrgMember(ORG_C, userId);
    expect(member.id).toBeTruthy();
    const card = await seedAccount(ORG_C, 'Card C', null, 'credit_card');
    const batch = await seedImportBatch(ORG_C, card.id);
    batchCId = batch.id;
    categoryCId = (await seedCategory(ORG_C, 'Cafe')).id;
    tagCId = (await seedTag(ORG_C, 'c-tag')).id;
    rowC1Id = (await seedImportDraftRow(ORG_C, batchCId, 1)).id;
    rowC2Id = (
      await seedImportDraftRow(ORG_C, batchCId, 2, {
        reviewAssigneeMemberIds: [MISSING_UUID],
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      })
    ).id;
    rowC3Id = (
      await seedImportDraftRow(ORG_C, batchCId, 3, {
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      })
    ).id;
  });

  afterAll(async () => {
    await deleteOrg(ORG_C);
  });

  it('applies patches and returns flags plus deltas for written rows', async () => {
    const outcome = await applyC([
      {
        id: rowC1Id,
        patch: {
          reviewNotes: 'proto',
          reviewCategoryId: categoryCId,
          reviewTagIds: [tagCId],
          reviewDate: '2026-05-04',
        },
      },
    ]);

    expect(outcome.contexts).toHaveLength(1);
    expect(outcome.contexts[0]).toMatchObject({
      draftFound: true,
      rowFound: true,
      categoryOk: true,
      tagsOk: true,
      membersOk: null,
    });
    expect(outcome.deltas).toHaveLength(1);
    expect(outcome.deltas[0]?.values).toMatchObject({
      reviewNotes: 'proto',
      reviewDate: '2026-05-04',
    });
    const stored = await getDraftRow(rowC1Id);
    expect(stored?.reviewNotes).toBe('proto');
    expect(stored?.reviewTagIds).toEqual([tagCId]);
    expect(stored?.reviewDate).toBe('2026-05-04');
  });

  it('does not validate untouched dangling assignees', async () => {
    const outcome = await applyC([
      { id: rowC2Id, patch: { reviewNotes: 'notes only' } },
    ]);

    expect(outcome.contexts[0]?.membersOk).toBeNull();
    expect(outcome.deltas).toHaveLength(1);
    expect((await getDraftRow(rowC2Id))?.reviewNotes).toBe('notes only');
  });

  it('flags touched dangling assignees and writes nothing in the batch', async () => {
    const outcome = await applyC([
      { id: rowC1Id, patch: { reviewNotes: 'should not land' } },
      { id: rowC2Id, patch: { reviewAssigneeMemberIds: [MISSING_UUID] } },
    ]);

    expect(outcome.contexts[1]?.membersOk).toBe(false);
    expect(outcome.deltas).toHaveLength(0);
    expect((await getDraftRow(rowC1Id))?.reviewNotes).toBe('proto');
  });

  it('elides no-op patches without moving updated_at', async () => {
    const outcome = await applyC([
      { id: rowC3Id, patch: { reviewNotes: null } },
    ]);

    expect(outcome.deltas).toHaveLength(0);
    const stored = await getDraftRow(rowC3Id);
    expect(stored?.updatedAt.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('flags missing rows and wrong drafts', async () => {
    const missing = await applyC([
      { id: MISSING_UUID, patch: { reviewNotes: 'x' } },
    ]);
    expect(missing.contexts[0]).toMatchObject({
      draftFound: true,
      rowFound: false,
    });

    const wrongDraft = await withOrgTx(createOrgContext(ORG_C), async (o) =>
      applyImportDraftRowPatches(o, MISSING_UUID, [
        { id: rowC1Id, patch: { reviewNotes: 'x' } },
      ])
    );
    expect(wrongDraft.contexts[0]).toMatchObject({
      draftFound: false,
      rowFound: false,
    });
  });

  it('returns settlement facts without deciding policy', async () => {
    const outcome = await applyC([
      {
        id: rowC1Id,
        patch: {
          reviewType: 'settlement',
          reviewCounterpartAccountId: chequingAccountId,
        },
      },
    ]);

    expect(outcome.contexts[0]).toMatchObject({
      counterpartOk: false,
      counterpartType: null,
      patchReviewType: 'settlement',
      patchHasCounterpart: true,
    });
  });
});
