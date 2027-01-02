import { getLiveAssigneeMemberIds } from '@ploutizo/utils/import-row-readiness';
import { getImportRowReviewBlockers } from '@ploutizo/utils/import-row-status';
import { resolveReviewedImportValues } from '@ploutizo/utils/reviewed-import-values';
import { formatCurrency } from '@ploutizo/utils';
import type {
  ImportBatchStatus,
  ImportDraftRow,
  ImportRowReviewBlocker,
} from '@ploutizo/types';
import type {
  ImportMatchCandidate,
  ImportMatchEvaluation,
} from '@ploutizo/utils';
import type {
  ImportDraft,
  ImportDraftSummary,
  OrgMember,
} from '@ploutizo/validators';
import { formatTransactionDate } from '@/components/transactions/transactionRowDisplay';

type ImportRowMissingBlocker = Exclude<
  ImportRowReviewBlocker,
  'settlement' | 'refund_link' | 'match'
>;

const IMPORT_ROW_MISSING_BLOCKER_LABELS: Record<
  ImportRowMissingBlocker,
  string
> = {
  date: 'date',
  amount: 'amount',
  description: 'description',
  type: 'type',
  category: 'category',
  assignee: 'assignee',
};

export const getImportRowLabel = (row: ImportDraftRow): string =>
  resolveReviewedImportValues(row).description ??
  row.sourceDescription?.trim() ??
  'import row';

const IMPORT_BATCH_STATUS_LABELS: Record<ImportBatchStatus, string> = {
  draft: 'Draft',
  completed: 'Completed',
  discarded: 'Discarded',
};

export const formatImportBatchStatusLabel = (
  status: ImportBatchStatus
): string => IMPORT_BATCH_STATUS_LABELS[status];

export const formatImportHistoryTimestamp = (
  iso: string,
  timeZone: string
): string =>
  new Date(iso).toLocaleString('en-CA', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });

export const formatImportCompletedCounts = (item: {
  createdCount: number;
  matchedCount: number;
  skippedCount: number;
  invalidCount: number;
}): string =>
  `Created ${item.createdCount} · Matched ${item.matchedCount} · Skipped ${item.skippedCount} · Invalid ${item.invalidCount}`;

export const importBatchStatusVariant = (
  status: ImportBatchStatus
): 'destructive' | 'secondary' | 'default' | 'outline' | undefined =>
  status === 'completed' ? 'outline' : 'secondary';

export const resolveImportRowOriginalDescription = (
  row: ImportDraftRow
): string | null => {
  const original = row.sourceDescription ?? row.parsedDescription;
  const trimmed = original?.trim();
  return trimmed ? trimmed : null;
};

export const formatImportMatchCopy = (explanation: string): string =>
  `${explanation} Leave unselected to skip, or select to record as matched.`;

/** Names one recorded transaction, so several offers can be told apart. */
export const formatImportMatchTarget = (
  match: Pick<ImportMatchCandidate, 'description' | 'date' | 'amount'>
): string =>
  `${match.description}, ${formatTransactionDate(match.date)}, ${formatCurrency(match.amount)}`;

const formatNeedsReviewTooltip = (
  blockers: ImportRowReviewBlocker[]
): string => {
  if (blockers.length === 0) return 'Needs review';

  const requiresSettlement = blockers.includes('settlement');
  const requiresRefundLink = blockers.includes('refund_link');
  const requiresMatch = blockers.includes('match');
  const missingLabels = blockers
    .filter(
      (blocker): blocker is ImportRowMissingBlocker =>
        blocker !== 'settlement' &&
        blocker !== 'refund_link' &&
        blocker !== 'match'
    )
    .map((blocker) => IMPORT_ROW_MISSING_BLOCKER_LABELS[blocker]);

  const parts: string[] = [];
  if (requiresSettlement) parts.push('paid from account required');
  if (requiresRefundLink) parts.push('refund link needs review');
  if (requiresMatch) parts.push('match needs review');
  if (missingLabels.length > 0) {
    parts.push(`missing ${missingLabels.join(', ')}`);
  }
  return `Needs review: ${parts.join('; ')}`;
};

export const getImportRowStatusTooltip = (
  row: ImportDraftRow,
  /** Prefer draft-evaluator blockers so refund_link issues surface in tooltips. */
  blockers?: ImportRowReviewBlocker[],
  match?: ImportMatchEvaluation | null
): string => {
  switch (row.status) {
    case 'ready':
      if (match?.acceptedMatch) {
        return 'Accepted as a match; this row will not create a new transaction.';
      }
      if (match?.autoCandidate) {
        return formatImportMatchCopy(match.autoCandidate.explanation);
      }
      return 'Ready to import';
    case 'needs_review':
      return formatNeedsReviewTooltip(
        blockers ?? getImportRowReviewBlockers(row)
      );
    case 'invalid':
      return row.invalidReason ?? 'Invalid row';
    default:
      return row.status;
  }
};

export const shouldDefaultExpandImportRow = (row: ImportDraftRow): boolean => {
  if (row.reviewNotes?.trim()) return true;
  if (row.reviewTagIds.length > 0) return true;
  if (row.invalidReason) return true;
  if (row.status === 'needs_review' || row.status === 'invalid') return true;
  return false;
};

export const resolveImportRowAssigneeMemberIds = (
  row: ImportDraftRow,
  orgMembers: OrgMember[]
): string[] =>
  getLiveAssigneeMemberIds(
    row.reviewAssigneeMemberIds,
    new Set(orgMembers.map((member) => member.id))
  );

export const prioritizeImportRows = <T extends { id: string }>(
  rows: readonly T[],
  priorityRowIds: readonly string[]
): T[] => {
  if (priorityRowIds.length === 0) return [...rows];
  const order = new Map<string, number>();
  for (const id of priorityRowIds) {
    if (!order.has(id)) order.set(id, order.size);
  }
  const prioritized: T[] = [];
  const rest: T[] = [];
  for (const row of rows) {
    if (order.has(row.id)) prioritized.push(row);
    else rest.push(row);
  }
  prioritized.sort(
    (left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0)
  );
  return [...prioritized, ...rest];
};

export const formatImportDraftReviewSubtitle = (
  draft: ImportDraftSummary | ImportDraft
): string => {
  const parts = [draft.fileName?.trim() || 'Untitled CSV'];
  const transactionLabel =
    draft.rowCount === 1 ? '1 transaction' : `${draft.rowCount} transactions`;
  parts.push(transactionLabel);

  if (draft.invalidRowCount > 0) {
    const invalidLabel =
      draft.invalidRowCount === 1
        ? '1 invalid'
        : `${draft.invalidRowCount} invalid`;
    parts.push(invalidLabel);
  }

  return parts.join(' · ');
};
