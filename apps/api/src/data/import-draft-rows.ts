import { sql } from 'drizzle-orm';
import { openOrgDb } from '@ploutizo/db/org';
import type { OrgDb } from '@ploutizo/db/org';
import type { UpdateImportDraftRowInput } from '@ploutizo/validators';

/**
 * Patch application for import draft rows: one statement validates touched
 * references as joins, applies a guarded no-op-eliding UPDATE, and returns
 * per-row contexts plus deltas for written rows. Refund facts are read by
 * the existing loader inside the same transaction (see services/imports.ts).
 */

type PatchableField = keyof UpdateImportDraftRowInput;

interface PatchFieldSpec {
  field: PatchableField;
  column: string;
  extract: string;
}

const PATCH_FIELDS: readonly PatchFieldSpec[] = [
  {
    field: 'reviewDate',
    column: 'review_date',
    extract: `NULLIF(e->>'reviewDate', '')::date`,
  },
  {
    field: 'reviewAmount',
    column: 'review_amount',
    extract: `NULLIF(e->>'reviewAmount', '')::integer`,
  },
  {
    field: 'reviewType',
    column: 'review_type',
    extract: `NULLIF(e->>'reviewType', '')::"public"."transaction_type"`,
  },
  {
    field: 'reviewDescription',
    column: 'review_description',
    extract: `e->>'reviewDescription'`,
  },
  {
    field: 'reviewCategoryId',
    column: 'review_category_id',
    extract: `NULLIF(e->>'reviewCategoryId', '')::uuid`,
  },
  {
    field: 'reviewAssigneeMemberIds',
    column: 'review_assignee_member_ids',
    extract: `e->'reviewAssigneeMemberIds'`,
  },
  {
    field: 'reviewCounterpartAccountId',
    column: 'review_counterpart_account_id',
    extract: `NULLIF(e->>'reviewCounterpartAccountId', '')::uuid`,
  },
  {
    field: 'reviewRefundOf',
    column: 'review_refund_of',
    extract: `NULLIF(e->>'reviewRefundOf', '')::uuid`,
  },
  {
    field: 'reviewRefundOfBatchRowId',
    column: 'review_refund_of_batch_row_id',
    extract: `NULLIF(e->>'reviewRefundOfBatchRowId', '')::uuid`,
  },
  {
    field: 'reviewRefundLinkHint',
    column: 'review_refund_link_hint',
    extract: `e->>'reviewRefundLinkHint'`,
  },
  {
    field: 'reviewMatchedTransactionId',
    column: 'review_matched_transaction_id',
    extract: `NULLIF(e->>'reviewMatchedTransactionId', '')::uuid`,
  },
  {
    field: 'reviewMatchDismissed',
    column: 'review_match_dismissed',
    extract: `(e->>'reviewMatchDismissed')::boolean`,
  },
  {
    field: 'reviewNotes',
    column: 'review_notes',
    extract: `e->>'reviewNotes'`,
  },
  {
    field: 'reviewTagIds',
    column: 'review_tag_ids',
    extract: `e->'reviewTagIds'`,
  },
];

const arrayFlagSql = (
  orgId: string,
  hasAlias: string,
  valueAlias: string,
  table: string
) =>
  sql`CASE WHEN NOT ${sql.raw(`p.${hasAlias}`)} OR ${sql.raw(`p.${valueAlias}`)} IS NULL OR ${sql.raw(`p.${valueAlias}`)} = 'null'::jsonb THEN NULL ELSE COALESCE((SELECT bool_and(t.id IS NOT NULL) FROM jsonb_array_elements_text(${sql.raw(`p.${valueAlias}`)}) AS elem(id) LEFT JOIN ${sql.raw(table)} t ON t.id = elem.id::uuid AND t.org_id = ${orgId}), true) END`;

const buildPatchContextSql = (
  orgId: string,
  draftId: string,
  patchJson: string
) => {
  const patchSelects = PATCH_FIELDS.flatMap((spec) => [
    sql.raw(`e ? '${spec.field}' AS has_${spec.column}`),
    sql.raw(`${spec.extract} AS ${spec.column}`),
  ]);

  const setFragments = PATCH_FIELDS.map((spec) =>
    sql.raw(
      `${spec.column} = CASE WHEN p.has_${spec.column} THEN p.${spec.column} ELSE r.${spec.column} END`
    )
  );
  const distinctFragments = PATCH_FIELDS.map((spec) =>
    sql.raw(
      `(p.has_${spec.column} AND p.${spec.column} IS DISTINCT FROM r.${spec.column})`
    )
  );
  const returningColumns = PATCH_FIELDS.map((spec) =>
    sql.raw(`r.${spec.column}`)
  );

  return sql`
    WITH p AS MATERIALIZED (
      SELECT
        (t.ord - 1)::integer AS seq,
        (e->>'id')::uuid AS id,
        ${sql.join(patchSelects, sql.raw(', '))}
      FROM jsonb_array_elements(${patchJson}::jsonb) WITH ORDINALITY AS t(e, ord)
    ),
    ctx AS MATERIALIZED (
      SELECT
        p.seq,
        p.id,
        (b.id IS NOT NULL) AS draft_found,
        b.account_id AS draft_account_id,
        da.type AS draft_account_type,
        da.archived_at AS draft_account_archived_at,
        (r.id IS NOT NULL) AS row_found,
        r.updated_at AS stored_updated_at,
        r.review_type AS stored_review_type,
        r.parsed_type AS parsed_type,
        r.review_counterpart_account_id AS stored_counterpart_id,
        sa.type AS stored_counterpart_type,
        CASE WHEN NOT p.has_review_category_id OR p.review_category_id IS NULL THEN NULL
             ELSE c.id IS NOT NULL END AS category_ok,
        ${arrayFlagSql(orgId, 'has_review_tag_ids', 'review_tag_ids', 'tags')} AS tags_ok,
        ${arrayFlagSql(orgId, 'has_review_assignee_member_ids', 'review_assignee_member_ids', 'org_members')} AS members_ok,
        CASE WHEN NOT p.has_review_counterpart_account_id OR p.review_counterpart_account_id IS NULL THEN NULL
             ELSE a.id IS NOT NULL END AS counterpart_ok,
        a.type AS counterpart_type,
        CASE WHEN NOT p.has_review_refund_of OR p.review_refund_of IS NULL THEN NULL
             ELSE rt.id IS NOT NULL END AS refund_of_ok,
        CASE WHEN NOT p.has_review_matched_transaction_id OR p.review_matched_transaction_id IS NULL THEN NULL
             ELSE m.id IS NOT NULL END AS match_found,
        m.account_id AS match_account_id,
        CASE WHEN NOT p.has_review_refund_of_batch_row_id OR p.review_refund_of_batch_row_id IS NULL THEN NULL
             ELSE br.id IS NOT NULL END AS refund_batch_row_ok,
        (
          (b.id IS NOT NULL)
          AND (r.id IS NOT NULL)
          AND COALESCE(CASE WHEN NOT p.has_review_category_id OR p.review_category_id IS NULL THEN NULL ELSE c.id IS NOT NULL END, true)
          AND COALESCE(${arrayFlagSql(orgId, 'has_review_tag_ids', 'review_tag_ids', 'tags')}, true)
          AND COALESCE(${arrayFlagSql(orgId, 'has_review_assignee_member_ids', 'review_assignee_member_ids', 'org_members')}, true)
          AND COALESCE(CASE WHEN NOT p.has_review_counterpart_account_id OR p.review_counterpart_account_id IS NULL THEN NULL ELSE a.id IS NOT NULL END, true)
          AND COALESCE(CASE WHEN NOT p.has_review_refund_of OR p.review_refund_of IS NULL THEN NULL ELSE rt.id IS NOT NULL END, true)
          AND COALESCE(CASE WHEN NOT p.has_review_matched_transaction_id OR p.review_matched_transaction_id IS NULL THEN NULL ELSE m.id IS NOT NULL END, true)
          AND COALESCE(CASE WHEN NOT p.has_review_refund_of_batch_row_id OR p.review_refund_of_batch_row_id IS NULL THEN NULL ELSE br.id IS NOT NULL END, true)
        ) AS all_ok
      FROM p
      LEFT JOIN import_batches b
        ON b.id = ${draftId} AND b.org_id = ${orgId} AND b.status = 'draft'
      LEFT JOIN import_batch_rows r
        ON r.id = p.id AND r.org_id = ${orgId} AND r.batch_id = ${draftId}
      LEFT JOIN categories c
        ON c.id = p.review_category_id AND c.org_id = ${orgId}
      LEFT JOIN accounts a
        ON a.id = p.review_counterpart_account_id AND a.org_id = ${orgId} AND a.archived_at IS NULL
      LEFT JOIN accounts da
        ON da.id = b.account_id AND da.org_id = ${orgId}
      LEFT JOIN accounts sa
        ON sa.id = r.review_counterpart_account_id AND sa.org_id = ${orgId} AND sa.archived_at IS NULL
      LEFT JOIN transactions rt
        ON rt.id = p.review_refund_of AND rt.org_id = ${orgId}
      LEFT JOIN transactions m
        ON m.id = p.review_matched_transaction_id AND m.org_id = ${orgId}
      LEFT JOIN import_batch_rows br
        ON br.id = p.review_refund_of_batch_row_id AND br.org_id = ${orgId} AND br.batch_id = ${draftId}
    ),
    upd AS (
      UPDATE import_batch_rows r
      SET ${sql.join(setFragments, sql.raw(', '))},
          updated_at = now()
      FROM p
      WHERE r.id = p.id
        AND r.org_id = ${orgId}
        AND r.batch_id = ${draftId}
        AND NOT EXISTS (SELECT 1 FROM ctx WHERE NOT ctx.all_ok)
        AND (${sql.join(distinctFragments, sql.raw(' OR '))})
      RETURNING r.id, r.updated_at, ${sql.join(returningColumns, sql.raw(', '))}
    )
    SELECT
      ctx.seq AS seq,
      ctx.id AS id,
      ctx.draft_found AS "draftFound",
      ctx.draft_account_id AS "draftAccountId",
      ctx.draft_account_type AS "draftAccountType",
      ctx.draft_account_archived_at AS "draftAccountArchivedAt",
      ctx.row_found AS "rowFound",
      ctx.stored_updated_at AS "storedUpdatedAt",
      ctx.stored_review_type AS "storedReviewType",
      ctx.parsed_type AS "parsedType",
      ctx.stored_counterpart_id AS "storedCounterpartId",
      ctx.stored_counterpart_type AS "storedCounterpartType",
      ctx.category_ok AS "categoryOk",
      ctx.tags_ok AS "tagsOk",
      ctx.members_ok AS "membersOk",
      ctx.counterpart_ok AS "counterpartOk",
      ctx.counterpart_type AS "counterpartType",
      ctx.refund_of_ok AS "refundOfOk",
      ctx.match_found AS "matchFound",
      ctx.match_account_id AS "matchAccountId",
      ctx.refund_batch_row_ok AS "refundBatchRowOk",
      p.has_review_type AS "patchHasReviewType",
      p.review_type AS "patchReviewType",
      p.has_review_counterpart_account_id AS "patchHasCounterpart",
      p.review_counterpart_account_id AS "patchCounterpartId",
      upd.id AS "deltaId",
      upd.updated_at AS "deltaUpdatedAt",
      ${sql.join(
        PATCH_FIELDS.map((spec) =>
          sql.raw(`upd.${spec.column} AS "delta_${spec.column}"`)
        ),
        sql.raw(', ')
      )}
    FROM ctx
    JOIN p ON p.seq = ctx.seq
    LEFT JOIN upd ON upd.id = ctx.id
    ORDER BY ctx.seq
  `;
};

/** Advisory transaction lock shared by batch PATCH, Continue, and Finalize. */
export const lockImportDraftBatch = async (
  o: OrgDb,
  draftId: string
): Promise<void> => {
  const { exec, orgId } = openOrgDb(o);
  await exec.execute(
    sql`select pg_advisory_xact_lock(abs(hashtext(${`import-draft:${orgId}:${draftId}`})::bigint))`
  );
};

export interface PatchRowContext {
  seq: number;
  id: string;
  draftFound: boolean;
  draftAccountId: string | null;
  draftAccountType: string | null;
  draftAccountArchivedAt: Date | null;
  rowFound: boolean;
  storedUpdatedAt: Date;
  categoryOk: boolean | null;
  tagsOk: boolean | null;
  membersOk: boolean | null;
  counterpartOk: boolean | null;
  refundOfOk: boolean | null;
  matchFound: boolean | null;
  matchAccountId: string | null;
  refundBatchRowOk: boolean | null;
  storedReviewType: string | null;
  parsedType: string | null;
  patchHasReviewType: boolean;
  patchReviewType: string | null;
  storedCounterpartId: string | null;
  storedCounterpartType: string | null;
  patchHasCounterpart: boolean;
  patchCounterpartId: string | null;
  counterpartType: string | null;
}

export interface PatchRowDelta {
  id: string;
  updatedAt: Date;
  values: Partial<Record<PatchableField, unknown>>;
}

export interface ApplyPatchesOutcome {
  contexts: PatchRowContext[];
  deltas: PatchRowDelta[];
}

interface PatchStatementRow {
  seq: number;
  id: string;
  draftFound: boolean;
  draftAccountId: string | null;
  draftAccountType: string | null;
  draftAccountArchivedAt: Date | null;
  rowFound: boolean;
  storedUpdatedAt: Date;
  storedReviewType: string | null;
  parsedType: string | null;
  storedCounterpartId: string | null;
  storedCounterpartType: string | null;
  categoryOk: boolean | null;
  tagsOk: boolean | null;
  membersOk: boolean | null;
  counterpartOk: boolean | null;
  counterpartType: string | null;
  refundOfOk: boolean | null;
  matchFound: boolean | null;
  matchAccountId: string | null;
  refundBatchRowOk: boolean | null;
  patchHasReviewType: boolean;
  patchReviewType: string | null;
  patchHasCounterpart: boolean;
  patchCounterpartId: string | null;
  deltaId: string | null;
  deltaUpdatedAt: Date | null;
  [deltaColumn: string]: unknown;
}

const toDateOnlyString = (value: unknown): string | null => {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
};

/**
 * Validates touched references and applies patches in one statement.
 * Caller holds the draft lock; on any bad flag nothing was written and the
 * caller maps contexts to errors (see firstPatchError in services).
 */
export const applyImportDraftRowPatches = async (
  o: OrgDb,
  draftId: string,
  patches: readonly { id: string; patch: UpdateImportDraftRowInput }[]
): Promise<ApplyPatchesOutcome> => {
  const { exec, orgId } = openOrgDb(o);
  const patchJson = JSON.stringify(
    patches.map(({ id, patch }) => ({ id, ...patch }))
  );
  const result: unknown = await exec.execute(
    buildPatchContextSql(orgId, draftId, patchJson)
  );
  const rows = (
    Array.isArray(result)
      ? result
      : (result as { rows: PatchStatementRow[] }).rows
  ) as PatchStatementRow[];

  const contexts: PatchRowContext[] = rows.map((row) => ({
    seq: row.seq,
    id: row.id,
    draftFound: row.draftFound,
    draftAccountId: row.draftAccountId,
    draftAccountType: row.draftAccountType,
    draftAccountArchivedAt: row.draftAccountArchivedAt,
    rowFound: row.rowFound,
    storedUpdatedAt: row.storedUpdatedAt,
    categoryOk: row.categoryOk,
    tagsOk: row.tagsOk,
    membersOk: row.membersOk,
    counterpartOk: row.counterpartOk,
    refundOfOk: row.refundOfOk,
    matchFound: row.matchFound,
    matchAccountId: row.matchAccountId,
    refundBatchRowOk: row.refundBatchRowOk,
    storedReviewType: row.storedReviewType,
    parsedType: row.parsedType,
    patchHasReviewType: row.patchHasReviewType,
    patchReviewType: row.patchReviewType,
    storedCounterpartId: row.storedCounterpartId,
    storedCounterpartType: row.storedCounterpartType,
    patchHasCounterpart: row.patchHasCounterpart,
    patchCounterpartId: row.patchCounterpartId,
    counterpartType: row.counterpartType,
  }));

  const deltas: PatchRowDelta[] = [];
  for (const row of rows) {
    if (row.deltaId == null || row.deltaUpdatedAt == null) continue;
    const values: Partial<Record<PatchableField, unknown>> = {};
    for (const spec of PATCH_FIELDS) {
      const raw = row[`delta_${spec.column}`];
      values[spec.field] =
        spec.field === 'reviewDate' ? toDateOnlyString(raw) : raw;
    }
    deltas.push({ id: row.id, updatedAt: row.deltaUpdatedAt, values });
  }

  return { contexts, deltas };
};
