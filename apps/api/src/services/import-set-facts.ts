import {
  evaluateImportMatches,
  importMatchTargetQueryInput,
  withAcceptedImportMatches,
} from '@ploutizo/utils';
import type { OrgDb } from '@ploutizo/db/org';
import type { ImportDraftDurableRow } from '@ploutizo/types';
import type { ImportSetFacts } from '@ploutizo/utils/import-set-verification';
import type { ImportDraftVerificationRow } from '@/data/imports';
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
} from '@/data/import-match-targets';
import {
  collectRefundTargetTransactionIds,
  listRefundTargetExpensesByIds,
  sumPriorRefundTotalsByTransactionTarget,
} from '@/data/import-refund-targets';
import { toImportDraftDurableRowFromRecord } from '@/services/import-draft-view';

export interface ImportSetFactsInput {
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

/** Load durable draft rows plus current external facts for import set verification. */
export const loadImportSetFacts = async (
  o: OrgDb,
  input: ImportSetFactsInput
): Promise<ImportSetFacts> => {
  const { accountId, draftRows, selectedRowIds } = input;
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

  // Match targets load first: a refund can point at a row that matches a
  // recorded expense, and that expense must be among the refund targets.
  const existingTransactions = await listImportMatchTargets(
    o,
    accountId,
    importMatchTargetQueryInput(draftRows)
  );
  const matchTargets = [...existingTransactions.values()];
  const refundTargetIds = collectRefundTargetTransactionIds(
    withAcceptedImportMatches(
      durableRows,
      evaluateImportMatches(durableRows, {
        targetAccountId: accountId,
        existingTransactions: matchTargets,
      })
    )
  );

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
    listRefundTargetExpensesByIds(o, refundTargetIds),
    sumPriorRefundTotalsByTransactionTarget(o, refundTargetIds),
    listOrgMembers(o),
    fetchAccountWriteReference(o, accountId),
    loadCounterpartAccounts(o, counterpartIds),
    listActiveExternalIdOwners(o, accountId, selectedExternalIds(durableRows)),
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
    rows: durableRows,
  };
};
