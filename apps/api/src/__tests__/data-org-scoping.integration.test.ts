import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrgContext, withOrgDb } from '@ploutizo/db/org';
import {
  deleteOrg,
  deleteUsers,
  getAccountById,
  getCategoryById,
  getMerchantRuleById,
  getOrgMemberById,
  seedAccount,
  seedAccountMember,
  seedCategory,
  seedMerchantRule,
  seedOrg,
  seedOrgMember,
  seedUser,
} from './data';
import * as accounts from '@/data/accounts';
import * as categories from '@/data/categories';
import * as merchantRules from '@/data/merchant-rules';
import * as orgMembers from '@/data/org-members';
import * as orgs from '@/data/orgs';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG_A = `org_plo159_a_${suffix}`;
const ORG_B = `org_plo159_b_${suffix}`;

let accountBId = '';
let categoryBId = '';
let ruleBId = '';
let memberAId = '';
let memberBId = '';
const userIds: string[] = [];

beforeAll(async () => {
  await seedOrg(ORG_A, 'Alpha Org');
  await seedOrg(ORG_B, 'Beta Org');
  await seedAccount(ORG_A, 'alpha-account');
  await seedAccount(ORG_A, 'archived-a', new Date());
  const accountB = await seedAccount(ORG_B, 'beta-account');
  accountBId = accountB.id;
  await seedCategory(ORG_A, 'alpha-category');
  const categoryB = await seedCategory(ORG_B, 'beta-category');
  categoryBId = categoryB.id;
  await seedMerchantRule(ORG_A, 'ALPHA');
  const ruleB = await seedMerchantRule(ORG_B, 'BETA');
  ruleBId = ruleB.id;
  const userA = await seedUser(
    `user_plo159_a_${suffix}`,
    `a-${suffix}@example.com`
  );
  const userB = await seedUser(
    `user_plo159_b_${suffix}`,
    `b-${suffix}@example.com`
  );
  userIds.push(userA.id, userB.id);
  const memberA = await seedOrgMember(ORG_A, userA.id);
  memberAId = memberA.id;
  const memberB = await seedOrgMember(ORG_B, userB.id);
  memberBId = memberB.id;
  await seedAccountMember(accountBId, memberBId);
});

afterAll(async () => {
  await deleteOrg(ORG_A);
  await deleteOrg(ORG_B);
  await deleteUsers(userIds);
});

const orgA = () => withOrgDb(createOrgContext(ORG_A));
const orgB = () => withOrgDb(createOrgContext(ORG_B));

describe('data accounts org scoping', () => {
  it("list returns only the caller's accounts, active unless archived included", async () => {
    const active = await accounts.list(orgA(), false);
    expect(active.map((row) => row.name)).toEqual(['alpha-account']);
    const all = await accounts.list(orgA(), true);
    expect(all.map((row) => row.name)).toEqual(['alpha-account', 'archived-a']);
  });

  it('insert stores the caller org and cross-org fetch and archive change nothing', async () => {
    const inserted = await accounts.insert(orgA(), {
      name: 'inserted-a',
      type: 'chequing',
    });
    expect(inserted.orgId).toBe(ORG_A);
    expect(await accounts.fetchById(orgA(), accountBId)).toBeNull();
    expect(await accounts.archive(orgA(), accountBId)).toBeNull();
    const untouched = await getAccountById(accountBId);
    expect(untouched?.archivedAt).toBeNull();
    expect(untouched?.orgId).toBe(ORG_B);
  });

  it('replaceMembers and insertMembers for another org account change nothing', async () => {
    await accounts.replaceMembers(orgA(), accountBId, []);
    await accounts.insertMembers(orgA(), accountBId, [memberAId]);
    const membersB = await accounts.listMembers(orgB(), accountBId);
    expect(membersB.map((row) => row.memberId)).toEqual([memberBId]);
  });
});

describe('data categories org scoping', () => {
  it("list returns only the caller's categories", async () => {
    const rows = await categories.list(orgA());
    expect(rows.map((row) => row.name)).toEqual(['alpha-category']);
  });

  it('insert stores the caller org and cross-org update and archive change nothing', async () => {
    const inserted = await categories.insert(orgA(), {
      name: 'inserted-a',
      colour: 'blue-500',
    });
    expect(inserted.orgId).toBe(ORG_A);
    expect(
      await categories.update(orgA(), categoryBId, { name: 'hijacked' })
    ).toBeNull();
    expect(await categories.archive(orgA(), categoryBId)).toBeNull();
    const untouched = await getCategoryById(categoryBId);
    expect(untouched?.name).toBe('beta-category');
    expect(untouched?.archivedAt).toBeNull();
  });
});

describe('data merchant rules org scoping', () => {
  it("list returns only the caller's rules", async () => {
    const rows = await merchantRules.list(orgA());
    expect(rows.map((row) => row.pattern)).toEqual(['ALPHA']);
  });

  it('insert stores the caller org and cross-org update and remove change nothing', async () => {
    const inserted = await merchantRules.insert(orgA(), {
      pattern: 'INSERTED',
      matchType: 'contains',
    });
    expect(inserted.orgId).toBe(ORG_A);
    expect(
      await merchantRules.update(orgA(), ruleBId, { pattern: 'HIJACKED' })
    ).toBeNull();
    expect(await merchantRules.remove(orgA(), ruleBId)).toBeNull();
    const untouched = await getMerchantRuleById(ruleBId);
    expect(untouched?.pattern).toBe('BETA');
  });
});

describe('data org settings org scoping', () => {
  it("fetch and update apply only to the caller's org row", async () => {
    const before = await orgs.fetchSettings(orgA());
    expect(before?.settlementThreshold ?? null).toBeNull();

    const updated = await orgs.updateSettings(orgA(), {
      settlementThreshold: 12345,
    });
    expect(updated?.settlementThreshold).toBe(12345);

    const afterA = await orgs.fetchSettings(orgA());
    expect(afterA?.settlementThreshold).toBe(12345);

    const afterB = await orgs.fetchSettings(orgB());
    expect(afterB?.settlementThreshold ?? null).toBeNull();

    expect((await orgs.get(orgA()))?.name).toBe('Alpha Org');
    expect((await orgs.get(orgB()))?.name).toBe('Beta Org');
  });
});

describe('data org members org scoping', () => {
  it("list and fetchWithUser return only the caller's members", async () => {
    const rows = await orgMembers.list(orgA());
    expect(rows.map((row) => row.id)).toEqual([memberAId]);
    expect(await orgMembers.fetchWithUser(orgA(), memberBId)).toBeNull();
    const own = await orgMembers.fetchWithUser(orgA(), memberAId);
    expect(own?.externalId).toBe(`user_plo159_a_${suffix}`);
  });

  it('removing a member id belonging to another org changes nothing', async () => {
    await orgMembers.remove(orgA(), memberBId);
    const untouched = await getOrgMemberById(memberBId);
    expect(untouched?.orgId).toBe(ORG_B);
    const rowsB = await orgMembers.list(orgB());
    expect(rowsB.map((row) => row.id)).toEqual([memberBId]);
  });

  it("removing the caller's own member removes only that row", async () => {
    await orgMembers.remove(orgA(), memberAId);
    expect(await getOrgMemberById(memberAId)).toBeNull();
    const rowsB = await orgMembers.list(orgB());
    expect(rowsB.map((row) => row.id)).toEqual([memberBId]);
  });
});
