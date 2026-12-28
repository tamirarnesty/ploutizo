import {
  ACCOUNT_TYPE_VALUES,
  FINANCIAL_INSTITUTION_IDS,
  accountRequiresFinancialInstitution,
} from '@ploutizo/types';
import { z } from 'zod';
import type { AccountType } from '@ploutizo/types';
import { memberIdentitySchema } from './members';
import { isoTimestampSchema } from './shared';

const emptyToNull = (value: unknown) => (value === '' ? null : value);

const institutionIdSchema = z.preprocess(
  emptyToNull,
  z.enum(FINANCIAL_INSTITUTION_IDS).nullable().optional()
);

export const OWNERS_REQUIRED_MESSAGE = 'Choose at least one owner.';
const INSTITUTION_REQUIRED_MESSAGE = 'Choose a financial institution.';
export const STATEMENT_DUE_DAY_MESSAGE = 'Enter a day from 1 to 31.';

const ownerIdsSchema = z
  .array(z.string().uuid())
  .min(1, OWNERS_REQUIRED_MESSAGE);

const preprocessStatementDueDay = (value: unknown) => {
  if (value === '') return null;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return value;
};

export const statementDueDaySchema = z.preprocess(
  preprocessStatementDueDay,
  z
    .number()
    .int()
    .min(1, STATEMENT_DUE_DAY_MESSAGE)
    .max(31, STATEMENT_DUE_DAY_MESSAGE)
    .nullable()
);

/** Credit cards keep a 1–31 day or null; every other type persists null. */
export const persistAccountStatementDueDay = (
  type: AccountType,
  statementDueDay: number | null | undefined
): number | null => (type === 'credit_card' ? (statementDueDay ?? null) : null);

export const accountInstitutionViolation = (
  type: AccountType,
  institutionId: string | null | undefined
): string | null => {
  if (!accountRequiresFinancialInstitution(type)) return null;
  return institutionId ? null : INSTITUTION_REQUIRED_MESSAGE;
};

/** Validates institution rules after merging a partial PATCH with the stored account. */
export const mergeAccountInstitutionViolation = (
  existing: { type: AccountType; institutionId: string | null },
  patch: { type?: AccountType; institutionId?: string | null | undefined }
): string | null => {
  const type = patch.type ?? existing.type;
  const institutionId =
    patch.institutionId !== undefined
      ? patch.institutionId
      : existing.institutionId;
  return accountInstitutionViolation(type, institutionId);
};

/**
 * PATCH merge for statement due day. Non-credit-card writes always persist null.
 * Credit cards apply an explicit patch day, or leave the column unchanged when omitted.
 */
export const mergeAccountStatementDueDay = (
  existing: { type: AccountType; statementDueDay: number | null },
  patch: { type?: AccountType; statementDueDay?: number | null }
): number | null | undefined => {
  const type = patch.type ?? existing.type;
  if (patch.statementDueDay !== undefined) {
    return persistAccountStatementDueDay(type, patch.statementDueDay);
  }
  if (type !== 'credit_card') return null;
  return undefined;
};

const refineAccountInstitution = (
  data: { type?: string; institutionId?: string | null },
  ctx: z.RefinementCtx
) => {
  const type = data.type as AccountType | undefined;
  const cleared = data.institutionId === null;
  if (type != null) {
    const message = accountInstitutionViolation(type, data.institutionId);
    if (message) {
      ctx.addIssue({
        code: 'custom',
        path: ['institutionId'],
        message,
      });
      return;
    }
  }
  if (cleared && type == null) {
    ctx.addIssue({
      code: 'custom',
      path: ['institutionId'],
      message: INSTITUTION_REQUIRED_MESSAGE,
    });
  }
};

const refineAccountStatementDueDay = (
  data: { type: AccountType; statementDueDay?: string | number | null },
  ctx: z.RefinementCtx
) => {
  if (data.type !== 'credit_card') return;
  const result = statementDueDaySchema.safeParse(data.statementDueDay);
  if (!result.success) {
    ctx.addIssue({
      code: 'custom',
      path: ['statementDueDay'],
      message: result.error.issues[0]?.message ?? STATEMENT_DUE_DAY_MESSAGE,
    });
  }
};

export const toAccountWritePayload = (data: {
  name: string;
  type: AccountType;
  institutionId?: string | null;
  lastFour?: string;
  statementDueDay?: string | number | null;
  memberIds: string[];
}) => ({
  name: data.name.trim(),
  type: data.type,
  institutionId: data.institutionId ?? null,
  lastFour: data.lastFour?.trim() || undefined,
  statementDueDay: persistAccountStatementDueDay(
    data.type,
    data.type === 'credit_card'
      ? statementDueDaySchema.parse(data.statementDueDay ?? null)
      : null
  ),
  memberIds: data.memberIds,
});

export const createAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter an account name.'),
    type: z.enum(ACCOUNT_TYPE_VALUES, { error: 'Choose an account type.' }),
    institutionId: institutionIdSchema,
    lastFour: z.string().max(4).optional(),
    statementDueDay: statementDueDaySchema.optional(),
    memberIds: ownerIdsSchema,
  })
  .superRefine(refineAccountInstitution)
  .transform((data) => toAccountWritePayload(data));

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter an account name.').optional(),
    type: z.enum(ACCOUNT_TYPE_VALUES).optional(),
    institutionId: institutionIdSchema,
    lastFour: z.string().max(4).optional().nullable(),
    statementDueDay: statementDueDaySchema.optional(),
    memberIds: ownerIdsSchema.optional(),
    archivedAt: z.string().datetime().nullable().optional(),
  })
  .superRefine(refineAccountInstitution);

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const accountFormFieldsSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter an account name.'),
    type: z.enum(ACCOUNT_TYPE_VALUES, { error: 'Choose an account type.' }),
    institutionId: institutionIdSchema,
    lastFour: z.string().max(4).optional(),
    statementDueDay: z.string().optional(),
    memberIds: ownerIdsSchema,
  })
  .superRefine(refineAccountInstitution)
  .superRefine(refineAccountStatementDueDay);

export const AccountFormSchema = accountFormFieldsSchema.transform(
  toAccountWritePayload
);

export type AccountFormValues = z.input<typeof accountFormFieldsSchema>;
export type AccountForm = z.output<typeof AccountFormSchema>;

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** `GET /api/accounts` row and the body of every account write. */
export const accountSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  type: z.enum(ACCOUNT_TYPE_VALUES),
  institutionId: z.enum(FINANCIAL_INSTITUTION_IDS).nullable(),
  lastFour: z.string().nullable(),
  /** Day of month 1–31 on credit cards; null when unset or the account is not a card. */
  statementDueDay: z.number().int().nullable(),
  archivedAt: isoTimestampSchema.nullable(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  /** Household members on this account (may be empty). */
  owners: z.array(memberIdentitySchema),
});

export type Account = z.infer<typeof accountSchema>;

/** `GET /api/accounts/:id/members` row. */
export const accountMemberSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  memberId: z.string(),
});

export type AccountMember = z.infer<typeof accountMemberSchema>;
