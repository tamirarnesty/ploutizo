import type { Tag } from '@ploutizo/validators';
import { TagForm } from './TagForm';
import { SettingsFormDialog } from './SettingsFormDialog';

interface TagDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tag: Tag | null;
}

export const TagDialog = ({ open, onOpenChange, tag }: TagDialogProps) => (
  <SettingsFormDialog
    open={open}
    onOpenChange={onOpenChange}
    title="Edit tag"
    description="Update the tag name."
    formKey={tag?.id ?? 'new'}
  >
    {tag ? <TagForm tag={tag} onClose={() => onOpenChange(false)} /> : null}
  </SettingsFormDialog>
);

export const TagRenameDialog = TagDialog;
