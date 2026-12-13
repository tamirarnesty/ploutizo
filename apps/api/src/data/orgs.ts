import { openOrgDb } from '@ploutizo/db/org';
import { orgs } from '@ploutizo/db/schema';
import { eq } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';

// GET / — fetch org name and imageUrl for the bound org
export const fetchOrgById = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({ name: orgs.name, imageUrl: orgs.imageUrl })
    .from(orgs)
    .where(eq(orgs.id, orgId));
  return rows.at(0) ?? null;
};

// GET /settings — fetch org settlementThreshold for the bound org
export const fetchOrgSettings = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({
      settlementThreshold: orgs.settlementThreshold,
      autoCheckImportRowWhenReady: orgs.autoCheckImportRowWhenReady,
    })
    .from(orgs)
    .where(eq(orgs.id, orgId));
  return rows.at(0) ?? null;
};

// PATCH /settings — partial household settings update for the bound org
export const updateOrgSettings = async (
  o: OrgDb,
  patch: {
    settlementThreshold?: number | null;
    autoCheckImportRowWhenReady?: boolean;
  }
) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .update(orgs)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(orgs.id, orgId))
    .returning();
  return rows.at(0) ?? null;
};
