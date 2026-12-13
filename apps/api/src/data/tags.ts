import { openOrgDb } from '@ploutizo/db/org';
import { tags } from '@ploutizo/db/schema';
import { and, inArray } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import { activeTags, tagInOrg, tagsForOrg } from '@/data/scope';

// GET / — list active tags for the org
export const listActiveTags = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select()
    .from(tags)
    .where(and(...activeTags(orgId)))
    .orderBy(tags.name);
};

// POST / — insert tag; returns inserted row
export const insertTag = async (
  o: OrgDb,
  data: Omit<
    typeof tags.$inferInsert,
    'orgId' | 'id' | 'createdAt' | 'updatedAt' | 'archivedAt'
  >
) => {
  const { exec, orgId } = openOrgDb(o);
  const [row] = await exec
    .insert(tags)
    .values({ orgId, ...data })
    .returning();
  return row;
};

// DELETE /:id/archive — soft-archive tag; returns updated row or null
export const archiveTag = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(tags)
    .set({ archivedAt: new Date() })
    .where(tagInOrg(orgId, id))
    .returning();
  return rows.at(0) ?? null;
};

/** Tag ids from the list that exist under the bound org. */
export const listTagIdsInOrg = async (
  o: OrgDb,
  tagIds: readonly string[]
): Promise<Set<string>> => {
  const { exec, orgId } = openOrgDb(o);
  if (tagIds.length === 0) return new Set();
  const rows = await exec
    .select({ id: tags.id })
    .from(tags)
    .where(and(...tagsForOrg(orgId), inArray(tags.id, [...new Set(tagIds)])));
  return new Set(rows.map((row) => row.id));
};

/** True when every tag id exists under the bound org. Empty list is vacuously true. */
export const allTagsInOrg = async (
  o: OrgDb,
  tagIds: string[]
): Promise<boolean> =>
  (await listTagIdsInOrg(o, tagIds)).size === new Set(tagIds).size;
