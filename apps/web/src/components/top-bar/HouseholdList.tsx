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
import { Text } from '@ploutizo/ui/components/text';
import { useId, useState } from 'react';
import { NameAvatar } from './NameAvatar';

export type Household = { id: string; name: string; imageUrl: string };

type Invitation = NonNullable<
  ReturnType<typeof useOrganizationList>['userInvitations']['data']
>[number];

const showFailure = (message: string) =>
  toast.error(message, { duration: Infinity, closeButton: true });

/** Mounted with the open menu, so a page asks Clerk for nothing until then. */
export const HouseholdList = ({ active }: { active: Household }) => {
  const clerk = useClerk();
  const { isLoaded, userMemberships, userInvitations } = useOrganizationList({
    userMemberships: { infinite: true },
    userInvitations: { infinite: true },
  });
  // Chrome leaves an alert out of a menu item's name unless the item points to it.
  const failureId = useId();
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const others = (userMemberships.data ?? [])
    .map(({ organization }) => organization)
    .filter(({ id }) => id !== active.id);
  const lists = [userMemberships, userInvitations];
  const failedLists = lists.filter(({ isError }) => isError);
  const clerkFailed = clerk.status === 'error';
  // A list with earlier pages keeps its error while it loads again.
  const isLoading =
    !isLoaded ||
    lists.some((list) => list.isLoading) ||
    failedLists.some((list) => list.isFetching);
  const hasMore = userMemberships.hasNextPage || userInvitations.hasNextPage;

  // The page on screen may belong to the household being left, so it goes to
  // one that every household has. `SessionGuard` then loads it afresh.
  const open = (id: string) => {
    if (id === active.id) {
      return;
    }
    clerk
      .setActive({ organization: id, redirectUrl: '/dashboard' })
      .catch(() => showFailure("Couldn't switch household. Try again."));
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
      showFailure("Couldn't join the household. Try again.");
    } finally {
      setJoiningId(null);
    }
  };

  const loadAgain = () => {
    for (const list of failedLists) void list.revalidate?.();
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
      {clerkFailed ? (
        // Clerk only starts with the page, so nothing here can try again.
        <DropdownMenuItem
          aria-labelledby={failureId}
          onClick={() => window.location.reload()}
        >
          <Text as="span" id={failureId} variant="error" role="alert">
            Couldn't load your households. Reload the page.
          </Text>
        </DropdownMenuItem>
      ) : isLoading ? (
        <DropdownMenuItem disabled>
          <Spinner />
          Loading households
        </DropdownMenuItem>
      ) : failedLists.length > 0 ? (
        <DropdownMenuItem
          aria-labelledby={failureId}
          closeOnClick={false}
          onClick={loadAgain}
        >
          <Text as="span" id={failureId} variant="error" role="alert">
            Couldn't load your households. Try again.
          </Text>
        </DropdownMenuItem>
      ) : hasMore ? (
        <DropdownMenuItem closeOnClick={false} onClick={loadMore}>
          Show more
        </DropdownMenuItem>
      ) : null}
    </>
  );
};
