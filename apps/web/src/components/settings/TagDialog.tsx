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
    title={tag !== null ? 'Edit tag' : 'Rename tag'}
    description={tag !== null ? 'Rename this tag.' : 'Update the tag name.'}
    formKey={tag?.id ?? 'new'}
  >
    <TagForm tag={tag} onClose={() => onOpenChange(false)} />
  </SettingsFormDialog>
);

export const RenameTagDialog = TagDialog;
