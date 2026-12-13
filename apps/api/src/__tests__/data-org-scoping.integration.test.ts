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
import {
  archiveAccount,
  fetchAccountById,
  insertAccount,
  insertAccountMembers,
  listAccountMembers,
  listOrgAccounts,
  replaceAccountMembers,
  updateAccountRow,
} from '@/data/accounts';
import {
  archiveCategory,
  insertCategory,
  listOrgCategories,
  reorderOrgCategories,
  restoreCategory,
  updateCategoryRow,
} from '@/data/categories';
import {
  insertMerchantRule,
  listOrgMerchantRules,
  removeMerchantRule,
  reorderOrgMerchantRules,
  updateMerchantRuleRow,
} from '@/data/merchant-rules';
import {
  deleteOrgMemberByClerkId,
  fetchOrgMemberWithUser,
  listOrgMembers,
  removeOrgMember,
  updateOrgMemberRoleByClerkId,
} from '@/data/org-members';
import { fetchOrgById, fetchOrgSettings, updateOrgSettings } from '@/data/orgs';

const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const ORG_A = `org_plo159_a_${suffix}`;
const ORG_B = `org_plo159_b_${suffix}`;

let accountAId = '';
let accountBId = '';
let archivedCategoryBId = '';
let categoryBId = '';
let categoryB2Id = '';
let ruleBId = '';
let ruleB2Id = '';
let memberAId = '';
let memberBId = '';
const userIds: string[] = [];

beforeAll(async () => {
  await seedOrg(ORG_A, 'Alpha Org');
  await seedOrg(ORG_B, 'Beta Org');
  const accountA = await seedAccount(ORG_A, 'alpha-account');
  accountAId = accountA.id;
  await seedAccount(ORG_A, 'archived-a', new Date());
  const accountB = await seedAccount(ORG_B, 'beta-account');
  accountBId = accountB.id;
  await seedCategory(ORG_A, 'alpha-category');
  const categoryB = await seedCategory(ORG_B, 'beta-category');
  categoryBId = categoryB.id;
  const categoryB2 = await seedCategory(ORG_B, 'beta-category-2');
  categoryB2Id = categoryB2.id;
  const archivedCategoryB = await seedCategory(
    ORG_B,
    'beta-archived',
    new Date()
  );
  archivedCategoryBId = archivedCategoryB.id;
  await seedMerchantRule(ORG_A, 'ALPHA');
  const ruleB = await seedMerchantRule(ORG_B, 'BETA');
  ruleBId = ruleB.id;
  const ruleB2 = await seedMerchantRule(ORG_B, 'BETA2');
  ruleB2Id = ruleB2.id;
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
    const active = await listOrgAccounts(orgA(), false);
    expect(active.map((row) => row.name)).toEqual(['alpha-account']);
    const all = await listOrgAccounts(orgA(), true);
    expect(all.map((row) => row.name)).toEqual(['alpha-account', 'archived-a']);
  });

  it('insert stores the caller org and cross-org fetch and archive change nothing', async () => {
    const inserted = await insertAccount(orgA(), {
      name: 'inserted-a',
      type: 'chequing',
    });
    expect(inserted.orgId).toBe(ORG_A);
    expect(await fetchAccountById(orgA(), accountBId)).toBeNull();
    expect(await archiveAccount(orgA(), accountBId)).toBeNull();
    const untouched = await getAccountById(accountBId);
    expect(untouched?.archivedAt).toBeNull();
    expect(untouched?.orgId).toBe(ORG_B);
  });

  it('replaceMembers and insertMembers for another org account change nothing', async () => {
    await replaceAccountMembers(orgA(), accountBId, []);
    await insertAccountMembers(orgA(), accountBId, [memberAId]);
    const membersB = await listAccountMembers(orgB(), accountBId);
    expect(membersB.map((row) => row.memberId)).toEqual([memberBId]);
  });

  it('update for another org account changes nothing', async () => {
    expect(
      await updateAccountRow(orgA(), accountBId, { name: 'hijacked' })
    ).toBeNull();
    const untouched = await getAccountById(accountBId);
    expect(untouched?.name).toBe('beta-account');
    expect(untouched?.orgId).toBe(ORG_B);
  });

  it('linking another org member to a caller account is rejected and changes nothing', async () => {
    await expect(
      insertAccountMembers(orgA(), accountAId, [memberBId])
    ).rejects.toThrow('Member not found in this household');
    expect(await listAccountMembers(orgA(), accountAId)).toEqual([]);

    await insertAccountMembers(orgA(), accountAId, [memberAId]);
    const linkedA = await listAccountMembers(orgA(), accountAId);
    expect(linkedA.map((row) => row.memberId)).toEqual([memberAId]);

    await expect(
      replaceAccountMembers(orgA(), accountAId, [memberBId])
    ).rejects.toThrow('Member not found in this household');
    const afterForeignOnly = await listAccountMembers(orgA(), accountAId);
    expect(afterForeignOnly.map((row) => row.memberId)).toEqual([memberAId]);

    await expect(
      replaceAccountMembers(orgA(), accountAId, [memberAId, memberBId])
    ).rejects.toThrow('Member not found in this household');
    const afterMixed = await listAccountMembers(orgA(), accountAId);
    expect(afterMixed.map((row) => row.memberId)).toEqual([memberAId]);

    const membersB = await listAccountMembers(orgB(), accountBId);
    expect(membersB.map((row) => row.memberId)).toEqual([memberBId]);
  });
});

describe('data categories org scoping', () => {
  it("list returns only the caller's categories", async () => {
    const rows = await listOrgCategories(orgA());
    expect(rows.map((row) => row.name)).toEqual(['alpha-category']);
  });

  it('insert stores the caller org and cross-org update and archive change nothing', async () => {
    const inserted = await insertCategory(orgA(), {
      name: 'inserted-a',
      colour: 'blue-500',
    });
    expect(inserted.orgId).toBe(ORG_A);
    expect(
      await updateCategoryRow(orgA(), categoryBId, { name: 'hijacked' })
    ).toBeNull();
    expect(await archiveCategory(orgA(), categoryBId)).toBeNull();
    const untouched = await getCategoryById(categoryBId);
    expect(untouched?.name).toBe('beta-category');
    expect(untouched?.archivedAt).toBeNull();
  });

  it('restore for another org archived category changes nothing', async () => {
    expect(await restoreCategory(orgA(), archivedCategoryBId)).toBeNull();
    expect(
      (await getCategoryById(archivedCategoryBId))?.archivedAt
    ).not.toBeNull();
    const restored = await restoreCategory(orgB(), archivedCategoryBId);
    expect(restored?.archivedAt).toBeNull();
  });

  it('reorder for another org categories changes nothing', async () => {
    await reorderOrgCategories(orgB(), [categoryB2Id, categoryBId]);
    await reorderOrgCategories(orgA(), [categoryBId]);
    expect((await getCategoryById(categoryBId))?.sortOrder).toBe(1);
    expect((await getCategoryById(categoryB2Id))?.sortOrder).toBe(0);
  });
});

describe('data merchant rules org scoping', () => {
  it("list returns only the caller's rules", async () => {
    const rows = await listOrgMerchantRules(orgA());
    expect(rows.map((row) => row.pattern)).toEqual(['ALPHA']);
  });

  it('insert stores the caller org and cross-org update and remove change nothing', async () => {
    const inserted = await insertMerchantRule(orgA(), {
      pattern: 'INSERTED',
      matchType: 'contains',
    });
    expect(inserted.orgId).toBe(ORG_A);
    expect(
      await updateMerchantRuleRow(orgA(), ruleBId, { pattern: 'HIJACKED' })
    ).toBeNull();
    expect(await removeMerchantRule(orgA(), ruleBId)).toBeNull();
    const untouched = await getMerchantRuleById(ruleBId);
    expect(untouched?.pattern).toBe('BETA');
  });

  it('reorder for another org rules changes nothing', async () => {
    await reorderOrgMerchantRules(orgB(), [ruleB2Id, ruleBId]);
    await reorderOrgMerchantRules(orgA(), [ruleBId]);
    expect((await getMerchantRuleById(ruleBId))?.priority).toBe(1);
    expect((await getMerchantRuleById(ruleB2Id))?.priority).toBe(0);
  });
});

describe('data org settings org scoping', () => {
  it("fetch and update apply only to the caller's org row", async () => {
    const before = await fetchOrgSettings(orgA());
    expect(before?.settlementThreshold ?? null).toBeNull();

    const updated = await updateOrgSettings(orgA(), {
      settlementThreshold: 12345,
    });
    expect(updated?.settlementThreshold).toBe(12345);

    const afterA = await fetchOrgSettings(orgA());
    expect(afterA?.settlementThreshold).toBe(12345);

    const afterB = await fetchOrgSettings(orgB());
    expect(afterB?.settlementThreshold ?? null).toBeNull();

    expect((await fetchOrgById(orgA()))?.name).toBe('Alpha Org');
    expect((await fetchOrgById(orgB()))?.name).toBe('Beta Org');
  });
});

describe('data org members org scoping', () => {
  it("list and fetchWithUser return only the caller's members", async () => {
    const rows = await listOrgMembers(orgA());
    expect(rows.map((row) => row.id)).toEqual([memberAId]);
    expect(await fetchOrgMemberWithUser(orgA(), memberBId)).toBeNull();
    const own = await fetchOrgMemberWithUser(orgA(), memberAId);
    expect(own?.externalId).toBe(`user_plo159_a_${suffix}`);
  });

  it('removing a member id belonging to another org changes nothing', async () => {
    await removeOrgMember(orgA(), memberBId);
    const untouched = await getOrgMemberById(memberBId);
    expect(untouched?.orgId).toBe(ORG_B);
    const rowsB = await listOrgMembers(orgB());
    expect(rowsB.map((row) => row.id)).toEqual([memberBId]);
  });

  it("removing the caller's own member removes only that row", async () => {
    await removeOrgMember(orgA(), memberAId);
    expect(await getOrgMemberById(memberAId)).toBeNull();
    const rowsB = await listOrgMembers(orgB());
    expect(rowsB.map((row) => row.id)).toEqual([memberBId]);
  });

  it('clerk membership statements bound to another org change nothing', async () => {
    const userB2 = await seedUser(
      `user_plo159_b2_${suffix}`,
      `b2-${suffix}@example.com`
    );
    userIds.push(userB2.id);
    const clerkId = `orgmem_plo159_b_${suffix}`;
    const extraMember = await seedOrgMember(ORG_B, userB2.id, clerkId, 'admin');
    expect((await getOrgMemberById(extraMember.id))?.role).toBe('admin');

    await updateOrgMemberRoleByClerkId(orgA(), userB2.id, clerkId, 'admin');
    await deleteOrgMemberByClerkId(orgA(), userB2.id, clerkId);
    const untouched = await getOrgMemberById(extraMember.id);
    expect(untouched?.orgId).toBe(ORG_B);
    expect(untouched?.role).toBe('admin');

    await updateOrgMemberRoleByClerkId(orgB(), userB2.id, clerkId, 'admin');
    expect(await getOrgMemberById(extraMember.id)).not.toBeNull();
    await deleteOrgMemberByClerkId(orgB(), userB2.id, clerkId);
    expect(await getOrgMemberById(extraMember.id)).toBeNull();
  });
});
