import { Link } from '@tanstack/react-router';
import {
  Field,
  FieldDescription,
  FieldLabel,
} from '@ploutizo/ui/components/field';
import type { AccountType } from '@ploutizo/types';
import { accountCreateRoute } from '@/lib/navigation';
import type { Ref } from 'react';

interface AccountSlotEmptyStateProps {
  label: string;
  createAccountType: AccountType;
  linkRef?: Ref<HTMLAnchorElement>;
  isInvalid?: boolean;
}

export const AccountSlotEmptyState = ({
  label,
  createAccountType,
  linkRef,
  isInvalid,
}: AccountSlotEmptyStateProps) => (
  <Field
    data-testid="account-slot-empty-state"
    data-invalid={isInvalid || undefined}
  >
    <FieldLabel>{label}</FieldLabel>
    <FieldDescription>
      No eligible account is available.{' '}
      <Link ref={linkRef} {...accountCreateRoute(createAccountType)}>
        Create one in Accounts
      </Link>
    </FieldDescription>
  </Field>
);
