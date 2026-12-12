import { openOrgDb } from '@ploutizo/db/org';
import { tags } from '@ploutizo/db/schema';
import { and } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import { activeTags, tagInOrg } from '@/lib/queries/scope';

// GET / — list active tags for the org
export const listActive = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select()
    .from(tags)
    .where(and(...activeTags(orgId)))
    .orderBy(tags.name);
};

// POST / — insert tag; returns inserted row
export const insert = async (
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
export const archive = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(tags)
    .set({ archivedAt: new Date() })
    .where(tagInOrg(orgId, id))
    .returning();
  return rows.at(0) ?? null;
};
