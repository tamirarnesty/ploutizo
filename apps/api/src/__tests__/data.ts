import { systemDb } from '@ploutizo/db/system';
import { orgs, tags } from '@ploutizo/db/schema';
import { eq } from 'drizzle-orm';

/** Seeds an org row through `systemDb` (test fixture only). */
export const seedOrg = async (orgId: string) => {
  await systemDb.insert(orgs).values({ id: orgId }).onConflictDoNothing();
};

/** Seeds a tag row through `systemDb` (test fixture only). */
export const seedTag = async (
  orgId: string,
  name: string,
  archivedAt: Date | null = null
) => {
  const [row] = await systemDb
    .insert(tags)
    .values({ orgId, name, archivedAt })
    .returning();
  return row;
};

/** Reads one tag by id through `systemDb` (test fixture only). */
export const getTagById = async (id: string) => {
  const rows = await systemDb.select().from(tags).where(eq(tags.id, id));
  return rows.at(0) ?? null;
};

/** Deletes an org and its tags through `systemDb` (test fixture only). */
export const deleteOrg = async (orgId: string) => {
  await systemDb.delete(tags).where(eq(tags.orgId, orgId));
  await systemDb.delete(orgs).where(eq(orgs.id, orgId));
};
