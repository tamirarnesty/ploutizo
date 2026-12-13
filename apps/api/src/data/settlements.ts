import { openOrgDb } from '@ploutizo/db/org';
import {
  accounts,
  orgMembers,
  transactionAssignees,
  transactions,
  users,
} from '@ploutizo/db/schema';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { SETTLEMENT_QUALIFYING_TRANSACTION_TYPE_VALUES } from '@ploutizo/types';
import type { DbClient } from '@ploutizo/db';
import type { OrgDb, OrgTx } from '@ploutizo/db/org';
import type { SQL } from 'drizzle-orm';
import { activeAccounts, orgMembersForOrg } from '@/data/scope';
import { activeTransactions } from '@/data/transactions';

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
END)::int`.as('signed_transaction_cents');

/** Settlement balance aggregates: active tx + active credit_card account + qualifying types. */
const settlementQualifying = (orgId: string): SQL =>
  and(
    ...activeTransactions(orgId),
    ...activeAccounts(orgId),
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

/** Lookup key for one member's personal balance on one card. */
const settlementLedgerPairKey = (accountId: string, memberId: string): string =>
  `${accountId}:${memberId}`;

/** Personal balances: assignee count 1 transactions summed per account × member. */
const fetchPersonalBalances = async (exec: DbClient, orgId: string) => {
  const assigneeCounts = settlementAssigneeCounts(exec, orgId);

  const rows = await exec
    .select({
      accountId: accounts.id,
      memberId: orgMembers.id,
      // ::bigint + mapWith(Number): aggregate cents exceed int4 (dashboard.ts pattern).
      signedCents: sql<number>`SUM(${signedAssigneeAmountSql})::bigint`.mapWith(
        Number
      ),
    })
    .from(accounts)
    .innerJoin(transactions, eq(transactions.accountId, accounts.id))
    .innerJoin(
      assigneeCounts,
      sql`${assigneeCounts.transactionId} = ${transactions.id} AND ${assigneeCounts.assigneeCount} = 1`
    )
    .innerJoin(
      transactionAssignees,
      eq(transactionAssignees.transactionId, transactions.id)
    )
    .innerJoin(orgMembers, eq(orgMembers.id, transactionAssignees.memberId))
    .where(and(settlementQualifying(orgId), ...orgMembersForOrg(orgId)))
    .groupBy(accounts.id, orgMembers.id);

  return new Map(
    rows.map((r) => [
      settlementLedgerPairKey(r.accountId, r.memberId),
      r.signedCents,
    ])
  );
};

/** Shared balances: each shared (assignee count >= 2) transaction counted once per card. */
const fetchSharedBalances = async (exec: DbClient, orgId: string) => {
  const assigneeCounts = settlementAssigneeCounts(exec, orgId);

  const sharedTx = exec
    .selectDistinct({
      accountId: sql<string>`${accounts.id}`.as('account_id'),
      transactionId: sql<string>`${transactions.id}`.as('transaction_id'),
      signedTransactionCents: signedTransactionAmountSql,
    })
    .from(accounts)
    .innerJoin(transactions, eq(transactions.accountId, accounts.id))
    .innerJoin(
      assigneeCounts,
      sql`${assigneeCounts.transactionId} = ${transactions.id} AND ${assigneeCounts.assigneeCount} >= 2`
    )
    .innerJoin(
      transactionAssignees,
      eq(transactionAssignees.transactionId, transactions.id)
    )
    .innerJoin(orgMembers, eq(orgMembers.id, transactionAssignees.memberId))
    .where(and(settlementQualifying(orgId), ...orgMembersForOrg(orgId)))
    .as('shared_txs');

  const rows = await exec
    .select({
      accountId: sharedTx.accountId,
      totalCents:
        sql<number>`SUM(${sharedTx.signedTransactionCents})::bigint`.mapWith(
          Number
        ),
    })
    .from(sharedTx)
    .groupBy(sharedTx.accountId);

  return new Map(rows.map((r) => [r.accountId, r.totalCents]));
};

/** Shared participants per card: distinct org members assigned to shared transactions. */
const fetchSharedParticipants = async (exec: DbClient, orgId: string) => {
  const assigneeCounts = settlementAssigneeCounts(exec, orgId);

  const rows = await exec
    .selectDistinct({
      accountId: accounts.id,
      memberId: orgMembers.id,
    })
    .from(accounts)
    .innerJoin(transactions, eq(transactions.accountId, accounts.id))
    .innerJoin(
      assigneeCounts,
      sql`${assigneeCounts.transactionId} = ${transactions.id} AND ${assigneeCounts.assigneeCount} >= 2`
    )
    .innerJoin(
      transactionAssignees,
      eq(transactionAssignees.transactionId, transactions.id)
    )
    .innerJoin(orgMembers, eq(orgMembers.id, transactionAssignees.memberId))
    .where(and(settlementQualifying(orgId), ...orgMembersForOrg(orgId)));

  const participantsByAccount = new Map<string, string[]>();
  for (const r of rows) {
    const ids = participantsByAccount.get(r.accountId) ?? [];
    ids.push(r.memberId);
    participantsByAccount.set(r.accountId, ids);
  }
  for (const ids of participantsByAccount.values()) {
    ids.sort((a, b) => a.localeCompare(b));
  }
  return participantsByAccount;
};

/**
 * Settlement buckets aggregated in SQL: personal balances (assignee count 1),
 * shared balances (count >= 2, transaction counted once), shared participants.
 */
export const fetchSettlementAggregateParts = async (o: OrgDb | OrgTx) => {
  const { exec, orgId } = openOrgDb(o);
  const personalByPair = await fetchPersonalBalances(exec, orgId);
  const sharedByAccount = await fetchSharedBalances(exec, orgId);
  const participantsByAccount = await fetchSharedParticipants(exec, orgId);
  return { personalByPair, sharedByAccount, participantsByAccount };
};

const settlementCreditCardSelect = {
  accountId: accounts.id,
  accountName: accounts.name,
  accountType: accounts.type,
  institutionId: accounts.institutionId,
  lastFour: accounts.lastFour,
  statementDueDay: accounts.statementDueDay,
};

const fetchSettlementCreditCardAccounts = (exec: DbClient, orgId: string) =>
  exec
    .select(settlementCreditCardSelect)
    .from(accounts)
    .where(and(...activeAccounts(orgId), eq(accounts.type, 'credit_card')));

const settlementHouseholdMemberSelect = {
  memberId: orgMembers.id,
  firstName: users.firstName,
  lastName: users.lastName,
  email: users.email,
  imageUrl: users.imageUrl,
};

const fetchSettlementHouseholdMembers = (exec: DbClient, orgId: string) =>
  exec
    .select(settlementHouseholdMemberSelect)
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(...orgMembersForOrg(orgId)));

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
 * Callers wrap in a repeatable-read read-only transaction so every read feeding
 * the response shares one snapshot.
 */
export const listSettlementBalances = async (o: OrgDb | OrgTx) => {
  const { exec, orgId } = openOrgDb(o);
  const { personalByPair, sharedByAccount, participantsByAccount } =
    await fetchSettlementAggregateParts(o);
  const creditCardAccounts = await fetchSettlementCreditCardAccounts(
    exec,
    orgId
  );
  const householdMembers = await fetchSettlementHouseholdMembers(exec, orgId);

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
