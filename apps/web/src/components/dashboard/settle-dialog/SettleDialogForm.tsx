import { useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { FieldGroup } from '@ploutizo/ui/components/field';
import { useAppForm } from '@ploutizo/ui/components/form';
import type { SettlementAccountRow } from '@ploutizo/validators';
import {
  getSettleAmountForPayToward,
  getSettleInitialValues,
} from '@/components/dashboard/settle-dialog/getSettleInitialValues';
import { SettleAmountField } from '@/components/dashboard/settle-dialog/SettleAmountField';
import { SettleDateField } from '@/components/dashboard/settle-dialog/SettleDateField';
import { SettleDialogFormFooter } from '@/components/dashboard/settle-dialog/SettleDialogFormFooter';
import { SettleNotesField } from '@/components/dashboard/settle-dialog/SettleNotesField';
import { SettlePaidFromField } from '@/components/dashboard/settle-dialog/SettlePaidFromField';
import { SettlePayerField } from '@/components/dashboard/settle-dialog/SettlePayerField';
import { SettleDialogSummary } from '@/components/dashboard/settle-dialog/SettleDialogSummary';
import type { PayToward } from '@/components/dashboard/settleFormSchema';
import {
  settleAmountDollarsFieldSchema,
  settleFormSchema,
} from '@/components/dashboard/settleFormSchema';
import { useGetAccounts } from '@/lib/data-access/accounts';
import { getListStatus } from '@/lib/data-access/listStatus';
import { useFocusFirstInvalidField } from '@/lib/forms/useFocusFirstInvalidField';
import { useCreateSettlement } from '@/lib/data-access/settlements';
import {
  getSettlementSourceAccounts,
  toCreateSettlementPayload,
} from '@/lib/settlements';
import {
  PendingInputFlushProvider,
  useFlushPendingInputs,
} from '@/lib/money/pending-input-flush';

export type SettleDialogFormProps = {
  account: SettlementAccountRow;
  initialPayToward: PayToward;
  onClose: () => void;
};

export const SettleDialogForm = (props: SettleDialogFormProps) => (
  <PendingInputFlushProvider>
    <SettleDialogFormContent {...props} />
  </PendingInputFlushProvider>
);

const SettleDialogFormContent = ({
  account,
  initialPayToward,
  onClose,
}: SettleDialogFormProps) => {
  const createSettlement = useCreateSettlement();
  const accountsQuery = useGetAccounts();
  const { data: accounts = [] } = accountsQuery;
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  const sourceAccountOptions = useMemo(
    () => getSettlementSourceAccounts(accounts, account.account.id),
    [accounts, account.account.id]
  );

  const { formRef, focusFirstInvalidField } = useFocusFirstInvalidField();

  const form = useAppForm({
    defaultValues: getSettleInitialValues(
      account,
      accounts,
      todayIso,
      initialPayToward
    ),
    validators: { onSubmit: settleFormSchema },
    onSubmitInvalid: () => {
      createSettlement.reset();
      focusFirstInvalidField();
    },
    onSubmit: async ({ value }) => {
      try {
        await createSettlement.mutateAsync(
          toCreateSettlementPayload(account, value)
        );
        onClose();
      } catch {
        // The footer reads the failure from the mutation. The form's own submit
        // error would go as soon as any field changes.
      }
    },
  });

  const firstSourceAccountId = sourceAccountOptions[0]?.id;

  useEffect(() => {
    const currentSourceAccountId = form.getFieldValue('sourceAccountId');
    if (currentSourceAccountId) return;
    if (firstSourceAccountId) {
      form.setFieldValue('sourceAccountId', firstSourceAccountId);
    }
  }, [form, firstSourceAccountId]);

  const flushPendingInputs = useFlushPendingInputs();

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        flushPendingInputs();
        void form.handleSubmit();
      }}
    >
      <SettleDialogSummary account={account} />

      <FieldGroup className="mt-4">
        <form.AppField name="payToward">
          {(field) => (
            <SettlePayerField
              account={account}
              value={field.state.value}
              errors={field.state.meta.errors}
              onPayTowardChange={(payToward) => {
                field.handleChange(payToward);
                form.setFieldValue(
                  'amountDollars',
                  getSettleAmountForPayToward(account, payToward)
                );
              }}
            />
          )}
        </form.AppField>

        <form.AppField
          name="amountDollars"
          validators={{ onChange: settleAmountDollarsFieldSchema }}
        >
          {(field) => (
            <SettleAmountField
              value={field.state.value}
              errors={field.state.meta.errors}
              onChange={field.handleChange}
            />
          )}
        </form.AppField>

        <div className="grid grid-cols-2 gap-4">
          <form.AppField name="sourceAccountId">
            {(field) => (
              <SettlePaidFromField
                sourceAccountOptions={sourceAccountOptions}
                accountsStatus={getListStatus(accountsQuery)}
                refetchAccounts={() => void accountsQuery.refetch()}
                value={field.state.value}
                errors={field.state.meta.errors}
                onValueChange={field.handleChange}
              />
            )}
          </form.AppField>

          <form.AppField name="date">
            {(field) => (
              <SettleDateField
                value={field.state.value}
                errors={field.state.meta.errors}
                onChange={field.handleChange}
              />
            )}
          </form.AppField>
        </div>

        <form.AppField name="notes">
          {(field) => (
            <SettleNotesField
              value={field.state.value ?? ''}
              errors={field.state.meta.errors}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.AppField>
      </FieldGroup>

      <form.Subscribe
        selector={(s) => ({
          isSubmitting: s.isSubmitting,
          amountDollars: s.values.amountDollars,
        })}
      >
        {({ isSubmitting, amountDollars }) => (
          <SettleDialogFormFooter
            onClose={onClose}
            hasFailed={createSettlement.isError}
            isSubmitting={isSubmitting}
            amountDollars={amountDollars}
          />
        )}
      </form.Subscribe>
    </form>
  );
};
