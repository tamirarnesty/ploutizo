import { openOrgDb } from '@ploutizo/db/org';
import { importTransactionLinks } from '@ploutizo/db/schema';
import type { OrgDb } from '@ploutizo/db/org';
import type { ImportTransactionLinkOutcome } from '@ploutizo/types';

export type ImportTransactionLinkInsert = {
  batchId: string;
  batchRowId: string;
  transactionId: string;
  outcome: ImportTransactionLinkOutcome;
};

export const insertImportTransactionLinks = async (
  o: OrgDb,
  values: readonly ImportTransactionLinkInsert[]
) => {
  const { exec, orgId } = openOrgDb(o);
  if (values.length === 0) return [];
  return exec
    .insert(importTransactionLinks)
    .values(values.map((link) => ({ ...link, orgId })))
    .returning();
};
