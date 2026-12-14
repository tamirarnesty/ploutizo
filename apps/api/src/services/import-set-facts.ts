import {
  importMatchTargetQueryInput,
  matchDecisionsForSelectedRows,
} from '@ploutizo/utils';
import { legacyOrgDb } from '@ploutizo/db/org';
import type { OrgDb } from '@ploutizo/db/org';
import type { ImportDraftDurableRow } from '@ploutizo/utils';
import type { ImportSetFacts } from '@ploutizo/utils/import-set-verification';
import type { DbClient } from '@ploutizo/db';
import type { MatchTargetFact } from '@ploutizo/types';
import type { ImportDraftVerificationRow } from '@/lib/queries/imports';
import type { AccountWriteReference } from '@/data/accounts';
import { DomainError } from '@/lib/errors';
import {
  fetchAccountWriteReference,
  listAccountWriteReferences,
} from '@/data/accounts';
import { listCategoryIdsInOrg } from '@/data/categories';
import { listOrgMembers } from '@/data/org-members';
import { listTagIdsInOrg } from '@/data/tags';
import {
  listActiveExternalIdOwners,
  listImportMatchTargets,
} from '@/lib/queries/import-match-targets';
import {
  collectRefundTargetTransactionIds,
  listRefundTargetExpensesByIds,
  sumPriorRefundTotalsByTransactionTarget,
} from '@/lib/queries/import-refund-targets';
import { toImportDraftDurableRowFromRecord } from '@/services/import-draft-view';

export interface ImportSetFactsInput {
  orgId: string;
  accountId: string;
  rowCount: number;
  draftRows: readonly ImportDraftVerificationRow[];
  selectedRowIds: ReadonlySet<string>;
}

const loadCounterpartAccounts = async (
  o: OrgDb,
  counterpartIds: readonly string[]
) => {
  const uniqueIds = [...new Set(counterpartIds)];
  const loadedAccounts = await listAccountWriteReferences(o, uniqueIds);
  return new Map<string, AccountWriteReference>(
    loadedAccounts.map((account) => [account.id, account])
  );
};

const selectedExternalIds = (rows: readonly ImportDraftDurableRow[]) =>
  rows.flatMap((row) => {
    if (!row.selectedForImport) return [];
    const externalId = row.externalId?.trim();
    return externalId ? [externalId] : [];
  });

/** Apply the same match decisions the review session makes when rows are selected. */
export const applySelectionMatchDecisionsForImportSet = (
  rows: readonly ImportDraftDurableRow[],
  selectedRowIds: ReadonlySet<string>,
  targetAccountId: string,
  existingTransactions: readonly MatchTargetFact[]
): ImportDraftDurableRow[] => {
  if (selectedRowIds.size === 0) return [...rows];

  const matchPatches = matchDecisionsForSelectedRows(rows, {
    rowIds: [...selectedRowIds],
    selectedForImport: true,
    targetAccountId,
    existingTransactions,
  });

  return rows.map((row) => {
    const nextMatch = matchPatches.get(row.id);
    if (nextMatch === undefined) return row;
    return { ...row, reviewMatchedTransactionId: nextMatch };
  });
};

/** Load durable draft rows plus current external facts for import set verification. */
export const loadImportSetFacts = async (
  exec: DbClient,
  input: ImportSetFactsInput
): Promise<ImportSetFacts> => {
  const { orgId, accountId, draftRows, selectedRowIds } = input;
  const durableRows = draftRows.map((row) =>
    toImportDraftDurableRowFromRecord(row, selectedRowIds.has(row.id))
  );
  const counterpartIds = draftRows.flatMap((row) =>
    row.reviewCounterpartAccountId ? [row.reviewCounterpartAccountId] : []
  );
  const categoryIds = draftRows.flatMap((row) =>
    row.reviewCategoryId ? [row.reviewCategoryId] : []
  );
  const tagIds = draftRows.flatMap((row) => row.reviewTagIds);
  const o = legacyOrgDb(orgId, exec);

  // Match targets load first: selection decisions can synthetically match
  // a refund target row, and the refund-target union must include the
  // resulting matched transaction ids.
  const existingTransactions = await listImportMatchTargets(
    orgId,
    accountId,
    importMatchTargetQueryInput(draftRows),
    exec
  );
  const matchTargets = [...existingTransactions.values()];
  const decidedRows = applySelectionMatchDecisionsForImportSet(
    durableRows,
    selectedRowIds,
    accountId,
    matchTargets
  );
  const refundTargetIds = collectRefundTargetTransactionIds(decidedRows);

  const [
    existingExpenses,
    priorRefundsByTarget,
    members,
    targetAccount,
    counterpartAccounts,
    activeExternalIdOwners,
    validCategoryIds,
    validTagIds,
  ] = await Promise.all([
    listRefundTargetExpensesByIds(orgId, refundTargetIds, exec),
    sumPriorRefundTotalsByTransactionTarget(orgId, refundTargetIds, exec),
    listOrgMembers(o),
    fetchAccountWriteReference(o, accountId),
    loadCounterpartAccounts(o, counterpartIds),
    listActiveExternalIdOwners(
      orgId,
      accountId,
      selectedExternalIds(decidedRows),
      exec
    ),
    listCategoryIdsInOrg(o, categoryIds),
    listTagIdsInOrg(o, tagIds),
  ]);

  if (!targetAccount) {
    throw new DomainError(500, 'Import target account is not writable.');
  }

  return {
    rowCount: input.rowCount,
    targetAccount,
    counterpartAccounts,
    validAssigneeMemberIds: new Set(members.map((member) => member.id)),
    validCategoryIds,
    validTagIds,
    existingTransactions: matchTargets,
    existingExpenses,
    priorRefundsByTarget,
    activeExternalIdOwners,
    rows: decidedRows,
  };
};
