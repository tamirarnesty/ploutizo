import { openOrgDb } from '@ploutizo/db/org';
import { merchantRuleTags, merchantRules } from '@ploutizo/db/schema';
import { and, inArray } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import type { ImportClassificationMerchantRule } from '@ploutizo/types';
import { merchantRuleInOrg, merchantRulesForOrg } from '@/data/scope';

// PATCH /reorder — update priority for each id in sequence
export const reorderOrgMerchantRules = async (
  o: OrgDb,
  orderedIds: string[]
) => {
  const { exec, orgId } = openOrgDb(o);
  for (let i = 0; i < orderedIds.length; i++) {
    await exec
      .update(merchantRules)
      .set({ priority: i })
      .where(merchantRuleInOrg(orgId, orderedIds[i]));
  }
};

// GET / — list all rules for org ordered by priority
export const listOrgMerchantRules = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select()
    .from(merchantRules)
    .where(and(...merchantRulesForOrg(orgId)))
    .orderBy(merchantRules.priority);
};

export const listMerchantRulesWithTags = async (
  o: OrgDb
): Promise<ImportClassificationMerchantRule[]> => {
  const { exec } = openOrgDb(o);
  const rules = await listOrgMerchantRules(o);
  if (rules.length === 0) return [];

  const tagRows = await exec
    .select({
      ruleId: merchantRuleTags.ruleId,
      tagId: merchantRuleTags.tagId,
    })
    .from(merchantRuleTags)
    .where(
      inArray(
        merchantRuleTags.ruleId,
        rules.map((rule) => rule.id)
      )
    );

  const tagIdsByRule = new Map<string, string[]>();
  for (const row of tagRows) {
    const tagIds = tagIdsByRule.get(row.ruleId) ?? [];
    tagIds.push(row.tagId);
    tagIdsByRule.set(row.ruleId, tagIds);
  }

  return rules.map((rule) => ({
    pattern: rule.pattern,
    matchType: rule.matchType,
    renameTo: rule.renameTo,
    categoryId: rule.categoryId,
    assigneeId: rule.assigneeId,
    tagIds: tagIdsByRule.get(rule.id) ?? [],
  }));
};

// POST / — insert rule; returns inserted row
export const insertMerchantRule = async (
  o: OrgDb,
  data: Omit<
    typeof merchantRules.$inferInsert,
    'orgId' | 'id' | 'createdAt' | 'updatedAt'
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const [row] = await exec
    .insert(merchantRules)
    .values({ orgId, ...data })
    .returning();
  return row;
};

// PATCH /:id — update rule fields; returns updated row or null
export const updateMerchantRuleRow = async (
  o: OrgDb,
  id: string,
  data: Partial<
    Omit<typeof merchantRules.$inferInsert, 'orgId' | 'id' | 'createdAt'>
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(merchantRules)
    .set(data)
    .where(merchantRuleInOrg(orgId, id))
    .returning();
  return rows.at(0) ?? null;
};

// DELETE /:id — hard delete rule
export const removeMerchantRule = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .delete(merchantRules)
    .where(merchantRuleInOrg(orgId, id))
    .returning({ id: merchantRules.id });
  return rows.at(0) ?? null;
};
