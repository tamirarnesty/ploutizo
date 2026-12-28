import { Button } from '@ploutizo/ui/components/button';
import { Input } from '@ploutizo/ui/components/input';
import { DialogFooter } from '@ploutizo/ui/components/dialog';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ploutizo/ui/components/select';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@ploutizo/ui/components/field';
import { Text } from '@ploutizo/ui/components/text';
import type { MerchantRule } from '@ploutizo/validators';
import { useEntityForm } from '@/lib/forms/useEntityForm';
import { FormSubmitError } from '@/components/FormSubmitError';
import {
  useCreateMerchantRule,
  useUpdateMerchantRule,
} from '@/lib/data-access/merchant-rules';
import { useGetCategories } from '@/lib/data-access/categories';
import { getListStatus } from '@/lib/data-access/listStatus';
import { CategorySelect } from '@/components/categories/CategorySelect';
import {
  MATCH_TYPE_LABELS,
  isMerchantRuleMatchType,
} from './merchant-rule-labels';

const INVALID_PATTERN_MESSAGE =
  "This pattern isn't valid. Check the brackets and slashes.";

interface RuleFormProps {
  rule: MerchantRule | null;
  onClose: () => void;
}

export const RuleForm = ({ rule, onClose }: RuleFormProps) => {
  const isEditing = rule !== null;
  const categoriesQuery = useGetCategories();
  const createRule = useCreateMerchantRule();
  const updateRule = useUpdateMerchantRule(rule?.id ?? '');

  const { form, formRef, submitError } = useEntityForm({
    defaultValues: {
      pattern: rule?.pattern ?? '',
      matchType: rule?.matchType ?? 'contains',
      renameTo: rule?.renameTo ?? '',
      categoryId: rule?.categoryId ?? null, // null — NOT "__none__"
    },
    toPayload: (value) => ({
      pattern: value.pattern.trim(),
      matchType: value.matchType,
      renameTo: value.renameTo.trim() || undefined,
      categoryId: value.categoryId, // already null — no conversion needed
    }),
    create: createRule,
    update: updateRule,
    isEditing,
    onClose,
    mapMutationError: (err) => {
      const e = err as { error?: { code: string } };
      return e.error?.code === 'INVALID_REGEX'
        ? { field: 'pattern', message: INVALID_PATTERN_MESSAGE }
        : undefined;
    },
  });

  // The pattern is checked when leaving the field. Once it has a message, a
  // change checks it again, so the message goes as soon as the pattern is right.
  // That includes a pattern the server rejected, which is stored on submit.
  const recheckPattern = () => {
    const errors = form.getFieldMeta('pattern')?.errorMap;
    if (errors?.onBlur || errors?.onSubmit) {
      void form.validateField('pattern', 'blur');
    }
  };

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        {/* Field 1: matchType */}
        <form.AppField name="matchType">
          {(field) => (
            <Field>
              <FieldLabel>Match type</FieldLabel>
              <Select
                value={field.state.value}
                onValueChange={(v) => {
                  if (!v) return;
                  field.handleChange(v);
                  recheckPattern();
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(v: string) =>
                      isMerchantRuleMatchType(v) ? MATCH_TYPE_LABELS[v] : v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {Object.entries(MATCH_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </form.AppField>

        {/* Field 2: pattern — required + cross-field regex validator on blur */}
        <form.AppField
          name="pattern"
          validators={{
            onChange: ({ value }) =>
              !value.trim() ? 'Enter the text to match.' : undefined,
            onSubmit: ({ value }) =>
              !value.trim() ? 'Enter the text to match.' : undefined,
            onBlur: ({ value, fieldApi }) => {
              const matchType = fieldApi.form.getFieldValue('matchType');
              if (matchType !== 'regex') return undefined;
              try {
                new RegExp(value);
                return undefined;
              } catch {
                return INVALID_PATTERN_MESSAGE;
              }
            },
          }}
        >
          {(field) => (
            <Field
              data-invalid={field.state.meta.errors.length > 0 || undefined}
            >
              <FieldLabel htmlFor="rule-pattern">Pattern</FieldLabel>
              <Input
                id="rule-pattern"
                autoComplete="off"
                value={field.state.value}
                onChange={(e) => {
                  field.handleChange(e.target.value);
                  recheckPattern();
                }}
                // Leaving the field clears what the last save found, such as a
                // pattern the server rejects, so only a change does that.
                onBlur={() => {
                  if (!field.state.meta.errorMap.onSubmit) field.handleBlur();
                }}
                placeholder={
                  form.getFieldValue('matchType') === 'regex'
                    ? '^AMAZON.*'
                    : 'AMAZON'
                }
                aria-invalid={field.state.meta.errors.length > 0}
              />
              {field.state.meta.errors.length > 0 ? (
                <FieldError errors={field.state.meta.errors} />
              ) : null}
            </Field>
          )}
        </form.AppField>

        {/* Field 3: renameTo */}
        <form.AppField name="renameTo">
          {(field) => (
            <Field>
              <FieldLabel>Rename to (optional)</FieldLabel>
              <Input
                autoComplete="off"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
              />
            </Field>
          )}
        </form.AppField>

        {/* Field 4: categoryId — null bridge for Radix Select */}
        <form.AppField name="categoryId">
          {(field) => (
            <Field>
              <FieldLabel>Category (optional)</FieldLabel>
              <CategorySelect
                categories={categoriesQuery.data ?? []}
                status={getListStatus(categoriesQuery)}
                onRetry={() => void categoriesQuery.refetch()}
                value={field.state.value ?? ''}
                onValueChange={field.handleChange}
                triggerClassName="w-full"
                placeholder={
                  field.state.value ? (
                    'Unavailable category'
                  ) : (
                    <Text
                      as="span"
                      variant="body-sm"
                      className="text-muted-foreground"
                    >
                      No category
                    </Text>
                  )
                }
              />
            </Field>
          )}
        </form.AppField>
      </FieldGroup>

      <FormSubmitError message={submitError} />

      <DialogFooter className="mt-4">
        <Button variant="outline" type="button" onClick={onClose}>
          Cancel
        </Button>
        <form.Subscribe
          selector={(s) => [s.isSubmitting, s.canSubmit] as const}
        >
          {([isSubmitting, canSubmit]) => (
            <Button type="submit" disabled={isSubmitting || !canSubmit}>
              Save rule
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
};
