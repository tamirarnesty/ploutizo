import { useLayoutEffect } from 'react';
import { useUser } from '@clerk/tanstack-react-start';
import {
  AccountFormSchema,
  accountFormFieldsSchema,
} from '@ploutizo/validators';
import type { AccountType } from '@ploutizo/types';
import type {
  Account,
  AccountForm,
  AccountFormValues,
  AccountMember,
  OrgMember,
} from '@ploutizo/validators';
import {
  schemaSubmitValidator,
  useEntityForm,
} from '@/lib/forms/useEntityForm';
import { useCreateAccount, useUpdateAccount } from '@/lib/data-access/accounts';

interface UseAccountFormOptions {
  account: Account | null;
  defaultType?: AccountType;
  /** Undefined until an existing account's owners load. */
  existingMembers: AccountMember[] | undefined;
  orgMembers: OrgMember[];
  onClose: () => void;
}

export const useAccountForm = ({
  account,
  defaultType,
  existingMembers,
  orgMembers,
  onClose,
}: UseAccountFormOptions) => {
  const isEditing = account !== null;
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount(account?.id ?? '');
  const { user } = useUser();
  const currentMemberId =
    orgMembers.find((m) => m.externalId === user?.id)?.id ?? null;

  const { form, formRef, submitError } = useEntityForm<
    AccountFormValues,
    AccountForm
  >({
    defaultValues: {
      name: account?.name ?? '',
      type: account?.type ?? defaultType ?? 'chequing',
      institutionId: account?.institutionId ?? null,
      lastFour: account?.lastFour ?? '',
      statementDueDay:
        account?.statementDueDay != null ? String(account.statementDueDay) : '',
      // Edit: restore saved members. Create: pre-select current user.
      memberIds: isEditing
        ? (existingMembers ?? []).map((m) => m.memberId)
        : currentMemberId
          ? [currentMemberId]
          : [],
    } as AccountFormValues,
    validate: schemaSubmitValidator(accountFormFieldsSchema),
    toPayload: (value) => {
      const result = AccountFormSchema.safeParse(value);
      return result.success ? result.data : undefined;
    },
    create: createAccount,
    update: updateAccount,
    isEditing,
    onClose,
  });

  // A form that has been typed in ignores new defaults, so owners that load on
  // a retry have to be put in. Nobody can pick any before then.
  const ownersLoaded = existingMembers !== undefined;
  useLayoutEffect(() => {
    if (ownersLoaded) form.resetField('memberIds');
  }, [form, ownersLoaded]);

  return { form, formRef, isEditing, submitError };
};

export type AccountFormInstance = ReturnType<typeof useAccountForm>['form'];
