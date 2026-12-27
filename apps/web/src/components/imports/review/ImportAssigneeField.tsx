import type { ImportDraftRow } from '@ploutizo/types';
import type { OrgMember } from '@ploutizo/validators';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { MemberToggleGroup } from '@/components/members/MemberToggleGroup';
import { resolveImportRowAssigneeMemberIds } from '../lib/importPresentation';

interface ImportAssigneeFieldProps {
  row: ImportDraftRow;
  orgMembers: OrgMember[];
  membersStatus: ListStatus;
  refetchMembers: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  onSave: (memberIds: string[]) => void;
}

export const ImportAssigneeField = ({
  row,
  orgMembers,
  membersStatus,
  refetchMembers,
  disabled = false,
  ariaLabel,
  onSave,
}: ImportAssigneeFieldProps) => {
  const selectedMemberIds = resolveImportRowAssigneeMemberIds(row, orgMembers);

  return (
    <div className="min-w-52">
      <MemberToggleGroup
        multiple
        members={orgMembers}
        status={membersStatus}
        onRetry={refetchMembers}
        value={selectedMemberIds}
        disabled={disabled}
        ariaLabel={ariaLabel}
        onChange={(memberIds) => {
          onSave(memberIds);
        }}
      />
    </div>
  );
};
