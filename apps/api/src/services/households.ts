import { withOrgDb } from '@ploutizo/db/org';
import type { OrgContext } from '@ploutizo/db/org';
import type {
  InviteMemberFormSchema,
  PendingInvitation,
  updateHouseholdSettingsSchema,
} from '@ploutizo/validators';
import { ClerkOrgAdminError, clerkOrgAdmin } from '../lib/clerkOrgAdmin';
import { DomainError, NotFoundError } from '../lib/errors';
import type { ClerkOrgAdminPort } from '../lib/clerkOrgAdmin';
import type { z } from 'zod';
import {
  fetchOrgMemberWithUser,
  listOrgMembers,
  removeOrgMember,
} from '@/data/org-members';
import { fetchOrgById, fetchOrgSettings, updateOrgSettings } from '@/data/orgs';

export const getHousehold = async (ctx: OrgContext) => {
  const row = await fetchOrgById(withOrgDb(ctx));
  return { name: row?.name ?? null, imageUrl: row?.imageUrl ?? null };
};

export const getHouseholdSettings = async (ctx: OrgContext) => {
  const row = await fetchOrgSettings(withOrgDb(ctx));
  return {
    settlementThreshold: row?.settlementThreshold ?? null,
    autoCheckImportRowWhenReady: row?.autoCheckImportRowWhenReady ?? true,
  };
};

export const updateHouseholdSettings = async (
  ctx: OrgContext,
  data: z.infer<typeof updateHouseholdSettingsSchema>
) => {
  const updated = await updateOrgSettings(withOrgDb(ctx), data);
  return {
    settlementThreshold: updated?.settlementThreshold ?? null,
    autoCheckImportRowWhenReady: updated?.autoCheckImportRowWhenReady ?? true,
  };
};

export const listMembers = async (ctx: OrgContext) => {
  return listOrgMembers(withOrgDb(ctx));
};

const mapInviteError = (err: unknown): DomainError => {
  if (err instanceof ClerkOrgAdminError) {
    switch (err.code) {
      case 'already_member':
        return new DomainError(
          409,
          'Already a member of this organisation.',
          'ALREADY_MEMBER'
        );
      case 'invitation_pending':
        return new DomainError(
          409,
          'Invitation already pending.',
          'INVITATION_PENDING'
        );
      case 'invalid_email':
        return new DomainError(400, 'Invalid email address.', 'INVALID_EMAIL');
      case 'quota_exceeded':
        return new DomainError(402, 'Member quota exceeded.', 'QUOTA_EXCEEDED');
      default:
        return new DomainError(500, 'An unexpected error occurred.', 'UNKNOWN');
    }
  }
  return new DomainError(500, 'An unexpected error occurred.', 'UNKNOWN');
};

export const inviteMember = async (
  ctx: OrgContext,
  data: z.infer<typeof InviteMemberFormSchema>,
  orgAdmin: ClerkOrgAdminPort = clerkOrgAdmin
) => {
  try {
    await orgAdmin.createInvitation({
      organizationId: ctx.orgId,
      emailAddress: data.email,
    });
  } catch (err) {
    throw mapInviteError(err);
  }
  return { sent: true };
};

// callerClerkId: passed from route via principal.signedInMemberId (set by householdGuard)
export const removeMember = async (
  memberId: string,
  ctx: OrgContext,
  callerClerkId: string | null | undefined,
  orgAdmin: ClerkOrgAdminPort = clerkOrgAdmin
) => {
  const o = withOrgDb(ctx);
  const member = await fetchOrgMemberWithUser(o, memberId);
  if (!member) throw new NotFoundError('Member not found.');

  // Server-side self-removal guard — preserve existing behavior
  if (member.externalId === callerClerkId) {
    throw new DomainError(
      403,
      'Cannot remove yourself from the organisation.',
      'SELF_REMOVAL_FORBIDDEN'
    );
  }

  // Remove from Clerk org before local DB to avoid split-brain
  try {
    await orgAdmin.deleteMembership({
      organizationId: ctx.orgId,
      clerkUserId: member.externalId,
    });
  } catch {
    throw new DomainError(500, 'An unexpected error occurred.', 'UNKNOWN');
  }

  await removeOrgMember(o, memberId);
  return { removed: true };
};

export const listInvitations = async (
  ctx: OrgContext,
  orgAdmin: ClerkOrgAdminPort = clerkOrgAdmin
): Promise<PendingInvitation[]> => {
  try {
    return await orgAdmin.listInvitations(ctx.orgId);
  } catch {
    throw new DomainError(500, 'Failed to list invitations.', 'UNKNOWN');
  }
};

export const revokeInvitation = async (
  ctx: OrgContext,
  invitationId: string,
  requestingUserId: string,
  orgAdmin: ClerkOrgAdminPort = clerkOrgAdmin
) => {
  try {
    await orgAdmin.revokeInvitation({
      organizationId: ctx.orgId,
      invitationId,
      requestingUserId,
    });
  } catch {
    throw new DomainError(500, 'An unexpected error occurred.', 'UNKNOWN');
  }
  return { revoked: true };
};
