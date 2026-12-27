import { Field, FieldError, FieldLabel } from '@ploutizo/ui/components/field';
import type { Category } from '@ploutizo/validators';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { CategorySelect } from '@/components/categories/CategorySelect';
import type { TransactionFormInstance } from './hooks/useTransactionForm';

export interface ExpenseFieldsProps {
  form: TransactionFormInstance;
  categories: Category[];
  categoriesStatus: ListStatus;
  refetchCategories: () => void;
}

export const ExpenseFields = ({
  form,
  categories,
  categoriesStatus,
  refetchCategories,
}: ExpenseFieldsProps) => (
  <form.AppField
    name="categoryId"
    validators={{
      onSubmit: ({ value }: { value: string }) =>
        !value ? 'Category is required for expense transactions.' : undefined,
    }}
  >
    {(field) => (
      <Field data-invalid={field.state.meta.errors.length > 0 || undefined}>
        <FieldLabel htmlFor="tx-categoryId">Category</FieldLabel>
        <CategorySelect
          id="tx-categoryId"
          categories={categories}
          status={categoriesStatus}
          onRetry={refetchCategories}
          value={field.state.value}
          onValueChange={field.handleChange}
        />
        {field.state.meta.errors.length > 0 ? (
          <FieldError errors={field.state.meta.errors} />
        ) : null}
      </Field>
    )}
  </form.AppField>
);
