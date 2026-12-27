import { DatePicker } from '@ploutizo/ui/components/date-picker';
import { Field, FieldError, FieldLabel } from '@ploutizo/ui/components/field';
import type { SettleFieldErrors } from '@/components/dashboard/settle-dialog/settleDialogFieldTypes';

export type SettleDateFieldProps = {
  value: string;
  errors: SettleFieldErrors;
  onChange: (isoDate: string) => void;
};

export const SettleDateField = ({
  value,
  errors,
  onChange,
}: SettleDateFieldProps) => (
  <Field data-invalid={errors.length > 0 || undefined}>
    <FieldLabel htmlFor="settle-date">Date</FieldLabel>
    {/* RFC A4: settle does not constrain dates by archive calendar date. */}
    <DatePicker id="settle-date" value={value} onChange={onChange} />
    {errors.length > 0 ? <FieldError errors={errors} /> : null}
  </Field>
);
