import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Spinner } from '@ploutizo/ui/components/spinner';
import { FieldGroup } from '@ploutizo/ui/components/field';
import { Text } from '@ploutizo/ui/components/text';
import { SheetFooter } from '@ploutizo/ui/components/sheet';
import { Button } from '@ploutizo/ui/components/button';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { toast } from '@ploutizo/ui/components/sonner-api';
import type {
  Account,
  Category,
  OrgMember,
  TransactionRow,
} from '@ploutizo/validators';
import { useGetHouseholdMembers } from '@/lib/data-access/household';
import { useGetCategories } from '@/lib/data-access/categories';
import { useGetAccounts } from '@/lib/data-access/accounts';
import { getListStatus, isFirstListLoad } from '@/lib/data-access/listStatus';
import type { ListStatus } from '@/lib/data-access/listStatus';
import {
  useCreateTransaction,
  useDeleteTransaction,
  useGetTransaction,
  useUpdateTransaction,
} from '@/lib/data-access/transactions';
import {
  PendingInputFlushProvider,
  useFlushPendingInputs,
} from '@/lib/money/pending-input-flush';
import { ConfirmDestructiveDialog } from '@/components/ConfirmDestructiveDialog';
import { FormSubmitError } from '@/components/FormSubmitError';
import { useRegisterDirtyRef } from '@/lib/forms/useRegisterDirtyRef';
import { useTransactionDescriptionLock } from './hooks/useTransactionDescriptionLock';
import { useTransactionForm } from './hooks/useTransactionForm';
import { TransactionAccountSlots } from './TransactionAccountSlots';
import { TransactionAmountField } from './TransactionAmountField';
import { TransactionAssigneesField } from './TransactionAssigneesField';
import { TransactionDateField } from './TransactionDateField';
import { TransactionDescriptionField } from './TransactionDescriptionField';
import { TransactionNotesTagsFields } from './TransactionNotesTagsFields';
import { TransactionTypeFields } from './TransactionTypeFields';
import type { RefObject } from 'react';

interface TransactionFormProps {
  transaction: TransactionRow | null; // null = create mode
  onClose: () => void;
  dirtyRef?: RefObject<() => boolean>;
}

interface TransactionFormInnerProps {
  transaction: TransactionRow | null;
  accounts: Account[];
  accountsStatus: ListStatus;
  refetchAccounts: () => void;
  categories: Category[];
  categoriesStatus: ListStatus;
  refetchCategories: () => void;
  orgMembers: OrgMember[];
  membersStatus: ListStatus;
  refetchMembers: () => void;
  onClose: () => void;
  dirtyRef?: RefObject<() => boolean>;
}

/**
 * Outer component: fires all queries simultaneously (no waterfall — vercel-react-best-practices async-parallel).
 * Shows Spinner until all required data is resolved, then mounts the inner form.
 * Form mounts only with complete defaultValues — no useEffect/form.reset anti-pattern.
 */
export const TransactionForm = ({
  transaction,
  onClose,
  dirtyRef,
}: TransactionFormProps) => {
  const isEditing = transaction !== null;

  // Fire ALL queries at top level simultaneously — no sequential waterfall
  const { data: txData, isLoading: txLoading } = useGetTransaction(
    isEditing ? transaction.id : null,
    { initialData: transaction ?? undefined }
  );
  const accountsQuery = useGetAccounts(true);
  const categoriesQuery = useGetCategories();
  const membersQuery = useGetHouseholdMembers();

  // Loading gate: render Spinner until ALL required data is ready
  const isLoading =
    isFirstListLoad(accountsQuery) ||
    isFirstListLoad(categoriesQuery) ||
    isFirstListLoad(membersQuery) ||
    (isEditing && txLoading);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  // In edit mode, use fresh GET data if available (includes all joined fields);
  // fall back to the row data passed in (same shape).
  const resolvedTransaction = isEditing ? (txData ?? transaction) : null;

  return (
    <PendingInputFlushProvider>
      <TransactionFormInner
        key={resolvedTransaction?.id ?? 'new'}
        transaction={resolvedTransaction}
        accounts={accountsQuery.data ?? []}
        accountsStatus={getListStatus(accountsQuery)}
        refetchAccounts={() => void accountsQuery.refetch()}
        categories={categoriesQuery.data ?? []}
        categoriesStatus={getListStatus(categoriesQuery)}
        refetchCategories={() => void categoriesQuery.refetch()}
        orgMembers={membersQuery.data ?? []}
        membersStatus={getListStatus(membersQuery)}
        refetchMembers={() => void membersQuery.refetch()}
        onClose={onClose}
        dirtyRef={dirtyRef}
      />
    </PendingInputFlushProvider>
  );
};

const TransactionFormInner = ({
  transaction,
  accounts,
  accountsStatus,
  refetchAccounts,
  categories,
  categoriesStatus,
  refetchCategories,
  orgMembers,
  membersStatus,
  refetchMembers,
  onClose,
  dirtyRef,
}: TransactionFormInnerProps) => {
  const createMutation = useCreateTransaction();
  const updateMutation = useUpdateTransaction(transaction?.id ?? '');
  const deleteMutation = useDeleteTransaction();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const flushPendingInputs = useFlushPendingInputs();

  const { form, formRef, submitError, setRequestError } = useTransactionForm({
    transaction,
    accounts,
    orgMembers,
    onClose,
    createMutation,
    updateMutation,
  });
  useRegisterDirtyRef(dirtyRef, form);
  const { isLocked, lockedValue, unlockDescription } =
    useTransactionDescriptionLock({ form, accounts, transaction });

  return (
    <form
      ref={formRef}
      className="flex flex-1 flex-col overflow-hidden"
      data-testid="transaction-form"
      action={() => {
        flushPendingInputs();
        void form.handleSubmit();
      }}
    >
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <FieldGroup>
          <TransactionTypeFields
            form={form}
            accounts={accounts}
            accountsStatus={accountsStatus}
            categories={categories}
            categoriesStatus={categoriesStatus}
            refetchCategories={refetchCategories}
          />

          {/* account slots — labels, options, and same-account exclusion from policy */}
          <TransactionAccountSlots
            form={form}
            accounts={accounts}
            accountsStatus={accountsStatus}
            refetchAccounts={refetchAccounts}
          />

          <div className="grid grid-cols-2 gap-4">
            <TransactionAmountField form={form} />
            <form.Subscribe
              selector={(s) => ({
                accountId: s.values.accountId,
                counterpartAccountId: s.values.counterpartAccountId,
              })}
            >
              {({ accountId, counterpartAccountId }) => (
                <TransactionDateField
                  form={form}
                  accounts={accounts}
                  accountId={accountId}
                  counterpartAccountId={counterpartAccountId}
                />
              )}
            </form.Subscribe>
          </div>

          <TransactionDescriptionField
            form={form}
            isLocked={isLocked}
            lockedValue={lockedValue}
            onUnlock={unlockDescription}
          />

          <TransactionNotesTagsFields form={form} />

          <TransactionAssigneesField
            form={form}
            orgMembers={orgMembers}
            membersStatus={membersStatus}
            refetchMembers={refetchMembers}
            transaction={transaction}
          />
        </FieldGroup>
      </div>

      <SheetFooter className="border-t border-border px-6">
        <FormSubmitError message={submitError} />
        <div className="flex items-center justify-between gap-2">
          {transaction ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Delete transaction"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </Button>
              <ConfirmDestructiveDialog
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                title="Delete transaction?"
                description="This will permanently remove this transaction. This action cannot be undone."
                confirmLabel="Delete transaction"
                isPending={deleteMutation.isPending}
                onConfirm={() => {
                  setRequestError(undefined);
                  deleteMutation.mutate(transaction.id, {
                    onSuccess: () => {
                      onClose();
                      toast.success('Transaction deleted.');
                    },
                    onError: () => {
                      setRequestError(
                        "Couldn't delete this transaction. Try again."
                      );
                    },
                  });
                }}
              />
            </>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(isSubmitting) => (
                <LoadingButton type="submit" loading={isSubmitting}>
                  {transaction ? 'Save changes' : 'Add transaction'}
                </LoadingButton>
              )}
            </form.Subscribe>
          </div>
        </div>
      </SheetFooter>
    </form>
  );
};
