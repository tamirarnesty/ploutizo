import { useRef } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ploutizo/ui/components/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ploutizo/ui/components/select';
import type { Account } from '@ploutizo/validators';
import type { SettleFieldErrors } from '@/components/dashboard/settle-dialog/settleDialogFieldTypes';
import { ListLoadError } from '@/components/ListLoadError';
import { isFailedList } from '@/lib/data-access/listStatus';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { accountCreateRoute } from '@/lib/navigation';

export type SettlePaidFromFieldProps = {
  sourceAccountOptions: readonly Account[];
  accountsStatus: ListStatus;
  refetchAccounts: () => void;
  value: string;
  errors: SettleFieldErrors;
  onValueChange: (accountId: string) => void;
};

export const SettlePaidFromField = ({
  sourceAccountOptions,
  accountsStatus,
  refetchAccounts,
  value,
  errors,
  onValueChange,
}: SettlePaidFromFieldProps) => {
  // The picker or, for a household with no account to pay from, the link.
  const controlRef = useRef<HTMLElement>(null);
  const setControl = (control: HTMLElement | null) => {
    controlRef.current = control;
  };

  const renderControl = () => {
    if (isFailedList(accountsStatus)) {
      return (
        <ListLoadError
          label="accounts"
          status={accountsStatus}
          onRetry={refetchAccounts}
          controlRef={controlRef}
          // On a phone the message can take three lines in this half-width field.
          className="h-auto min-h-8"
        />
      );
    }

    if (accountsStatus === 'success' && sourceAccountOptions.length === 0) {
      return (
        <FieldDescription role="alert">
          No eligible account is available.{' '}
          <Link ref={setControl} {...accountCreateRoute('chequing')}>
            Create one in Accounts
          </Link>
        </FieldDescription>
      );
    }

    return (
      <>
        <Select
          disabled={accountsStatus === 'pending'}
          value={value}
          onValueChange={(v) => {
            if (v !== null) onValueChange(v);
          }}
        >
          <SelectTrigger ref={setControl} id="settle-source" className="w-full">
            <SelectValue>
              {accountsStatus === 'pending'
                ? 'Loading accounts…'
                : (sourceAccountOptions.find((a) => a.id === value)?.name ??
                  'Select account')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {sourceAccountOptions.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* Nothing can be chosen until the accounts load. */}
        {accountsStatus === 'success' && errors.length > 0 ? (
          <FieldError errors={errors} />
        ) : null}
      </>
    );
  };

  return (
    <Field data-invalid={errors.length > 0 || undefined}>
      <FieldLabel htmlFor="settle-source">Paid from</FieldLabel>
      {renderControl()}
    </Field>
  );
};
