import { TagFormSchema } from '@ploutizo/validators';
import { Button } from '@ploutizo/ui/components/button';
import { Input } from '@ploutizo/ui/components/input';
import { DialogFooter } from '@ploutizo/ui/components/dialog';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@ploutizo/ui/components/field';
import type {
  Tag,
  TagForm as TagFormType,
  UpdateTagInput,
} from '@ploutizo/validators';
import {
  schemaSubmitValidator,
  useEntityForm,
} from '@/lib/forms/useEntityForm';
import { FormSubmitError } from '@/components/FormSubmitError';
import { useUpdateTag } from '@/lib/data-access/tags';

interface TagFormProps {
  tag: Tag | null;
  onClose: () => void;
}

const tagNameError = (value: string | undefined) =>
  !value?.trim() ? 'Tag name is required.' : undefined;

const validateTagName = ({ value }: { value: string }) => tagNameError(value);

export const TagForm = ({ tag, onClose }: TagFormProps) => {
  const updateTag = useUpdateTag(tag?.id ?? '');

  const { form } = useEntityForm<TagFormType, UpdateTagInput>({
    defaultValues: {
      name: tag?.name ?? '',
    },
    validate: (value) =>
      tagNameError(value.name) ?? schemaSubmitValidator(TagFormSchema)(value),
    toPayload: (value) => ({
      name: value.name.trim(),
    }),
    update: updateTag,
    isEditing: tag !== null,
    onClose,
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.AppField
          name="name"
          validators={{
            onChange: validateTagName,
            onSubmit: validateTagName,
          }}
        >
          {(field) => (
            <Field
              data-invalid={field.state.meta.errors.length > 0 || undefined}
            >
              <FieldLabel htmlFor="tag-name">Name</FieldLabel>
              <Input
                id="tag-name"
                autoComplete="off"
                autoFocus // Primary input in a dialog opened by user action — autoFocus is intentional
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={field.state.meta.errors.length > 0}
              />
              {field.state.meta.errors.length > 0 ? (
                <FieldError errors={field.state.meta.errors} />
              ) : null}
            </Field>
          )}
        </form.AppField>
      </FieldGroup>

      <FormSubmitError form={form} />

      <DialogFooter className="mt-4">
        <Button variant="outline" type="button" onClick={onClose}>
          Cancel
        </Button>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(isSubmitting) => (
            <Button type="submit" disabled={isSubmitting}>
              Save tag
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
};

export const RenameTagForm = TagForm;
