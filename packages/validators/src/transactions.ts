import {
  ACCOUNT_TYPE_VALUES,
  DATE_RANGE_OPERATORS,
  IMPORT_TRANSACTION_LINK_OUTCOME_VALUES,
  INCOME_TYPE_VALUES,
  SORT_ORDERS,
  TRANSACTION_SORT_FIELDS,
  TRANSACTION_TYPE_VALUES,
} from '@ploutizo/types';
import { z } from 'zod';
import { colourTokenSchema } from './colour-tokens';
import { memberIdentitySchema } from './members';
import { isoTimestampSchema } from './shared';

/** Common assignee object used in split payloads (Phase 3.2 writes these). */
export const assigneeSchema = z.object({
  memberId: z.string().uuid(),
  amountCents: z.number().int().positive(),
  /** Display cache (D-09); required on write — server normalizes to canonical values. */
  percentage: z.number(),
});

const requiredAssigneesSchema = z
  .array(assigneeSchema)
  .min(1, 'At least one assignee is required.');

/**
 * Import provenance accepted by the create transaction write path.
 * Manual UI omits these; import confirm (later) supplies them.
 * Not accepted on PATCH — provenance is immutable after create.
 */
export const importTransactionProvenanceSchema = z.object({
  importBatchId: z.string().uuid().optional(),
  /** Bank memo retained when the reviewed description differs. */
  rawDescription: z.string().min(1).nullable().optional(),
  /** Immutable bank reference — unique among active rows on the account. */
  externalId: z.string().min(1).nullable().optional(),
});

/**
 * Base fields shared by all 6 transaction types (no import provenance).
 * amount: unsigned integer cents (D-18, D-02) — must be positive, no sign encoding
 * date: ISO date string YYYY-MM-DD (D-18) — z.string().date() validates format only (not datetime)
 * notes: optional free-text field (D-21) — replaces merchant/incomeSource free-text
 */
const baseTransactionFieldsSchema = z.object({
  accountId: z.string().uuid(),
  amount: z.number().int().positive(),
  date: z.string().date(),
  description: z.string().min(1, 'Description is required.'),
  notes: z.string().optional(),
  assignees: requiredAssigneesSchema,
  tagIds: z.array(z.string().uuid()).optional(),
});

const baseTransactionSchema = baseTransactionFieldsSchema.merge(
  importTransactionProvenanceSchema
);

const expenseFields = {
  type: z.literal('expense'),
  categoryId: z.string().uuid(),
} as const;

const refundFields = {
  type: z.literal('refund'),
  categoryId: z.string().uuid(),
  refundOf: z.string().uuid().optional(),
} as const;

const incomeFields = {
  type: z.literal('income'),
  incomeType: z.enum(INCOME_TYPE_VALUES),
} as const;

const transferFields = {
  type: z.literal('transfer'),
  counterpartAccountId: z.string().uuid(),
} as const;

const settlementFields = {
  type: z.literal('settlement'),
  counterpartAccountId: z.string().uuid(),
  /** Bill Payment category for list readability — optional, not spend. */
  categoryId: z.string().uuid().optional(),
} as const;

const contributionFields = {
  type: z.literal('contribution'),
  counterpartAccountId: z.string().uuid(),
} as const;

const expenseTransactionSchema = baseTransactionSchema.extend(expenseFields);
const refundTransactionSchema = baseTransactionSchema.extend(refundFields);
const incomeTransactionSchema = baseTransactionSchema.extend(incomeFields);
const transferTransactionSchema = baseTransactionSchema.extend(transferFields);
const settlementTransactionSchema =
  baseTransactionSchema.extend(settlementFields);
const contributionTransactionSchema =
  baseTransactionSchema.extend(contributionFields);

export const createTransactionSchema = z.discriminatedUnion('type', [
  expenseTransactionSchema,
  refundTransactionSchema,
  incomeTransactionSchema,
  transferTransactionSchema,
  settlementTransactionSchema,
  contributionTransactionSchema,
]);
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type TransactionAssigneeInput = z.infer<typeof assigneeSchema>;

type ProvenanceKey = keyof z.infer<typeof importTransactionProvenanceSchema>;

/** PATCH variants reuse the same type fields without import provenance. */
const patchExpenseTransactionSchema =
  baseTransactionFieldsSchema.extend(expenseFields);
const patchRefundTransactionSchema =
  baseTransactionFieldsSchema.extend(refundFields);
const patchIncomeTransactionSchema =
  baseTransactionFieldsSchema.extend(incomeFields);
const patchTransferTransactionSchema =
  baseTransactionFieldsSchema.extend(transferFields);
const patchSettlementTransactionSchema =
  baseTransactionFieldsSchema.extend(settlementFields);
const patchContributionTransactionSchema =
  baseTransactionFieldsSchema.extend(contributionFields);

/** Service-layer PATCH: create shape minus provenance; assignees optional. */
export type UpdateTransactionServiceInput =
  CreateTransactionInput extends infer U
    ? U extends { assignees: infer A }
      ? Omit<U, 'assignees' | ProvenanceKey> & { assignees?: A }
      : Omit<U, ProvenanceKey>
    : never;

/** Reject explicit `assignees: []` — cannot clear splits via empty array. */
const rejectEmptyAssigneesArray = (
  data: { assignees?: unknown[] },
  ctx: z.RefinementCtx
) => {
  if (data.assignees !== undefined && data.assignees.length === 0) {
    ctx.addIssue({
      code: 'custom',
      message: 'When assignees are included, at least one row is required.',
      path: ['assignees'],
    });
  }
};

/** PATCH body: full discriminated union without provenance (D-08) plus empty-assignee guard. */
export const patchTransactionSchema = z
  .discriminatedUnion('type', [
    patchExpenseTransactionSchema,
    patchRefundTransactionSchema,
    patchIncomeTransactionSchema,
    patchTransferTransactionSchema,
    patchSettlementTransactionSchema,
    patchContributionTransactionSchema,
  ])
  .superRefine(rejectEmptyAssigneesArray);

// ---------------------------------------------------------------------------
// List query (GET /api/transactions)
// ---------------------------------------------------------------------------

/**
 * Comma-separated query values as a distinct, trimmed list. An all-empty
 * value reads as `undefined` (no filter).
 */
const splitCommaSeparated = (value: string): string[] | undefined => {
  const values = [
    ...new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    ),
  ];
  return values.length > 0 ? values : undefined;
};

const commaSeparatedStringListSchema = z
  .string()
  .transform(splitCommaSeparated)
  .pipe(z.array(z.string()).optional());

/** Unknown entries reject the request, via the enum pipe target. */
const transactionTypeListQuerySchema = z
  .string()
  .transform(splitCommaSeparated)
  .pipe(z.array(z.enum(TRANSACTION_TYPE_VALUES)).optional());

/** Absent or non-numeric page reads as the first page; fractional pages floor. */
const pageQuerySchema = z.coerce
  .number()
  .catch(1)
  .transform((value) =>
    Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1
  )
  .default(1);

/** Absent or non-numeric limit reads as 50; numeric limits clamp to 1–200. */
const limitQuerySchema = z.coerce
  .number()
  .catch(50)
  .transform((value) =>
    Number.isFinite(value) ? Math.min(200, Math.max(1, Math.floor(value))) : 50
  )
  .default(50);

/**
 * `GET /api/transactions` query string. Paging, sort, and order keep their
 * historical defaults and fallbacks; filter values that have no fallback
 * (transaction type, date operator, import link) reject the request.
 * The output is the list-params shape the API service consumes.
 */
export const transactionListQuerySchema = z
  .object({
    page: pageQuerySchema,
    limit: limitQuerySchema,
    sort: z.enum(TRANSACTION_SORT_FIELDS).catch('date').default('date'),
    order: z.enum(SORT_ORDERS).catch('desc').default('desc'),
    type: transactionTypeListQuerySchema.optional(),
    accountId: commaSeparatedStringListSchema.optional(),
    dateFrom: z.iso.date().optional(),
    dateTo: z.iso.date().optional(),
    categoryId: commaSeparatedStringListSchema.optional(),
    assigneeId: commaSeparatedStringListSchema.optional(),
    tagIds: commaSeparatedStringListSchema.optional(),
    search: z
      .string()
      .transform((value) => value.trim() || undefined)
      .optional(),
    dateRange_op: z.enum(DATE_RANGE_OPERATORS).optional(),
    importBatchId: z.string().uuid().optional(),
    importOutcome: z.enum(IMPORT_TRANSACTION_LINK_OUTCOME_VALUES).optional(),
  })
  .refine(
    (value) =>
      (value.importBatchId === undefined) ===
      (value.importOutcome === undefined),
    {
      message: 'importBatchId and importOutcome must both be provided.',
      path: ['importBatchId'],
    }
  )
  .transform(
    ({
      type,
      accountId,
      categoryId,
      assigneeId,
      importBatchId,
      importOutcome,
      ...rest
    }) => ({
      ...rest,
      types: type,
      accountIds: accountId,
      categoryIds: categoryId,
      assigneeIds: assigneeId,
      importLink:
        importBatchId !== undefined && importOutcome !== undefined
          ? { batchId: importBatchId, outcome: importOutcome }
          : undefined,
    })
  );

export type TransactionListQuery = z.output<typeof transactionListQuerySchema>;

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** Split row on a listed transaction; `percentage` is a display value from Postgres `numeric(6,3)`. */
export const transactionRowAssigneeSchema = memberIdentitySchema
  .omit({ id: true })
  .extend({
    transactionId: z.string(),
    memberId: z.string(),
    amountCents: z.number().int(),
    percentage: z.number().nullable(),
  });

export type TransactionAssignee = z.infer<typeof transactionRowAssigneeSchema>;

export const transactionRowTagSchema = z.object({
  transactionId: z.string(),
  id: z.string(),
  name: z.string(),
  colour: z.string().nullable(),
});

export type TransactionTag = z.infer<typeof transactionRowTagSchema>;

/** Transaction with its joined category/account/refund facts, splits, and tags (list and detail reads). */
export const transactionRowSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  type: z.enum(TRANSACTION_TYPE_VALUES),
  amount: z.number().int(),
  date: z.iso.date(),
  description: z.string(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  categoryIcon: z.string().nullable(),
  categoryColour: colourTokenSchema.nullable(),
  accountId: z.string(),
  accountName: z.string().nullable(),
  accountType: z.enum(ACCOUNT_TYPE_VALUES).nullable(),
  refundOf: z.string().nullable(),
  incomeType: z.enum(INCOME_TYPE_VALUES).nullable(),
  counterpartAccountId: z.string().nullable(),
  counterpartAccountName: z.string().nullable(),
  rawDescription: z.string().nullable(),
  /** Immutable bank reference from import; not a uuid. */
  externalId: z.string().nullable(),
  notes: z.string().nullable(),
  refundOfId: z.string().nullable(),
  refundOfDate: z.iso.date().nullable(),
  refundOfAmountCents: z.number().int().nullable(),
  importBatchId: z.string().nullable(),
  recurringTemplateId: z.string().nullable(),
  deletedAt: isoTimestampSchema.nullable(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  assignees: z.array(transactionRowAssigneeSchema),
  tags: z.array(transactionRowTagSchema),
});

export type TransactionRow = z.infer<typeof transactionRowSchema>;

/** `GET /api/transactions` body — the page plus paging facts, no nested envelope. */
export const transactionListResponseSchema = z.object({
  data: z.array(transactionRowSchema),
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
});

export type TransactionListResponse = z.infer<
  typeof transactionListResponseSchema
>;
