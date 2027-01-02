import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemDb } from '@ploutizo/db/system';
import {
  accounts as accountsTable,
  importBatchRows,
  importBatches,
  importTransactionLinks,
  transactionAssignees,
  transactions,
} from '@ploutizo/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { createOrgContext, withOrgTx } from '@ploutizo/db/org';
import { batchUpdateImportDraftRowsSchema } from '@ploutizo/validators';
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
import { continueImportDraft } from '@/services/import-continue';
import { finalizeImportDraft } from '@/services/import-finalize';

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
    const result = await updateImportDraftRows(
      createOrgContext(ORG_A),
      batchId,
      {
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
      }
    );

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
      updateImportDraftRows(createOrgContext(ORG_A), batchId, {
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
      updateImportDraftRows(createOrgContext(ORG_A), MISSING_UUID, {
        rows: [{ id: row1Id, reviewNotes: 'x' }],
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('404s for a row that is not on the draft', async () => {
    await expect(
      updateImportDraftRows(createOrgContext(ORG_A), batchId, {
        rows: [{ id: MISSING_UUID, reviewNotes: 'x' }],
      })
    ).rejects.toMatchObject({ message: 'Import draft row not found.' });
  });

  it('404s for a row from another org and leaves it unchanged', async () => {
    await expect(
      updateImportDraftRows(createOrgContext(ORG_A), batchId, {
        rows: [{ id: otherOrgRowId, reviewNotes: 'x' }],
      })
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await getDraftRow(otherOrgRowId))?.reviewNotes).toBeNull();
  });

  it('rejects an unknown category without persisting', async () => {
    await expect(
      updateImportDraftRows(createOrgContext(ORG_A), batchId, {
        rows: [{ id: row1Id, reviewCategoryId: MISSING_UUID }],
      })
    ).rejects.toMatchObject({ message: 'Category not found' });
    expect((await getDraftRow(row1Id))?.reviewCategoryId).toBe(categoryId);
  });

  it('returns refundTargetFacts when reviewRefundOf is patched', async () => {
    const result = await updateImportDraftRows(
      createOrgContext(ORG_A),
      batchId,
      {
        rows: [{ id: row2Id, reviewRefundOf: expenseTxId }],
      }
    );

    expect(result.refundTargetFacts?.[expenseTxId]).toMatchObject({
      id: expenseTxId,
      accountId: cardAccountId,
      amount: 4218,
    });
    expect((await getDraftRow(row2Id))?.reviewRefundOf).toBe(expenseTxId);
  });

  it('rejects a cross-account match without persisting', async () => {
    await expect(
      updateImportDraftRows(createOrgContext(ORG_A), batchId, {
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
  let cardCId = '';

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
    cardCId = card.id;
    await seedAccount(ORG_C, 'Chequing C');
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

  it('service: notes patch succeeds over a dangling stored assignee', async () => {
    const result = await updateImportDraftRows(
      createOrgContext(ORG_C),
      batchCId,
      {
        rows: [{ id: rowC2Id, reviewNotes: 'service notes' }],
      }
    );
    expect(result.rows[0]?.reviewNotes).toBe('service notes');
    expect((await getDraftRow(rowC2Id))?.reviewNotes).toBe('service notes');
  });

  it('service: first failure in input order wins', async () => {
    await expect(
      updateImportDraftRows(createOrgContext(ORG_C), batchCId, {
        rows: [
          { id: rowC1Id, reviewCategoryId: MISSING_UUID },
          { id: MISSING_UUID, reviewNotes: 'x' },
        ],
      })
    ).rejects.toMatchObject({ message: 'Category not found' });
  });

  it('service: no-op patch returns stored updatedAt and writes nothing', async () => {
    const result = await updateImportDraftRows(
      createOrgContext(ORG_C),
      batchCId,
      {
        rows: [{ id: rowC3Id, reviewNotes: null }],
      }
    );
    expect(new Date(result.rows[0]?.updatedAt ?? '').toISOString()).toBe(
      '2026-01-01T00:00:00.000Z'
    );
    expect((await getDraftRow(rowC3Id))?.updatedAt.toISOString()).toBe(
      '2026-01-01T00:00:00.000Z'
    );
  });

  it('service: settlement policy violation on counterpart touch', async () => {
    await expect(
      updateImportDraftRows(createOrgContext(ORG_C), batchCId, {
        rows: [
          {
            id: rowC1Id,
            reviewType: 'settlement',
            reviewCounterpartAccountId: cardCId,
          },
        ],
      })
    ).rejects.toMatchObject({
      code: 'TRANSACTION_ACCOUNT_POLICY_VIOLATION',
    });
    expect((await getDraftRow(rowC1Id))?.reviewType).toBe('expense');
  });

  it('service: type touch over an archived stored counterpart 404s', async () => {
    const funding = await seedAccount(ORG_C, 'Funding C');
    const row = await seedImportDraftRow(ORG_C, batchCId, 4, {
      reviewCounterpartAccountId: funding.id,
    });
    await systemDb
      .update(accountsTable)
      .set({ archivedAt: new Date() })
      .where(eq(accountsTable.id, funding.id));

    await expect(
      updateImportDraftRows(createOrgContext(ORG_C), batchCId, {
        rows: [{ id: row.id, reviewType: 'settlement' }],
      })
    ).rejects.toMatchObject({ message: 'Account not found' });
  });

  it('service: clearing a reference returns an own-key null delta', async () => {
    const result = await updateImportDraftRows(
      createOrgContext(ORG_C),
      batchCId,
      {
        rows: [{ id: rowC1Id, reviewCategoryId: null }],
      }
    );

    expect(Object.hasOwn(result.rows[0] ?? {}, 'reviewCategoryId')).toBe(true);
    expect(result.rows[0]?.reviewCategoryId).toBeNull();
    expect((await getDraftRow(rowC1Id))?.reviewCategoryId).toBeNull();
  });
});

describe('batch cap schema', () => {
  const row = { id: MISSING_UUID, reviewNotes: 'x' };
  it('accepts 500 rows and rejects 501', () => {
    expect(
      batchUpdateImportDraftRowsSchema.safeParse({
        rows: Array.from({ length: 500 }, () => row),
      }).success
    ).toBe(true);
    expect(
      batchUpdateImportDraftRowsSchema.safeParse({
        rows: Array.from({ length: 501 }, () => row),
      }).success
    ).toBe(false);
  });
});

describe('continue/finalize pipeline (integration oracle)', () => {
  const ORG_D = `org_impbatch_d_${suffix}`;
  let batchDId = '';
  let rowD1Id = '';
  let rowD2Id = '';

  beforeAll(async () => {
    await seedOrg(ORG_D);
    const memberD = await seedOrgMember(ORG_D, userId);
    const card = await seedAccount(ORG_D, 'Card D', null, 'credit_card');
    const category = await seedCategory(ORG_D, 'Groceries');
    const batch = await seedImportBatch(ORG_D, card.id);
    batchDId = batch.id;
    rowD1Id = (
      await seedImportDraftRow(ORG_D, batchDId, 1, {
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [memberD.id],
      })
    ).id;
    rowD2Id = (
      await seedImportDraftRow(ORG_D, batchDId, 2, {
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [memberD.id],
        reviewDescription: 'Tea',
      })
    ).id;
  });

  afterAll(async () => {
    await systemDb
      .delete(importTransactionLinks)
      .where(eq(importTransactionLinks.batchId, batchDId));
    await systemDb
      .delete(transactions)
      .where(eq(transactions.importBatchId, batchDId));
    await deleteOrg(ORG_D);
  });

  it('previews lock-free, then finalizes and creates transactions once', async () => {
    const request = {
      batchId: batchDId,
      rowIds: [rowD1Id, rowD2Id],
    };

    const preview = await continueImportDraft(createOrgContext(ORG_D), request);
    expect(preview.created).toHaveLength(2);

    const completed = await finalizeImportDraft(
      createOrgContext(ORG_D),
      request
    );
    expect(completed).toMatchObject({ status: 'completed', createdCount: 2 });

    const created = await systemDb
      .select()
      .from(transactions)
      .where(eq(transactions.importBatchId, batchDId));
    expect(created).toHaveLength(2);

    const links = await systemDb
      .select()
      .from(importTransactionLinks)
      .where(eq(importTransactionLinks.batchId, batchDId));
    expect(links).toHaveLength(2);

    const batchRows = await systemDb
      .select()
      .from(importBatches)
      .where(eq(importBatches.id, batchDId));
    expect(batchRows[0]?.status).toBe('completed');
  });

  it('finalize again is idempotent and creates nothing new', async () => {
    const completed = await finalizeImportDraft(createOrgContext(ORG_D), {
      batchId: batchDId,
      rowIds: [rowD1Id, rowD2Id],
    });
    expect(completed).toMatchObject({ status: 'completed', createdCount: 2 });

    const created = await systemDb
      .select()
      .from(transactions)
      .where(eq(transactions.importBatchId, batchDId));
    expect(created).toHaveLength(2);
  });
});

describe('finalize same-import refund of a matched row (integration oracle)', () => {
  const ORG_E = `org_impbatch_e_${suffix}`;
  let userEId = '';
  let batchEId = '';
  let matchedRowEId = '';
  let refundRowEId = '';
  let existingTxEId = '';

  beforeAll(async () => {
    await seedOrg(ORG_E);
    const user = await seedUser(
      `impbatch-e-${suffix}`,
      `impbatch-e-${suffix}@test.dev`
    );
    userEId = user.id;
    const member = await seedOrgMember(ORG_E, user.id);
    const card = await seedAccount(ORG_E, 'Card E', null, 'credit_card');
    const category = await seedCategory(ORG_E, 'Refunds E');
    const batch = await seedImportBatch(ORG_E, card.id);
    batchEId = batch.id;

    const [existingTx] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_E,
        type: 'expense',
        accountId: card.id,
        amount: 4218,
        date: '2026-05-02',
        description: 'Coffee',
      })
      .returning({ id: transactions.id });
    existingTxEId = existingTx.id;
    await systemDb.insert(transactionAssignees).values({
      transactionId: existingTxEId,
      memberId: member.id,
      amountCents: 4218,
      percentage: '100.000',
    });

    matchedRowEId = (
      await seedImportDraftRow(ORG_E, batchEId, 1, {
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewMatchedTransactionId: existingTxEId,
      })
    ).id;
    refundRowEId = (
      await seedImportDraftRow(ORG_E, batchEId, 2, {
        reviewType: 'refund',
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewRefundOfBatchRowId: matchedRowEId,
        reviewDescription: 'Coffee refund',
      })
    ).id;
  });

  afterAll(async () => {
    await systemDb
      .delete(importTransactionLinks)
      .where(eq(importTransactionLinks.batchId, batchEId));
    await systemDb
      .delete(transactions)
      .where(eq(transactions.importBatchId, batchEId));
    await systemDb
      .delete(transactionAssignees)
      .where(eq(transactionAssignees.transactionId, existingTxEId));
    await systemDb
      .delete(transactions)
      .where(eq(transactions.id, existingTxEId));
    await deleteOrg(ORG_E);
    await deleteUsers([userEId]);
  });

  it('finalizes a same-import refund targeting a matched row', async () => {
    const request = {
      batchId: batchEId,
      rowIds: [matchedRowEId, refundRowEId],
    };

    const preview = await continueImportDraft(createOrgContext(ORG_E), request);
    expect(preview.created.map((row) => row.batchRowId)).toEqual([
      refundRowEId,
    ]);
    expect(preview.matched.map((row) => row.batchRowId)).toEqual([
      matchedRowEId,
    ]);

    const completed = await finalizeImportDraft(
      createOrgContext(ORG_E),
      request
    );
    expect(completed).toMatchObject({
      status: 'completed',
      createdCount: 1,
      matchedCount: 1,
    });

    const created = await systemDb
      .select()
      .from(transactions)
      .where(eq(transactions.importBatchId, batchEId));
    expect(created).toHaveLength(1);
    expect(created[0]?.refundOf).toBe(existingTxEId);
  });
});

describe('matched same-import refund prior totals (integration oracle)', () => {
  const ORG_F = `org_impbatch_f_${suffix}`;
  let userFId = '';
  let batchFId = '';
  let matchedRowFId = '';
  let refundRowFId = '';
  let autoMatchedRowFId = '';
  let autoRefundRowFId = '';
  let existingTxFId = '';
  let priorRefundTxFId = '';
  let autoMatchedTxFId = '';
  let autoPriorRefundTxFId = '';

  const failureKeys = (error: unknown): string[] => {
    const details = (error as { details?: { rows?: { key: string }[] } })
      .details;
    return (details?.rows ?? []).map((row) => row.key);
  };

  beforeAll(async () => {
    await seedOrg(ORG_F);
    const user = await seedUser(
      `impbatch-f-${suffix}`,
      `impbatch-f-${suffix}@test.dev`
    );
    userFId = user.id;
    const member = await seedOrgMember(ORG_F, user.id);
    const card = await seedAccount(ORG_F, 'Card F', null, 'credit_card');
    const category = await seedCategory(ORG_F, 'Refunds F');
    const batch = await seedImportBatch(ORG_F, card.id, { rowCount: 4 });
    batchFId = batch.id;

    const [existingTx] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_F,
        type: 'expense',
        accountId: card.id,
        amount: 4218,
        date: '2026-05-02',
        description: 'Coffee',
      })
      .returning({ id: transactions.id });
    existingTxFId = existingTx.id;
    await systemDb.insert(transactionAssignees).values({
      transactionId: existingTxFId,
      memberId: member.id,
      amountCents: 4218,
      percentage: '100.000',
    });
    const [priorRefund] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_F,
        type: 'refund',
        accountId: card.id,
        amount: 4000,
        date: '2026-05-03',
        description: 'Prior refund',
        refundOf: existingTxFId,
      })
      .returning({ id: transactions.id });
    priorRefundTxFId = priorRefund.id;
    const [autoMatchedTx] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_F,
        type: 'expense',
        accountId: card.id,
        amount: 4218,
        date: '2026-05-20',
        description: 'Coffee',
      })
      .returning({ id: transactions.id });
    autoMatchedTxFId = autoMatchedTx.id;
    const [autoPriorRefund] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_F,
        type: 'refund',
        accountId: card.id,
        amount: 4000,
        date: '2026-05-21',
        description: 'Prior refund',
        refundOf: autoMatchedTxFId,
      })
      .returning({ id: transactions.id });
    autoPriorRefundTxFId = autoPriorRefund.id;

    matchedRowFId = (
      await seedImportDraftRow(ORG_F, batchFId, 1, {
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewMatchedTransactionId: existingTxFId,
      })
    ).id;
    refundRowFId = (
      await seedImportDraftRow(ORG_F, batchFId, 2, {
        reviewType: 'refund',
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewRefundOfBatchRowId: matchedRowFId,
        reviewDescription: 'Coffee refund',
      })
    ).id;

    autoMatchedRowFId = (
      await seedImportDraftRow(ORG_F, batchFId, 3, {
        reviewDate: '2026-05-20',
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
      })
    ).id;
    autoRefundRowFId = (
      await seedImportDraftRow(ORG_F, batchFId, 4, {
        reviewType: 'refund',
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewRefundOfBatchRowId: autoMatchedRowFId,
        reviewDescription: 'Coffee refund',
      })
    ).id;
  });

  afterAll(async () => {
    await systemDb
      .delete(importTransactionLinks)
      .where(eq(importTransactionLinks.batchId, batchFId));
    await systemDb
      .delete(transactions)
      .where(eq(transactions.importBatchId, batchFId));
    await systemDb
      .delete(transactionAssignees)
      .where(eq(transactionAssignees.transactionId, existingTxFId));
    await systemDb
      .delete(transactions)
      .where(
        inArray(transactions.id, [
          existingTxFId,
          priorRefundTxFId,
          autoMatchedTxFId,
          autoPriorRefundTxFId,
        ])
      );
    await deleteOrg(ORG_F);
    await deleteUsers([userFId]);
  });

  it('rejects a same-import refund that exceeds the matched expense after priors', async () => {
    const error: unknown = await continueImportDraft(createOrgContext(ORG_F), {
      batchId: batchFId,
      rowIds: [matchedRowFId, refundRowFId],
    }).catch((caught: unknown) => caught);

    expect(
      failureKeys(error).some((key) => key.endsWith('cumulative_exceeds'))
    ).toBe(true);
  });

  it('rejects a refund of an automatically matched row after priors', async () => {
    const error: unknown = await continueImportDraft(createOrgContext(ORG_F), {
      batchId: batchFId,
      rowIds: [autoMatchedRowFId, autoRefundRowFId],
    }).catch((caught: unknown) => caught);

    expect(
      failureKeys(error).some((key) => key.endsWith('cumulative_exceeds'))
    ).toBe(true);
  });

  it('finalizes a same-import refund within the remaining cap', async () => {
    await systemDb
      .update(importBatchRows)
      .set({ reviewAmount: 218 })
      .where(eq(importBatchRows.id, refundRowFId));

    const request = {
      batchId: batchFId,
      rowIds: [matchedRowFId, refundRowFId],
    };
    const preview = await continueImportDraft(createOrgContext(ORG_F), request);
    expect(preview.created.map((row) => row.batchRowId)).toEqual([
      refundRowFId,
    ]);

    const completed = await finalizeImportDraft(
      createOrgContext(ORG_F),
      request
    );
    expect(completed).toMatchObject({
      status: 'completed',
      createdCount: 1,
      matchedCount: 1,
    });

    const created = await systemDb
      .select()
      .from(transactions)
      .where(eq(transactions.importBatchId, batchFId));
    expect(created).toHaveLength(1);
    expect(created[0]?.refundOf).toBe(existingTxFId);
  });
});

describe('matched refund rows and prior totals (integration oracle)', () => {
  const ORG_G = `org_impbatch_g_${suffix}`;
  let userGId = '';
  let batchGId = '';
  let expenseRowGId = '';
  let matchedRefundRowGId = '';
  let newRefundRowGId = '';
  let expenseTxGId = '';
  let priorRefundTxGId = '';

  beforeAll(async () => {
    await seedOrg(ORG_G);
    const user = await seedUser(
      `impbatch-g-${suffix}`,
      `impbatch-g-${suffix}@test.dev`
    );
    userGId = user.id;
    const member = await seedOrgMember(ORG_G, user.id);
    const card = await seedAccount(ORG_G, 'Card G', null, 'credit_card');
    const category = await seedCategory(ORG_G, 'Refunds G');
    const batch = await seedImportBatch(ORG_G, card.id, { rowCount: 3 });
    batchGId = batch.id;

    const [expenseTx] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_G,
        type: 'expense',
        accountId: card.id,
        amount: 10000,
        date: '2026-05-02',
        description: 'Coffee',
      })
      .returning({ id: transactions.id });
    expenseTxGId = expenseTx.id;
    await systemDb.insert(transactionAssignees).values({
      transactionId: expenseTxGId,
      memberId: member.id,
      amountCents: 10000,
      percentage: '100.000',
    });

    const [priorRefund] = await systemDb
      .insert(transactions)
      .values({
        orgId: ORG_G,
        type: 'refund',
        accountId: card.id,
        amount: 6000,
        date: '2026-05-02',
        description: 'Coffee refund',
        refundOf: expenseTxGId,
      })
      .returning({ id: transactions.id });
    priorRefundTxGId = priorRefund.id;
    await systemDb.insert(transactionAssignees).values({
      transactionId: priorRefundTxGId,
      memberId: member.id,
      amountCents: 6000,
      percentage: '100.000',
    });

    expenseRowGId = (
      await seedImportDraftRow(ORG_G, batchGId, 1, {
        reviewAmount: 10000,
        parsedAmount: 10000,
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewMatchedTransactionId: expenseTxGId,
      })
    ).id;
    matchedRefundRowGId = (
      await seedImportDraftRow(ORG_G, batchGId, 2, {
        reviewType: 'refund',
        reviewAmount: 6000,
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewMatchedTransactionId: priorRefundTxGId,
        reviewRefundOfBatchRowId: expenseRowGId,
        reviewDescription: 'Coffee refund',
      })
    ).id;
    newRefundRowGId = (
      await seedImportDraftRow(ORG_G, batchGId, 3, {
        reviewType: 'refund',
        reviewAmount: 4000,
        reviewCategoryId: category.id,
        reviewAssigneeMemberIds: [member.id],
        reviewRefundOfBatchRowId: expenseRowGId,
        reviewDescription: 'Coffee refund',
      })
    ).id;
  });

  afterAll(async () => {
    await systemDb
      .delete(importTransactionLinks)
      .where(eq(importTransactionLinks.batchId, batchGId));
    await systemDb
      .delete(transactions)
      .where(eq(transactions.importBatchId, batchGId));
    await systemDb
      .delete(transactionAssignees)
      .where(
        inArray(transactionAssignees.transactionId, [
          expenseTxGId,
          priorRefundTxGId,
        ])
      );
    await systemDb
      .delete(transactions)
      .where(inArray(transactions.id, [expenseTxGId, priorRefundTxGId]));
    await deleteOrg(ORG_G);
    await deleteUsers([userGId]);
  });

  it('finalizes a new refund alongside a matched refund without double-counting', async () => {
    const request = {
      batchId: batchGId,
      rowIds: [expenseRowGId, matchedRefundRowGId, newRefundRowGId],
    };

    const preview = await continueImportDraft(createOrgContext(ORG_G), request);
    expect(preview.created.map((row) => row.batchRowId)).toEqual([
      newRefundRowGId,
    ]);
    expect(preview.matched.map((row) => row.batchRowId)).toEqual([
      expenseRowGId,
      matchedRefundRowGId,
    ]);

    const completed = await finalizeImportDraft(
      createOrgContext(ORG_G),
      request
    );
    expect(completed).toMatchObject({
      status: 'completed',
      createdCount: 1,
      matchedCount: 2,
    });

    const created = await systemDb
      .select()
      .from(transactions)
      .where(eq(transactions.importBatchId, batchGId));
    expect(created).toHaveLength(1);
    expect(created[0]?.refundOf).toBe(expenseTxGId);
  });
});
