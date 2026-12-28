import { useRef } from 'react';
import { Field, FieldError, FieldLabel } from '@ploutizo/ui/components/field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ploutizo/ui/components/select';
import type { Account } from '@ploutizo/validators';
import { ListLoadError } from '@/components/ListLoadError';
import { isFailedList } from '@/lib/data-access/listStatus';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { AccountSlotEmptyState } from './AccountSlotEmptyState';
import {
  getTransactionFormAccountOptionLabel,
  getTransactionFormArchiveDateError,
} from './getTransactionFormArchiveDate';
import { getTransactionFormAccountOptions } from './getTransactionFormAccountOptions';
import { getTransactionFormAccountSlots } from './getTransactionFormAccountSlots';
import type { TransactionFormAccountSlot } from './getTransactionFormAccountSlots';
import type { TransactionFormInstance } from './hooks/useTransactionForm';
import type { TransactionFormValues } from './types';

export interface TransactionAccountSlotsProps {
  form: TransactionFormInstance;
  accounts: Account[];
  accountsStatus: ListStatus;
  refetchAccounts: () => void;
}

const requiredMessage = (label: TransactionFormAccountSlot['label']): string =>
  label === 'Account'
    ? 'Choose an account.'
    : `Choose a ${label.toLowerCase()} account.`;

const otherSlotField = (
  field: TransactionFormAccountSlot['field']
): TransactionFormAccountSlot['field'] =>
  field === 'accountId' ? 'counterpartAccountId' : 'accountId';

interface AccountSlotSelectProps {
  form: TransactionFormInstance;
  slot: TransactionFormAccountSlot;
  accounts: Account[];
  accountsStatus: ListStatus;
  refetchAccounts: () => void;
  options: Account[];
  date: string;
  otherSelectedAccountId: string;
}

const AccountSlotSelect = ({
  form,
  slot,
  accounts,
  accountsStatus,
  refetchAccounts,
  options,
  date,
  otherSelectedAccountId,
}: AccountSlotSelectProps) => {
  // The picker or, for a household with no account to pick, the empty state's link.
  const controlRef = useRef<HTMLElement>(null);
  const setControl = (control: HTMLElement | null) => {
    controlRef.current = control;
  };

  return (
    <form.AppField
      name={slot.field}
      validators={{
        onSubmit: ({ value }: { value: string }) => {
          if (slot.required && !value) return requiredMessage(slot.label);
          return getTransactionFormArchiveDateError({
            accounts,
            date,
            accountId:
              slot.field === 'accountId' ? value : otherSelectedAccountId,
            counterpartAccountId:
              slot.field === 'counterpartAccountId'
                ? value
                : otherSelectedAccountId,
            field: slot.field,
          });
        },
      }}
    >
      {(field) =>
        accountsStatus === 'success' &&
        options.length === 0 &&
        slot.required ? (
          <AccountSlotEmptyState
            label={slot.label}
            createAccountType={slot.createAccountType}
            linkRef={setControl}
            isInvalid={field.state.meta.errors.length > 0}
          />
        ) : (
          <Field data-invalid={field.state.meta.errors.length > 0 || undefined}>
            <FieldLabel htmlFor={`tx-${slot.field}`}>{slot.label}</FieldLabel>
            {isFailedList(accountsStatus) ? (
              <ListLoadError
                label="accounts"
                status={accountsStatus}
                onRetry={refetchAccounts}
                controlRef={controlRef}
              />
            ) : (
              <Select
                disabled={accountsStatus === 'pending'}
                items={options.map((account) => ({
                  label: getTransactionFormAccountOptionLabel(account),
                  value: account.id,
                }))}
                value={field.state.value}
                onValueChange={(v) => {
                  if (v !== null) field.handleChange(v);
                }}
              >
                <SelectTrigger ref={setControl} id={`tx-${slot.field}`}>
                  <SelectValue>
                    {(selected: string) => {
                      if (accountsStatus === 'pending')
                        return 'Loading accounts…';
                      const selectedAccount = accounts.find(
                        (account) => account.id === selected
                      );
                      return selectedAccount
                        ? getTransactionFormAccountOptionLabel(selectedAccount)
                        : 'Select account';
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {options.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {getTransactionFormAccountOptionLabel(account)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            {field.state.meta.errors.length > 0 ? (
              <FieldError errors={field.state.meta.errors} />
            ) : null}
          </Field>
        )
      }
    </form.AppField>
  );
};

export const TransactionAccountSlots = ({
  form,
  accounts,
  accountsStatus,
  refetchAccounts,
}: TransactionAccountSlotsProps) => (
  <form.Subscribe
    selector={(s: { values: TransactionFormValues }) => ({
      type: s.values.type,
      date: s.values.date,
      accountId: s.values.accountId,
      counterpartAccountId: s.values.counterpartAccountId,
    })}
  >
    {({ type, date, accountId, counterpartAccountId }) => {
      const slots = getTransactionFormAccountSlots(type);
      const selectedByField = { accountId, counterpartAccountId };
      const fields = slots.map((slot) => {
        const otherSelectedAccountId =
          slots.length > 1 ? selectedByField[otherSlotField(slot.field)] : '';
        const options = getTransactionFormAccountOptions({
          type,
          slot: slot.field,
          accounts,
          otherSelectedAccountId,
          preserveAccountId: selectedByField[slot.field],
          asOfDate: date,
        });

        return (
          <AccountSlotSelect
            key={slot.field}
            form={form}
            slot={slot}
            accounts={accounts}
            accountsStatus={accountsStatus}
            refetchAccounts={refetchAccounts}
            options={options}
            date={date}
            otherSelectedAccountId={otherSelectedAccountId}
          />
        );
      });

      if (fields.length <= 1) return fields;

      return <div className="grid grid-cols-2 gap-4">{fields}</div>;
    }}
  </form.Subscribe>
);
