import { openOrgDb } from '@ploutizo/db/org';
import { orgMembers, users } from '@ploutizo/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import type { OrgDb } from '@ploutizo/db/org';
import { memberInOrg, orgMembersForOrg } from '@/data/scope';

// GET /members — list members with user join for avatar/name fields
export const listOrgMembers = async (o: OrgDb) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select({
      id: orgMembers.id,
      orgId: orgMembers.orgId,
      role: orgMembers.role,
      joinedAt: orgMembers.joinedAt,
      externalId: users.externalId,
      email: users.email,
      imageUrl: users.imageUrl,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(...orgMembersForOrg(orgId)))
    .orderBy(users.lastName, users.firstName, users.email);
};

// DELETE /members/:memberId — look up member's Clerk externalId for self-removal guard
export const fetchOrgMemberWithUser = async (o: OrgDb, memberId: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({ externalId: users.externalId })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(memberInOrg(orgId, memberId));
  return rows.at(0) ?? null;
};

// DELETE /members/:memberId — remove local org_members row for the bound org only
export const removeOrgMember = async (o: OrgDb, memberId: string) => {
  const { exec, orgId } = openOrgDb(o);
  await exec.delete(orgMembers).where(memberInOrg(orgId, memberId));
};

/** Hard-delete `org_members` when the stored Clerk membership id matches. */
export const deleteOrgMemberByClerkId = async (
  o: OrgDb,
  appUserId: string,
  clerkMembershipId: string
) => {
  const { exec, orgId } = openOrgDb(o);
  await exec
    .delete(orgMembers)
    .where(
      and(
        ...orgMembersForOrg(orgId),
        eq(orgMembers.userId, appUserId),
        eq(orgMembers.externalId, clerkMembershipId)
      )
    );
};

/** Update the mapped role for one Clerk membership row in the bound org. */
export const updateOrgMemberRoleByClerkId = async (
  o: OrgDb,
  appUserId: string,
  clerkMembershipId: string,
  role: typeof orgMembers.$inferInsert.role
) => {
  const { exec, orgId } = openOrgDb(o);
  await exec
    .update(orgMembers)
    .set({ role })
    .where(
      and(
        ...orgMembersForOrg(orgId),
        eq(orgMembers.userId, appUserId),
        eq(orgMembers.externalId, clerkMembershipId)
      )
    );
};

export const orgMemberExistsInOrg = async (
  o: OrgDb,
  memberId: string
): Promise<boolean> => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec
    .select({ id: orgMembers.id })
    .from(orgMembers)
    .where(memberInOrg(orgId, memberId))
    .limit(1);
  return rows.length > 0;
};

/** Member ids from the list that exist under the bound org. */
export const listOrgMemberIdsInOrg = async (
  o: OrgDb,
  memberIds: readonly string[]
): Promise<Set<string>> => {
  const { exec, orgId } = openOrgDb(o);
  if (memberIds.length === 0) return new Set();
  const rows = await exec
    .select({ id: orgMembers.id })
    .from(orgMembers)
    .where(
      and(
        ...orgMembersForOrg(orgId),
        inArray(orgMembers.id, [...new Set(memberIds)])
      )
    );
  return new Set(rows.map((row) => row.id));
};

/** True when every member id exists under the bound org. Empty list is vacuously true. */
export const allOrgMembersInOrg = async (
  o: OrgDb,
  memberIds: string[]
): Promise<boolean> =>
  (await listOrgMemberIdsInOrg(o, memberIds)).size === new Set(memberIds).size;
