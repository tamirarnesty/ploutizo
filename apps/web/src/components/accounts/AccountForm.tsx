import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ploutizo/ui/components/select';
import { Input } from '@ploutizo/ui/components/input';
import { Spinner } from '@ploutizo/ui/components/spinner';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@ploutizo/ui/components/field';
import { Text } from '@ploutizo/ui/components/text';
import { SheetFooter } from '@ploutizo/ui/components/sheet';
import { Button } from '@ploutizo/ui/components/button';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { Archive } from 'lucide-react';
import {
  accountFormFieldsSchema,
  accountInstitutionViolation,
} from '@ploutizo/validators';
import type { AccountType } from '@ploutizo/types';
import type { Account, AccountMember, OrgMember } from '@ploutizo/validators';
import { ConfirmDestructiveDialog } from '@/components/ConfirmDestructiveDialog';
import { FormSubmitError } from '@/components/FormSubmitError';
import { useGetAccountMembers } from '@/lib/data-access/accounts';
import { useGetHouseholdMembers } from '@/lib/data-access/household';
import { getListStatus, isFirstListLoad } from '@/lib/data-access/listStatus';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { MemberToggleGroup } from '@/components/members/MemberToggleGroup';
import { useRegisterDirtyRef } from '@/lib/forms/useRegisterDirtyRef';
import { ACCOUNT_TYPE_OPTIONS, getAccountTypeLabel } from './accountTypes';
import { AccountInstitutionField } from './AccountInstitutionField';
import { AccountLastFourFields } from './AccountLastFourFields';
import { useAccountForm } from './useAccountForm';
import type { RefObject } from 'react';

interface AccountFormProps {
  account: Account | null;
  defaultType?: AccountType;
  onClose: () => void;
  onArchive?: () => void;
  dirtyRef?: RefObject<() => boolean>;
}

interface AccountFormInnerProps {
  account: Account | null;
  defaultType?: AccountType;
  existingMembers: AccountMember[] | undefined;
  orgMembers: OrgMember[];
  ownerList: { label: string; status: ListStatus };
  retryOwnerList: () => void;
  onClose: () => void;
  onArchive?: () => void;
  dirtyRef?: RefObject<() => boolean>;
}

export const AccountForm = ({
  account,
  defaultType,
  onClose,
  onArchive,
  dirtyRef,
}: AccountFormProps) => {
  // Both queries fire simultaneously — no sequential waterfall (async-parallel rule)
  const ownersQuery = useGetAccountMembers(account?.id ?? null);
  const orgMembersQuery = useGetHouseholdMembers();

  if (
    (account && isFirstListLoad(ownersQuery)) ||
    isFirstListLoad(orgMembersQuery)
  ) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  // A new account has no owners to load.
  const ownersStatus = account ? getListStatus(ownersQuery) : 'success';
  const orgMembersStatus = getListStatus(orgMembersQuery);

  return (
    <AccountFormInner
      key={account?.id ?? defaultType ?? 'new'}
      account={account}
      defaultType={defaultType}
      existingMembers={ownersQuery.data}
      orgMembers={orgMembersQuery.data ?? []}
      ownerList={
        ownersStatus === 'success'
          ? { label: 'members', status: orgMembersStatus }
          : { label: 'owners', status: ownersStatus }
      }
      retryOwnerList={() => {
        if (ownersStatus === 'error') void ownersQuery.refetch();
        if (orgMembersStatus === 'error') void orgMembersQuery.refetch();
      }}
      onClose={onClose}
      onArchive={onArchive}
      dirtyRef={dirtyRef}
    />
  );
};

const AccountFormInner = ({
  account,
  defaultType,
  existingMembers,
  orgMembers,
  ownerList,
  retryOwnerList,
  onClose,
  onArchive,
  dirtyRef,
}: AccountFormInnerProps) => {
  const { form, formRef, isEditing, submitError } = useAccountForm({
    account,
    defaultType,
    existingMembers,
    orgMembers,
    onClose,
  });

  useRegisterDirtyRef(dirtyRef, form);

  return (
    <form
      ref={formRef}
      className="flex flex-1 flex-col overflow-hidden"
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <FieldGroup>
          {/* Field 1: name */}
          <form.AppField
            name="name"
            validators={{ onChange: accountFormFieldsSchema.shape.name }}
          >
            {(field) => (
              <Field
                data-invalid={field.state.meta.errors.length > 0 || undefined}
              >
                <FieldLabel htmlFor="account-name">Name</FieldLabel>
                <Input
                  id="account-name"
                  name="account-name"
                  autoComplete="off"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                  placeholder="e.g. Joint Chequing"
                  aria-invalid={field.state.meta.errors.length > 0}
                />
                {field.state.meta.errors.length > 0 ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : null}
              </Field>
            )}
          </form.AppField>

          {/* Field 2: type */}
          <form.AppField name="type">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="account-type">Account type</FieldLabel>
                <Select
                  value={field.state.value}
                  onValueChange={(v) => {
                    if (!v) return;
                    field.handleChange(v);
                    // The message goes once the new type needs no institution.
                    if (
                      !accountInstitutionViolation(
                        v,
                        form.getFieldValue('institutionId') as
                          string | null | undefined
                      )
                    ) {
                      void form.validateField('institutionId', 'change');
                    }
                  }}
                >
                  <SelectTrigger id="account-type">
                    <SelectValue>
                      {(v: string) => getAccountTypeLabel(v)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {ACCOUNT_TYPE_OPTIONS.map(({ value, label }) => (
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

          <AccountInstitutionField form={form} />

          <AccountLastFourFields form={form} />

          {/* Field 5: owners — always multi-select */}
          <form.AppField
            name="memberIds"
            validators={{ onSubmit: accountFormFieldsSchema.shape.memberIds }}
          >
            {(field) => (
              <Field
                data-invalid={field.state.meta.errors.length > 0 || undefined}
              >
                <FieldLabel>Owners</FieldLabel>
                <MemberToggleGroup
                  members={orgMembers}
                  listLabel={ownerList.label}
                  status={ownerList.status}
                  onRetry={retryOwnerList}
                  value={field.state.value}
                  onChange={(ids) => field.handleChange(ids)}
                  ariaLabel="Owners"
                />
                {/* Nobody can be picked until the list loads. */}
                {ownerList.status === 'success' &&
                field.state.meta.errors.length > 0 ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : null}
              </Field>
            )}
          </form.AppField>
        </FieldGroup>
      </div>

      <SheetFooter className="border-t border-border px-6">
        <FormSubmitError message={submitError} />
        <div className="flex items-center justify-between gap-2">
          {onArchive ? (
            <ConfirmDestructiveDialog
              trigger={
                <Button
                  variant="ghost"
                  type="button"
                  className="text-destructive hover:text-destructive"
                >
                  <Archive size={16} className="mr-1" aria-hidden="true" />
                  Archive
                </Button>
              }
              title="Archive account?"
              description="Transactions linked to this account will not be affected."
              confirmLabel="Archive account"
              onConfirm={onArchive}
            />
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button variant="outline" type="button" onClick={onClose}>
              Discard
            </Button>
            <form.Subscribe
              selector={(s: { isSubmitting: boolean }) => s.isSubmitting}
            >
              {(isSubmitting) => (
                <LoadingButton type="submit" loading={isSubmitting}>
                  {isEditing ? 'Save changes' : 'Add account'}
                </LoadingButton>
              )}
            </form.Subscribe>
          </div>
        </div>
      </SheetFooter>
    </form>
  );
};
