import { useCallback } from 'react';
import { useUser } from '@clerk/tanstack-react-start';
import { ItemGroup } from '@ploutizo/ui/components/item';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { Text } from '@ploutizo/ui/components/text';
import {
  useGetOrgInvitations,
  useRemoveMember,
  useRevokeInvitation,
} from '@/lib/data-access/org';
import { useGetHouseholdMembers } from '@/lib/data-access/household';
import { InvitedMemberRow } from './InvitedMemberRow';
import { MemberRow } from './MemberRow';
import { MembersEmptyState } from './MembersEmptyState';

export const MembersList = () => {
  // Per D-13: BOTH queries called unconditionally at top level — no waterfall.
  const membersQuery = useGetHouseholdMembers();
  const invitationsQuery = useGetOrgInvitations();
  const { user } = useUser();
  const removeMutation = useRemoveMember();
  const revokeMutation = useRevokeInvitation();

  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];
  const isLoading = membersQuery.isLoading || invitationsQuery.isLoading;
  const isError = membersQuery.isError || invitationsQuery.isError;

  const handleRemove = useCallback(
    (memberId: string) => removeMutation.mutate(memberId),
    [removeMutation]
  );
  const handleRevoke = useCallback(
    (invitationId: string) => revokeMutation.mutate(invitationId),
    [revokeMutation]
  );

  // Per D-14: empty only when both lists are empty.
  const isEmpty = members.length === 0 && invitations.length === 0;

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-12 rounded-md" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <Text variant="error">
        Couldn&apos;t load members. Check your connection and try again.
      </Text>
    );
  }

  if (isEmpty) {
    return <MembersEmptyState />;
  }

  return (
    <ItemGroup className="gap-2">
      {members.map((member) => (
        <MemberRow
          key={member.id}
          member={member}
          household={members}
          isCurrentUser={member.externalId === user?.id}
          onRemove={handleRemove}
        />
      ))}
      {invitations.map((invitation) => (
        <InvitedMemberRow
          key={invitation.id}
          invitation={invitation}
          fetchedAt={invitationsQuery.dataUpdatedAt}
          onRevoke={handleRevoke}
        />
      ))}
    </ItemGroup>
  );
};
