import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrgContext, withOrgDb, withOrgTx } from '@ploutizo/db/org';
import type { OrgTx } from '@ploutizo/db/org';
import { deleteOrg, getTagById, seedOrg, seedTag } from './data';
import { archiveTag, insertTag, listActiveTags } from '@/data/tags';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG_A = `org_plo158_a_${suffix}`;
const ORG_B = `org_plo158_b_${suffix}`;

let orgBTagId = '';

beforeAll(async () => {
  await seedOrg(ORG_A);
  await seedOrg(ORG_B);
  await seedTag(ORG_A, 'zeta');
  await seedTag(ORG_A, 'alpha');
  await seedTag(ORG_A, 'archived-a', new Date());
  const orgBTag = await seedTag(ORG_B, 'beta');
  orgBTagId = orgBTag.id;
});

afterAll(async () => {
  await deleteOrg(ORG_A);
  await deleteOrg(ORG_B);
});

describe('data/tags org scoping', () => {
  it("listActive returns only the caller's non-archived tags ordered by name", async () => {
    const o = withOrgDb(createOrgContext(ORG_A));
    const rows = await listActiveTags(o);
    expect(rows.map((row) => row.name)).toEqual(['alpha', 'zeta']);
    expect(rows.every((row) => row.orgId === ORG_A)).toBe(true);
  });

  it('archive returns null for a tag in another org and leaves it unarchived', async () => {
    const o = withOrgDb(createOrgContext(ORG_A));
    const result = await archiveTag(o, orgBTagId);
    expect(result).toBeNull();
    const untouched = await getTagById(orgBTagId);
    expect(untouched?.archivedAt).toBeNull();
  });

  it("insert stores the caller's org on the row", async () => {
    const o = withOrgDb(createOrgContext(ORG_A));
    const row = await insertTag(o, { name: 'inserted-a', colour: null });
    expect(row.orgId).toBe(ORG_A);
    const stored = await getTagById(row.id);
    expect(stored?.orgId).toBe(ORG_A);
  });

  it('two calls in one withOrgTx roll back together when the callback throws', async () => {
    const ctx = createOrgContext(ORG_A);
    await expect(
      withOrgTx(ctx, async (o) => {
        await insertTag(o, { name: 'tx-one', colour: null });
        await insertTag(o, { name: 'tx-two', colour: null });
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');

    const rows = await listActiveTags(withOrgDb(ctx));
    expect(rows.map((row) => row.name)).not.toContain('tx-one');
    expect(rows.map((row) => row.name)).not.toContain('tx-two');
  });

  it('two writes inside one withOrgTx persist after commit', async () => {
    const ctx = createOrgContext(ORG_A);
    await withOrgTx(ctx, async (o) => {
      await insertTag(o, { name: 'tx-commit-one', colour: null });
      await insertTag(o, { name: 'tx-commit-two', colour: null });
    });

    const rows = await listActiveTags(withOrgDb(ctx));
    const names = rows.map((row) => row.name);
    expect(names).toContain('tx-commit-one');
    expect(names).toContain('tx-commit-two');
  });

  it('an OrgTx used after its callback returns throws', async () => {
    const ctx = createOrgContext(ORG_A);
    let escaped: OrgTx | undefined;
    await withOrgTx(ctx, (o) => {
      escaped = o;
      return Promise.resolve();
    });

    await expect(listActiveTags(escaped!)).rejects.toThrow(
      'OrgTx used after its transaction finished'
    );
  });
});
