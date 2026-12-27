import { useClerk, useOrganizationList } from '@clerk/tanstack-react-start';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@ploutizo/ui/components/dropdown-menu';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { Spinner } from '@ploutizo/ui/components/spinner';
import { useState } from 'react';
import { NameAvatar } from './NameAvatar';

export type Household = { id: string; name: string; imageUrl: string };

type Invitation = NonNullable<
  ReturnType<typeof useOrganizationList>['userInvitations']['data']
>[number];

/** Mounted with the open menu, so a page asks Clerk for nothing until then. */
export const HouseholdList = ({ active }: { active: Household }) => {
  const clerk = useClerk();
  const { isLoaded, userMemberships, userInvitations } = useOrganizationList({
    userMemberships: { infinite: true },
    userInvitations: { infinite: true },
  });
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const others = (userMemberships.data ?? [])
    .map(({ organization }) => organization)
    .filter(({ id }) => id !== active.id);
  const failed =
    clerk.status === 'error' ||
    userMemberships.isError ||
    userInvitations.isError;
  const isLoading =
    !isLoaded || userMemberships.isLoading || userInvitations.isLoading;
  const hasMore = userMemberships.hasNextPage || userInvitations.hasNextPage;

  // The page on screen may belong to the household being left, so it goes to
  // one that every household has. `SessionGuard` then loads it afresh.
  const open = (id: string) => {
    if (id === active.id) {
      return;
    }
    clerk
      .setActive({ organization: id, redirectUrl: '/dashboard' })
      .catch(() => toast.error('Failed to switch household. Try again.'));
  };

  const join = async (invitation: Invitation) => {
    setJoiningId(invitation.id);
    try {
      await invitation.accept();
      await Promise.all([
        userMemberships.revalidate?.(),
        userInvitations.revalidate?.(),
      ]);
    } catch {
      toast.error('Failed to join the household. Try again.');
    } finally {
      setJoiningId(null);
    }
  };

  const loadMore = () => {
    if (userMemberships.hasNextPage) userMemberships.fetchNext();
    if (userInvitations.hasNextPage) userInvitations.fetchNext();
  };

  return (
    <>
      <DropdownMenuRadioGroup value={active.id} onValueChange={open}>
        <DropdownMenuLabel>Households</DropdownMenuLabel>
        {[active, ...others].map(({ id, name, imageUrl }) => (
          <DropdownMenuRadioItem key={id} value={id} closeOnClick>
            <NameAvatar name={name} imageUrl={imageUrl} />
            <span className="truncate">{name}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {userInvitations.data?.length ? (
        <DropdownMenuGroup>
          <DropdownMenuLabel>Invitations</DropdownMenuLabel>
          {userInvitations.data.map((invitation) => {
            const { name, imageUrl } = invitation.publicOrganizationData;
            return (
              <DropdownMenuItem
                key={invitation.id}
                closeOnClick={false}
                disabled={joiningId !== null}
                onClick={() => void join(invitation)}
              >
                <NameAvatar name={name} imageUrl={imageUrl} />
                <span className="truncate">Join {name}</span>
                {joiningId === invitation.id ? (
                  <Spinner className="ml-auto" />
                ) : null}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      ) : null}
      {failed ? (
        <DropdownMenuItem disabled>
          Couldn't load your households.
        </DropdownMenuItem>
      ) : isLoading ? (
        <DropdownMenuItem disabled>
          <Spinner />
          Loading households
        </DropdownMenuItem>
      ) : hasMore ? (
        <DropdownMenuItem closeOnClick={false} onClick={loadMore}>
          Show more
        </DropdownMenuItem>
      ) : null}
    </>
  );
};
