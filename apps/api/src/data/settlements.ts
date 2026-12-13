import { openOrgDb } from '@ploutizo/db/org';
import {
  accounts,
  orgMembers,
  transactionAssignees,
  transactions,
  users,
} from '@ploutizo/db/schema';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { SETTLEMENT_QUALIFYING_TRANSACTION_TYPE_VALUES } from '@ploutizo/types';
import type { DbClient } from '@ploutizo/db';
import type { OrgDb, OrgTx } from '@ploutizo/db/org';
import type { SQL } from 'drizzle-orm';
import {
  accountsForOrg,
  orgMembersForOrg,
  transactionsForOrg,
} from '@/data/scope';
import {
  aggregateSettlementLedger,
  settlementLedgerPairKey,
} from '@/lib/settlements/aggregateSettlementLedger';

const signedAssigneeAmountSql = sql<number>`(CASE
  WHEN ${transactions.type} = 'expense' THEN ${transactionAssignees.amountCents}
  WHEN ${transactions.type} = 'refund' THEN -${transactionAssignees.amountCents}
  WHEN ${transactions.type} = 'settlement' THEN -${transactionAssignees.amountCents}
  ELSE 0
END)::int`;

const signedTransactionAmountSql = sql<number>`(CASE
  WHEN ${transactions.type} = 'expense' THEN ${transactions.amount}
  WHEN ${transactions.type} = 'refund' THEN -${transactions.amount}
  WHEN ${transactions.type} = 'settlement' THEN -${transactions.amount}
  ELSE 0
END)::int`;

/** Settlement balance aggregates: active tx + active credit_card account + qualifying types. */
const settlementQualifying = (orgId: string): SQL =>
  and(
    ...transactionsForOrg(orgId),
    ...accountsForOrg(orgId),
    isNull(transactions.deletedAt),
    isNull(accounts.archivedAt),
    inArray(transactions.type, SETTLEMENT_QUALIFYING_TRANSACTION_TYPE_VALUES),
    eq(accounts.type, 'credit_card')
  )!;

/** Per-org assignee counts for settlement classification (no global scan). */
const settlementAssigneeCounts = (exec: DbClient, orgId: string) =>
  exec
    .select({
      transactionId: transactionAssignees.transactionId,
      assigneeCount: sql<number>`COUNT(*)::int`.as('assignee_count'),
    })
    .from(transactionAssignees)
    .innerJoin(
      transactions,
      eq(transactions.id, transactionAssignees.transactionId)
    )
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(settlementQualifying(orgId))
    .groupBy(transactionAssignees.transactionId)
    .as('assignee_counts');

const fetchSettlementScanRows = async (o: OrgDb | OrgTx) => {
  const { exec, orgId } = openOrgDb(o);
  const assigneeCounts = settlementAssigneeCounts(exec, orgId);

  return exec
    .select({
      accountId: accounts.id,
      transactionId: transactions.id,
      memberId: orgMembers.id,
      assigneeCount: assigneeCounts.assigneeCount,
      signedAssigneeCents: signedAssigneeAmountSql,
      signedTransactionCents: signedTransactionAmountSql,
    })
    .from(accounts)
    .innerJoin(transactions, eq(transactions.accountId, accounts.id))
    .innerJoin(
      assigneeCounts,
      eq(assigneeCounts.transactionId, transactions.id)
    )
    .innerJoin(
      transactionAssignees,
      eq(transactionAssignees.transactionId, transactions.id)
    )
    .innerJoin(orgMembers, eq(orgMembers.id, transactionAssignees.memberId))
    .where(and(settlementQualifying(orgId), ...orgMembersForOrg(orgId)));
};

const settlementCreditCardSelect = {
  accountId: accounts.id,
  accountName: accounts.name,
  accountType: accounts.type,
  institutionId: accounts.institutionId,
  lastFour: accounts.lastFour,
  statementDueDay: accounts.statementDueDay,
};

const fetchSettlementCreditCardAccounts = (o: OrgDb | OrgTx) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select(settlementCreditCardSelect)
    .from(accounts)
    .where(
      and(
        ...accountsForOrg(orgId),
        isNull(accounts.archivedAt),
        eq(accounts.type, 'credit_card')
      )
    );
};

const settlementHouseholdMemberSelect = {
  memberId: orgMembers.id,
  firstName: users.firstName,
  lastName: users.lastName,
  email: users.email,
  imageUrl: users.imageUrl,
};

const fetchSettlementHouseholdMembers = (o: OrgDb | OrgTx) => {
  const { exec, orgId } = openOrgDb(o);
  return exec
    .select(settlementHouseholdMemberSelect)
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(...orgMembersForOrg(orgId)));
};

/**
 * One org-scoped scan over qualifying credit-card transactions × assignees;
 * buckets personal, shared balance, and shared participants via the pure ledger.
 */
const fetchSettlementAggregateParts = async (o: OrgDb | OrgTx) => {
  const scanRows = await fetchSettlementScanRows(o);
  return aggregateSettlementLedger(scanRows);
};

/** Shared participants for one card — used by POST validation. */
export const fetchSettlementSharedParticipantIds = async (
  o: OrgDb | OrgTx,
  accountId: string
): Promise<string[]> => {
  const { exec, orgId } = openOrgDb(o);
  const assigneeCounts = settlementAssigneeCounts(exec, orgId);

  const rows = await exec
    .selectDistinct({
      memberId: orgMembers.id,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .innerJoin(
      assigneeCounts,
      sql`${assigneeCounts.transactionId} = ${transactions.id} AND ${assigneeCounts.assigneeCount} >= 2`
    )
    .innerJoin(
      transactionAssignees,
      eq(transactionAssignees.transactionId, transactions.id)
    )
    .innerJoin(orgMembers, eq(orgMembers.id, transactionAssignees.memberId))
    .where(
      and(
        eq(transactions.accountId, accountId),
        settlementQualifying(orgId),
        ...orgMembersForOrg(orgId)
      )
    );

  return rows.map((r) => r.memberId).sort((a, b) => a.localeCompare(b));
};

/**
 * Settlement balance rows for GET /api/settlements.
 *
 * Credit cards only — settlement is card-centric (see GLOSSARY.md). Returns every
 * (account × household member) pair with personal balances from aggregates (0 when no
 * personal activity). Shared bucket and participant ids are duplicated on each member row.
 */
export const listSettlementBalances = async (o: OrgDb | OrgTx) => {
  const [
    { personalByPair, sharedByAccount, participantsByAccount },
    creditCardAccounts,
    householdMembers,
  ] = await Promise.all([
    fetchSettlementAggregateParts(o),
    fetchSettlementCreditCardAccounts(o),
    fetchSettlementHouseholdMembers(o),
  ]);

  const creditCardRows = [];
  for (const cc of creditCardAccounts) {
    const sharedBalanceCents = sharedByAccount.get(cc.accountId) ?? 0;
    const sharedParticipantIds = participantsByAccount.get(cc.accountId) ?? [];
    for (const m of householdMembers) {
      const key = settlementLedgerPairKey(cc.accountId, m.memberId);
      creditCardRows.push({
        ...cc,
        ...m,
        personalBalanceCents: personalByPair.get(key) ?? 0,
        sharedBalanceCents,
        sharedParticipantIds,
      });
    }
  }

  return creditCardRows;
};

export type SettlementBalanceRow = Awaited<
  ReturnType<typeof listSettlementBalances>
>[number];
