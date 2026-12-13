import { openOrgDb } from '@ploutizo/db/org';
import { categories } from '@ploutizo/db/schema';
import { and, inArray } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import {
  activeCategories,
  categoriesForOrg,
  categoryInOrg,
} from '@/data/scope';

// PATCH /reorder — update sortOrder for each id in sequence
export const reorderOrgCategories = async (o: OrgDb, orderedIds: string[]) => {
  const { exec, orgId } = openOrgDb(o);
  for (let i = 0; i < orderedIds.length; i++) {
    await exec
      .update(categories)
      .set({ sortOrder: i })
      .where(categoryInOrg(orgId, orderedIds[i]));
  }
};

// GET / — list categories for org (active only unless includeArchived)
export const listOrgCategories = async (
  o: OrgDb,
  options?: { includeArchived?: boolean }
) => {
  const { exec, orgId } = openOrgDb(o);
  const conditions = options?.includeArchived
    ? categoriesForOrg(orgId)
    : activeCategories(orgId);
  return exec
    .select()
    .from(categories)
    .where(and(...conditions))
    .orderBy(categories.sortOrder);
};

// POST / — insert category; returns inserted row
export const insertCategory = async (
  o: OrgDb,
  data: Omit<
    typeof categories.$inferInsert,
    'orgId' | 'id' | 'createdAt' | 'updatedAt' | 'archivedAt'
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const [row] = await exec
    .insert(categories)
    .values({ orgId, ...data })
    .returning();
  return row;
};

// PATCH /:id — update category fields; returns updated row or null
export const updateCategoryRow = async (
  o: OrgDb,
  id: string,
  data: Partial<
    Omit<typeof categories.$inferInsert, 'orgId' | 'id' | 'createdAt'>
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(categories)
    .set({ ...data })
    .where(categoryInOrg(orgId, id))
    .returning();
  return rows.at(0) ?? null;
};

// DELETE /:id/archive — soft-archive category; returns updated row or null
export const archiveCategory = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(categories)
    .set({ archivedAt: new Date() })
    .where(categoryInOrg(orgId, id))
    .returning();
  return rows.at(0) ?? null;
};

// PATCH /:id/restore — unarchive category; returns updated row or null
export const restoreCategory = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(categories)
    .set({ archivedAt: null })
    .where(categoryInOrg(orgId, id, { requireArchived: true }))
    .returning();
  return rows.at(0) ?? null;
};

export const categoryExistsInOrg = async (
  o: OrgDb,
  categoryId: string
): Promise<boolean> => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({ id: categories.id })
    .from(categories)
    .where(categoryInOrg(orgId, categoryId))
    .limit(1);
  return rows.length > 0;
};

/** Category ids (active and archived) from the list that exist under the org. */
export const listCategoryIdsInOrg = async (
  o: OrgDb,
  categoryIds: readonly string[]
): Promise<Set<string>> => {
  const { exec, orgId } = openOrgDb(o);
  if (categoryIds.length === 0) return new Set();
  const rows = await exec
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        ...categoriesForOrg(orgId),
        inArray(categories.id, [...new Set(categoryIds)])
      )
    );
  return new Set(rows.map((row) => row.id));
};
