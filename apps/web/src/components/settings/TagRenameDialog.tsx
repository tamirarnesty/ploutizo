import type { Tag } from '@ploutizo/validators';
import { TagRenameForm } from './TagRenameForm';
import { SettingsFormDialog } from './SettingsFormDialog';

interface TagRenameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tag: Tag | null;
}

export const TagRenameDialog = ({
  open,
  onOpenChange,
  tag,
}: TagRenameDialogProps) => (
  <SettingsFormDialog
    open={open}
    onOpenChange={onOpenChange}
    title="Rename tag"
    description="Update the tag name."
    formKey={tag?.id ?? 'new'}
  >
    <TagRenameForm tag={tag} onClose={() => onOpenChange(false)} />
  </SettingsFormDialog>
);
