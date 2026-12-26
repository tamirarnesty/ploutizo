import { tz } from '@date-fns/tz';
import { formatDistance } from 'date-fns';
import { Badge } from '@ploutizo/ui/components/badge';
import { Item, ItemActions } from '@ploutizo/ui/components/item';
import { Text } from '@ploutizo/ui/components/text';
import type { PendingInvitation } from '@ploutizo/validators';
import { UserAvatar } from '@/components/members/UserAvatar';
import { ConfirmDestructiveDialog } from '@/components/ConfirmDestructiveDialog';
import { getExpiryInfo } from './invitationUtils';

interface InvitedMemberRowProps {
  invitation: PendingInvitation;
  /** Ages count from here, so server and browser get the same number. */
  fetchedAt: number;
  onRevoke: (invitationId: string) => void;
}

export const InvitedMemberRow = ({
  invitation,
  fetchedAt,
  onRevoke,
}: InvitedMemberRowProps) => {
  // In the local zone, a clock change since the invite can move the count by a day.
  const invitedAgo = formatDistance(new Date(invitation.createdAt), fetchedAt, {
    addSuffix: true,
    in: tz('UTC'),
  });
  const expiryInfo = getExpiryInfo(
    invitation.expiresAt,
    invitation.status,
    fetchedAt
  );

  return (
    <Item variant="outline" className="rounded-md px-4 py-3 opacity-60">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <UserAvatar name={invitation.email} className="shrink-0" />
        <div className="flex min-w-0 flex-col">
          <Text
            as="span"
            variant="body-sm"
            className="min-w-0 truncate font-semibold"
          >
            {invitation.email}
          </Text>
          <div className="flex items-center gap-1">
            <Text as="span" variant="caption" className="text-muted-foreground">
              Invited {invitedAgo}
            </Text>
            {expiryInfo ? (
              <Text
                as="span"
                variant="caption"
                className={expiryInfo.className}
              >
                · {expiryInfo.label}
              </Text>
            ) : null}
          </div>
        </div>
        <Badge variant="secondary">Invited</Badge>
      </div>
      <ItemActions className="ml-auto">
        <ConfirmDestructiveDialog
          trigger="icon"
          triggerAriaLabel={`Revoke invite to ${invitation.email}`}
          triggerClassName="opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          triggerTooltip="Cancel invite"
          title={`Revoke invite to ${invitation.email}?`}
          description={`${invitation.email} will no longer be able to join this household using this invite.`}
          cancelLabel="Keep invite"
          confirmLabel="Revoke"
          onConfirm={() => onRevoke(invitation.id)}
        />
      </ItemActions>
    </Item>
  );
};
