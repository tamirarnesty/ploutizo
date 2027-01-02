import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createOrgContext } from '@ploutizo/db/org';
import { accounts, importBatches, transactions } from '@ploutizo/db/schema';
import { systemDb } from '@ploutizo/db/system';
import { eq, sql } from 'drizzle-orm';
import { deleteOrg, seedAccount, seedOrg } from './data';
import {
  getStatementImport,
  listImportCards,
  openStatement,
} from '@/services/import-statements';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG = `org_statements_${suffix}`;
const OTHER_ORG = `org_statements_other_${suffix}`;
const ctx = createOrgContext(ORG);
const otherCtx = createOrgContext(OTHER_ORG);

const AMEX = `Date,Date Processed,Description,Card Member,Account #,Amount
1 Dec 2026,1 Dec 2026,LOBLAWS,Ada,XXXX-XXXXX-11005,12.34
23 Dec 2026,24 Dec 2026,PAYMENT RECEIVED - THANK YOU,Ada,XXXX-XXXXX-11005,-50.00
nope,,BROKEN DATE,Ada,XXXX-XXXXX-11005,3.00
`;
const PC = readFileSync(
  new URL(
    '../lib/imports/parse/fixtures/profiles/pc-financial/statement.csv',
    import.meta.url
  ),
  'utf8'
);

let amexId = '';
let visaId = '';
let otherCardId = '';

const open = (
  content: string,
  accountId?: string,
  importId: string = randomUUID()
) =>
  openStatement(ctx, {
    importId,
    fileName: 'statement.csv',
    content,
    accountId,
  });

const finishOpenImports = () =>
  systemDb
    .update(importBatches)
    .set({
      status: 'completed',
      completedAt: new Date(),
      createdCount: sql`row_count`,
      matchedCount: 0,
      skippedCount: 0,
      invalidCount: 0,
    })
    .where(eq(importBatches.orgId, ORG));

beforeAll(async () => {
  await seedOrg(ORG);
  await seedOrg(OTHER_ORG);
  const amex = await seedAccount(ORG, 'Amex', null, 'credit_card');
  amexId = amex.id;
  visaId = (await seedAccount(ORG, 'Visa', null, 'credit_card')).id;
  otherCardId = (await seedAccount(OTHER_ORG, 'Other', null, 'credit_card')).id;
  await systemDb
    .update(accounts)
    .set({ lastFour: '1005' })
    .where(eq(accounts.id, amex.id));
});

beforeEach(async () => {
  await systemDb.delete(importBatches).where(eq(importBatches.orgId, ORG));
});

afterAll(async () => {
  await systemDb.delete(transactions).where(eq(transactions.orgId, ORG));
  await systemDb.delete(importBatches).where(eq(importBatches.orgId, ORG));
  await deleteOrg(ORG);
  await deleteOrg(OTHER_ORG);
});

describe('choosing a statement file', () => {
  it('opens on the card whose number is in the file', async () => {
    const result = await open(AMEX);

    if (result.kind !== 'opened') throw new Error(result.kind);
    const opened = await getStatementImport(ctx, result.importId);
    expect(opened).toMatchObject({
      status: 'open',
      draft: { account: { id: amexId }, rowCount: 3 },
    });
  });

  it('asks for the card once, then sends that layout to the same one', async () => {
    expect(await open(PC)).toEqual({ kind: 'card_needed', cardLastFours: [] });
    expect((await open(PC, visaId)).kind).toBe('opened');
    await finishOpenImports();

    const next = await open(PC);

    if (next.kind !== 'opened') throw new Error(next.kind);
    expect(await getStatementImport(ctx, next.importId)).toMatchObject({
      draft: { account: { id: visaId } },
    });
  });

  it('asks again once two cards have used the layout', async () => {
    await open(PC, visaId);
    await open(PC, amexId);
    await finishOpenImports();

    expect((await open(PC)).kind).toBe('card_needed');
  });

  it('asks when the number in the file is on no card, even if the layout has a card', async () => {
    await open(AMEX);
    await finishOpenImports();

    expect(await open(AMEX.replaceAll('11005', '12222'))).toEqual({
      kind: 'card_needed',
      cardLastFours: ['2222'],
    });
  });

  it('leaves the file alone when the card already has an import open', async () => {
    const first = await open(AMEX);

    expect(await open(AMEX)).toEqual({
      kind: 'card_busy',
      importId: first.kind === 'opened' ? first.importId : '',
      cardName: 'Amex',
    });
  });

  it('opens one import when the same upload is sent twice', async () => {
    const importId = randomUUID();

    expect(await open(AMEX, undefined, importId)).toEqual({
      kind: 'opened',
      importId,
    });
    expect(await open(AMEX, undefined, importId)).toEqual({
      kind: 'opened',
      importId,
    });
  });

  it('asks when the only card with the layout has no number', async () => {
    await open(AMEX, visaId);
    await finishOpenImports();

    expect((await open(AMEX.replaceAll('11005', '12222'))).kind).toBe(
      'card_needed'
    );
  });

  it("asks when the file names two of the household's cards", async () => {
    await systemDb
      .update(accounts)
      .set({ lastFour: '2222' })
      .where(eq(accounts.id, visaId));

    const result = await open(AMEX.replace('11005', '12222'));

    await systemDb
      .update(accounts)
      .set({ lastFour: null })
      .where(eq(accounts.id, visaId));
    expect(result.kind).toBe('card_needed');
  });

  it('opens an import that was finished before its upload came again', async () => {
    const importId = randomUUID();
    await open(AMEX, undefined, importId);
    await finishOpenImports();

    expect(await open(AMEX, undefined, importId)).toEqual({
      kind: 'opened',
      importId,
    });
  });

  it('tells a new layout from a file that is no statement', async () => {
    expect(
      await open('When,What,How much\n2026-12-01,Loblaws,12.34\n')
    ).toEqual({ kind: 'unknown_layout' });
    expect(await open('2026-12-01,Loblaws,12.34\n')).toEqual({
      kind: 'unknown_layout',
    });
    expect(await open('Name,Colour\nAda,Blue\n')).toEqual({
      kind: 'not_a_statement',
    });
  });

  it("does not open on another household's card", async () => {
    await expect(open(PC, otherCardId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('the list of cards', () => {
  it('shows each open import on its card, and the date finished ones reach', async () => {
    await open(AMEX);

    const [amex, visa] = await listImportCards(ctx);
    expect(amex).toMatchObject({
      name: 'Amex',
      upTo: null,
      openImports: [
        {
          dates: { from: '2026-12-01', to: '2026-12-23' },
          needsAttentionCount: 3,
          readyCount: 0,
        },
      ],
    });
    expect(visa).toMatchObject({ name: 'Visa', openImports: [] });

    await finishOpenImports();
    expect((await listImportCards(ctx))[0]).toMatchObject({
      upTo: '2026-12-23',
      openImports: [],
    });
    expect(await listImportCards(otherCtx)).toMatchObject([
      { name: 'Other', upTo: null, openImports: [] },
    ]);
  });
});

describe('opening an import', () => {
  it('says when its lines are already added, only to its household', async () => {
    const result = await open(AMEX);
    const importId = result.kind === 'opened' ? result.importId : '';
    await finishOpenImports();

    expect(await getStatementImport(ctx, importId)).toEqual({
      status: 'added',
    });
    await expect(getStatementImport(otherCtx, importId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
