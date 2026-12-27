import { useRef } from 'react';
import { cn } from '@ploutizo/ui/lib/utils';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@ploutizo/ui/components/toggle-group';
import { Text } from '@ploutizo/ui/components/text';
import { memberFullLabel, memberShortLabel } from '@ploutizo/utils';
import type { OrgMember } from '@ploutizo/validators';
import { ListLoadError } from '@/components/ListLoadError';
import { isFailedList } from '@/lib/data-access/listStatus';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { UserAvatar } from './UserAvatar';

interface MemberToggleGroupProps {
  members: OrgMember[];
  /** The list as it reads mid-sentence, when it isn't just "members". */
  listLabel?: string;
  status: ListStatus;
  onRetry: () => void;
  value: string[];
  onChange: (ids: string[]) => void;
  multiple?: boolean;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export const MemberToggleGroup = ({
  members,
  listLabel = 'members',
  status,
  onRetry,
  value,
  onChange,
  multiple = true,
  className,
  ariaLabel,
  disabled = false,
}: MemberToggleGroupProps) => {
  const firstToggleRef = useRef<HTMLButtonElement>(null);

  const handleChange = (newIds: string[]) => {
    // Prevent deselecting the only item in single-select mode
    if (!multiple && newIds.length === 0 && value.length > 0) return;
    onChange(newIds);
  };

  // Both stand-ins are as tall as one row of toggles.
  if (isFailedList(status)) {
    return (
      <ListLoadError
        label={listLabel}
        status={status}
        onRetry={onRetry}
        controlRef={firstToggleRef}
        className="h-9"
      />
    );
  }

  if (status === 'pending') {
    return (
      <Text
        variant="body-sm"
        className="flex h-9 items-center text-muted-foreground"
      >
        Loading {listLabel}…
      </Text>
    );
  }

  return (
    <ToggleGroup
      multiple={multiple}
      value={value}
      onValueChange={handleChange}
      variant="outline"
      size="lg"
      spacing={2}
      disabled={disabled}
      className={cn('w-full flex-wrap', className)}
      aria-label={ariaLabel}
    >
      {members.map((member, index) => (
        <ToggleGroupItem
          key={member.id}
          ref={index === 0 ? firstToggleRef : undefined}
          value={member.id}
          disabled={disabled}
          className="px-3 data-[state=on]:border-primary/30 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
          aria-label={memberFullLabel(member)}
        >
          <UserAvatar
            size="sm"
            name={memberFullLabel(member)}
            imageUrl={member.imageUrl}
          />
          <span className="ml-1.5 text-sm">
            {memberShortLabel(member, members)}
          </span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
};
