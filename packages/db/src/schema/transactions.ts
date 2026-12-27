/**
 * packages/db/schema/transactions.ts
 *
 * Core financial transaction tables.
 * Single flexible table with nullable type-specific columns.
 * Soft-delete via deleted_at — all active-data queries use partial index.
 */
import { sql } from 'drizzle-orm';
import {
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { incomeTypeEnum, transactionTypeEnum } from './enums';
import { orgMembers, orgs } from './auth';
import { accounts } from './accounts';
import { categories, tags } from './classification';
import { importBatches } from './import-batches';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/**
 * transactions
 * Single table design for all 6 transaction types.
 * Type-specific columns are nullable — only the relevant subset is populated per type.
 * amount is unsigned cents. Direction is encoded in type, never in sign.
 */
export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    orgId: text('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    type: transactionTypeEnum('type').notNull(),
    /** Unsigned integer cents. Direction is implied by type, never by sign. */
    amount: integer('amount').notNull(),
    /** ISO date string YYYY-MM-DD. Stored as Postgres date column for native comparisons. */
    date: date('date').notNull(),
    description: text('description').notNull(),

    // --- expense / refund columns ---
    categoryId: uuid('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    /**
     * Self-referential FK for refund linkage. Optional — unlinked refunds are valid.
     * Uses lazy arrow function to break Drizzle's circular type reference.
     */
    refundOf: uuid('refund_of').references((): AnyPgColumn => transactions.id, {
      onDelete: 'set null',
    }),

    // --- income columns ---
    incomeType: incomeTypeEnum('income_type'),

    // --- shared counterpart (transfer destination, settlement source) ---
    /** Single FK replacing to_account_id (transfer) and settled_account_id (settlement). */
    counterpartAccountId: uuid('counterpart_account_id').references(
      () => accounts.id,
      {
        onDelete: 'set null',
      }
    ),

    /** Original bank/import memo. Copied from former merchant column for imported rows. */
    rawDescription: text('raw_description'),

    /** Free-text notes field. Optional on all types. */
    notes: text('notes'),

    // --- import linkage ---
    /** Nullable import batch. NULL for manually-created transactions. */
    importBatchId: uuid('import_batch_id'),
    /**
     * Bank/statement reference for duplicate detection. Unique only among active
     * rows on the same account so soft-deleted imports may be re-imported.
     */
    externalId: text('external_id'),
    /**
     * Reserved for recurring transaction generation logic (deferred to v2).
     * No FK — recurring templates table does not exist in v1.
     */
    recurringTemplateId: uuid('recurring_template_id'),

    // --- soft-delete ---
    deletedAt: timestamp('deleted_at', { withTimezone: true }),

    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('transactions_org_account_idx').on(t.orgId, t.accountId), // balance/settlement queries
    index('transactions_org_date_idx').on(t.orgId, t.date), // date-range filters
    index('transactions_active_idx')
      .on(t.deletedAt)
      .where(sql`deleted_at IS NULL`), // partial index for all active-data queries
    index('transactions_org_idx').on(t.orgId),
    uniqueIndex('transactions_id_org_id_idx').on(t.id, t.orgId),
    uniqueIndex('transactions_active_account_external_id_idx')
      .on(t.accountId, t.externalId)
      .where(sql`deleted_at IS NULL AND external_id IS NOT NULL`),
    foreignKey({
      columns: [t.importBatchId, t.orgId],
      foreignColumns: [importBatches.id, importBatches.orgId],
    }).onDelete('set null'),
  ]
);

/**
 * transaction_assignees
 * Splits a transaction across household members.
 * amount_cents is the authoritative split share — computed via Largest Remainder Method at write time.
 * percentage is a DISPLAY CACHE ONLY — never use in balance math, returns as string from Drizzle.
 */
export const transactionAssignees = pgTable(
  'transaction_assignees',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => orgMembers.id, { onDelete: 'cascade' }),
    /** Authoritative split share in cents. Use this in all balance computations. */
    amountCents: integer('amount_cents').notNull(),
    /**
     * DISPLAY CACHE ONLY — NEVER use in balance computations.
     * Drizzle returns numeric columns as string — arithmetic on this field will not compile.
     * Computed and stored at write time purely for UI display.
     */
    percentage: numeric('percentage', { precision: 6, scale: 3 }),
  },
  (t) => [
    uniqueIndex('transaction_assignees_tx_member_idx').on(
      t.transactionId,
      t.memberId
    ),
    index('transaction_assignees_tx_idx').on(t.transactionId),
    index('transaction_assignees_member_idx').on(t.memberId), // speeds up "all expense splits for member X" balance queries
  ]
);

/**
 * transaction_tags
 * Join table linking transactions to household tags.
 * Composite primary key — no surrogate UUID needed for a simple join.
 */
export const transactionTags = pgTable(
  'transaction_tags',
  {
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.transactionId, t.tagId] })]
);
