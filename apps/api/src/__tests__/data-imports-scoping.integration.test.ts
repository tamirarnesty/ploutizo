import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrgContext, withOrgDb } from '@ploutizo/db/org';
import {
  importBatchRows,
  importBatches,
  importTransactionLinks,
} from '@ploutizo/db/schema';
import { systemDb } from '@ploutizo/db/system';
import { eq } from 'drizzle-orm';
import {
  deleteOrg,
  seedAccount,
  seedImportBatch,
  seedImportDraftRow,
  seedOrg,
  seedTransaction,
} from './data';
import { applyImportDraftRowPatches } from '@/data/import-draft-rows';
import {
  listActiveExternalIdOwners,
  listImportMatchTargets,
} from '@/data/import-match-targets';
import {
  listRefundTargetExpensesByIds,
  sumPriorRefundTotalsByTransactionTarget,
} from '@/data/import-refund-targets';
import { insertImportTransactionLinks } from '@/data/import-transaction-links';
import {
  completeImportBatch,
  discardImportDraftQuery,
  fetchActiveCreditCardAccount,
  fetchActiveDraftByAccount,
  fetchDraftSummaryById,
  fetchImportBatchInOrg,
  fetchImportBatchSummaryById,
  insertImportBatch,
  insertImportBatchRows,
  listActiveImportDraftSummaries,
  listDraftRows,
  listDraftRowsForBatches,
  listDraftRowsForVerification,
  listImportHistoryPage,
  listImportTargetAccounts,
} from '@/data/imports';
import { getForeignKeyViolationConstraint } from '@/lib/fkViolation';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG_A = `org_plo161_a_${suffix}`;
const ORG_B = `org_plo161_b_${suffix}`;

const orgA = () => withOrgDb(createOrgContext(ORG_A));
const orgB = () => withOrgDb(createOrgContext(ORG_B));

/** The same import data in each org, so every lookup has a row it could leak. */
const seedImports = async (orgId: string) => {
  await seedOrg(orgId);
  const card = await seedAccount(orgId, 'card', null, 'credit_card');
  const draft = await seedImportBatch(orgId, card.id);
  const row = await seedImportDraftRow(orgId, draft.id, 1);
  const closed = await seedImportBatch(orgId, card.id, {
    status: 'completed',
    completedAt: new Date('2026-05-21T12:00:00Z'),
    createdCount: 2,
    matchedCount: 0,
    skippedCount: 0,
    invalidCount: 0,
  });
  const expense = await seedTransaction(orgId, card.id, {
    amount: 4218,
    date: '2026-05-02',
    description: 'Coffee',
    externalId: 'visa-1',
  });
  const refund = await seedTransaction(orgId, card.id, {
    type: 'refund',
    amount: 1000,
    date: '2026-05-03',
    description: 'Coffee refund',
    refundOf: expense.id,
  });
  return {
    cardId: card.id,
    draftId: draft.id,
    rowId: row.id,
    closedId: closed.id,
    expenseId: expense.id,
    refundId: refund.id,
  };
};

let a: Awaited<ReturnType<typeof seedImports>>;
let b: Awaited<ReturnType<typeof seedImports>>;

const storedBatch = async (id: string) =>
  (
    await systemDb.select().from(importBatches).where(eq(importBatches.id, id))
  ).at(0);

const storedRows = (batchId: string) =>
  systemDb
    .select()
    .from(importBatchRows)
    .where(eq(importBatchRows.batchId, batchId));

const storedLinks = (batchId: string) =>
  systemDb
    .select()
    .from(importTransactionLinks)
    .where(eq(importTransactionLinks.batchId, batchId));

beforeAll(async () => {
  a = await seedImports(ORG_A);
  b = await seedImports(ORG_B);
});

afterAll(async () => {
  await systemDb
    .delete(importTransactionLinks)
    .where(eq(importTransactionLinks.orgId, ORG_B));
  await deleteOrg(ORG_A);
  await deleteOrg(ORG_B);
});

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

describe('data import batches org scoping', () => {
  it("lists return only the caller's accounts, drafts, and history", async () => {
    expect(ids(await listImportTargetAccounts(orgA()))).toEqual([a.cardId]);
    expect(ids(await listActiveImportDraftSummaries(orgA()))).toEqual([
      a.draftId,
    ]);
    expect(ids(await listImportHistoryPage(orgA(), { limit: 10 }))).toEqual([
      a.closedId,
    ]);
  });

  it('lookups by id find own data and not another org data', async () => {
    expect((await fetchDraftSummaryById(orgB(), b.draftId))?.id).toBe(
      b.draftId
    );
    expect((await fetchImportBatchSummaryById(orgB(), b.closedId))?.id).toBe(
      b.closedId
    );
    expect(await fetchImportBatchInOrg(orgB(), b.draftId)).toEqual({
      id: b.draftId,
    });
    expect((await fetchActiveDraftByAccount(orgB(), b.cardId))?.id).toBe(
      b.draftId
    );
    expect(await fetchActiveCreditCardAccount(orgB(), b.cardId)).toEqual({
      id: b.cardId,
    });

    expect(await fetchDraftSummaryById(orgA(), b.draftId)).toBeNull();
    expect(await fetchImportBatchSummaryById(orgA(), b.closedId)).toBeNull();
    expect(await fetchImportBatchInOrg(orgA(), b.draftId)).toBeNull();
    expect(await fetchActiveDraftByAccount(orgA(), b.cardId)).toBeNull();
    expect(await fetchActiveCreditCardAccount(orgA(), b.cardId)).toBeNull();
  });

  it('discard and complete for another org draft change nothing', async () => {
    const before = await storedBatch(b.draftId);
    expect(await discardImportDraftQuery(orgA(), b.draftId)).toBeNull();
    expect(
      await completeImportBatch(orgA(), {
        batchId: b.draftId,
        completedAt: new Date(),
        createdCount: 1,
        matchedCount: 0,
        skippedCount: 0,
        invalidCount: 0,
      })
    ).toBeNull();
    expect(await storedBatch(b.draftId)).toEqual(before);
  });

  it('insert stores the caller org', async () => {
    const batch = await insertImportBatch(orgA(), {
      accountId: a.cardId,
      status: 'discarded',
      fileName: 'inserted.csv',
      importedAt: new Date(),
      discardedAt: new Date(),
      rowCount: 0,
    });
    expect((await storedBatch(batch.id))?.orgId).toBe(ORG_A);
  });
});

describe('data import draft rows org scoping', () => {
  it('lists return own rows and nothing for another org draft', async () => {
    expect(ids(await listDraftRows(orgB(), b.draftId))).toEqual([b.rowId]);
    expect(ids(await listDraftRowsForVerification(orgB(), b.draftId))).toEqual([
      b.rowId,
    ]);
    expect(await listDraftRows(orgA(), b.draftId)).toEqual([]);
    expect(await listDraftRowsForVerification(orgA(), b.draftId)).toEqual([]);
    expect(
      ids(await listDraftRowsForBatches(orgA(), [a.draftId, b.draftId]))
    ).toEqual([a.rowId]);
  });

  it('patch and insert on another org draft write nothing', async () => {
    const before = await storedRows(b.draftId);
    const outcome = await applyImportDraftRowPatches(orgA(), b.draftId, [
      { id: b.rowId, patch: { reviewNotes: 'hijacked' } },
    ]);
    expect(outcome.contexts[0]).toMatchObject({
      draftFound: false,
      rowFound: false,
    });
    expect(outcome.deltas).toEqual([]);

    const error = await insertImportBatchRows(orgA(), [
      { batchId: b.draftId, rowNumber: 2, rawData: {} },
    ]).catch((caught: unknown) => caught);
    expect(getForeignKeyViolationConstraint(error)).toBeTruthy();
    expect(await storedRows(b.draftId)).toEqual(before);
  });
});

describe('data import match and refund targets org scoping', () => {
  it('match targets exclude another org transactions by window and by id', async () => {
    const window = { minDate: '2026-05-01', maxDate: '2026-05-31' };
    const own = await listImportMatchTargets(orgB(), b.cardId, window);
    expect([...own.keys()].sort()).toEqual([b.expenseId, b.refundId].sort());

    const foreign = await listImportMatchTargets(orgA(), b.cardId, {
      ...window,
      externalIds: ['visa-1'],
      extraIds: [b.expenseId],
    });
    expect(foreign.size).toBe(0);
  });

  it('external id owners exclude another org account', async () => {
    expect(
      await listActiveExternalIdOwners(orgB(), b.cardId, ['visa-1'])
    ).toEqual(new Map([['visa-1', b.expenseId]]));
    expect(
      (await listActiveExternalIdOwners(orgA(), b.cardId, ['visa-1'])).size
    ).toBe(0);
  });

  it('refund targets and prior refund totals exclude another org', async () => {
    const both = [a.expenseId, b.expenseId];
    expect([
      ...(await listRefundTargetExpensesByIds(orgA(), both)).keys(),
    ]).toEqual([a.expenseId]);
    expect(await sumPriorRefundTotalsByTransactionTarget(orgA(), both)).toEqual(
      new Map([[`tx:${a.expenseId}`, 1000]])
    );
  });
});

describe('data import links org scoping', () => {
  it('links to another org batch are rejected, and own links store the org', async () => {
    const link = {
      batchId: b.draftId,
      batchRowId: b.rowId,
      transactionId: b.expenseId,
      outcome: 'matched' as const,
    };
    const error = await insertImportTransactionLinks(orgA(), [link]).catch(
      (caught: unknown) => caught
    );
    expect(getForeignKeyViolationConstraint(error)).toBeTruthy();
    expect(await storedLinks(b.draftId)).toEqual([]);

    await insertImportTransactionLinks(orgB(), [link]);
    expect(await storedLinks(b.draftId)).toMatchObject([
      { ...link, orgId: ORG_B },
    ]);

    // The next import sees which statement line the transaction came from.
    const [line] = await storedRows(b.draftId);
    expect(line.parsedDate).not.toBeNull();
    const targets = await listImportMatchTargets(orgB(), b.cardId, {
      extraIds: [b.expenseId, b.refundId],
    });
    expect(targets.get(b.expenseId)?.importedLineDates).toEqual([
      line.parsedDate,
    ]);
    expect(targets.get(b.refundId)?.importedLineDates).toEqual([]);
  });
});
