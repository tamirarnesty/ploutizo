import { db } from '@ploutizo/db';
import {
  accounts,
  orgMembers,
  transactionAssignees,
  transactions,
  users,
} from '@ploutizo/db/schema';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { legacyOrgDb } from '@ploutizo/db/org';
import type { DbClient } from '@ploutizo/db';
import {
  accountInOrg,
  assigneeCountsForOrg,
  settlementQualifying,
} from '@/data/scope';
import { orgMemberExistsInOrg } from '@/data/org-members';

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

/** Lookup key for one member's personal balance on one card. */
const settlementLedgerPairKey = (accountId: string, memberId: string): string =>
  `${accountId}:${memberId}`;

/** Personal balances: assignee count 1 transactions summed per account × member. */
const fetchPersonalBalances = async (orgId: string, client: DbClient) => {
  const assigneeCounts = assigneeCountsForOrg(orgId);

  const rows = await client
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
    .where(and(settlementQualifying(orgId), eq(orgMembers.orgId, orgId)))
    .groupBy(accounts.id, orgMembers.id);

  return new Map(
    rows.map((r) => [
      settlementLedgerPairKey(r.accountId, r.memberId),
      r.signedCents,
    ])
  );
};

/** Shared balances: each shared (assignee count >= 2) transaction counted once per card. */
const fetchSharedBalances = async (orgId: string, client: DbClient) => {
  const assigneeCounts = assigneeCountsForOrg(orgId);

  const sharedTx = client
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
    .where(and(settlementQualifying(orgId), eq(orgMembers.orgId, orgId)))
    .as('shared_txs');

  const rows = await client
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
const fetchSharedParticipants = async (orgId: string, client: DbClient) => {
  const assigneeCounts = assigneeCountsForOrg(orgId);

  const rows = await client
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
    .where(and(settlementQualifying(orgId), eq(orgMembers.orgId, orgId)));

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

const settlementCreditCardSelect = {
  accountId: accounts.id,
  accountName: accounts.name,
  accountType: accounts.type,
  institutionId: accounts.institutionId,
  lastFour: accounts.lastFour,
  statementDueDay: accounts.statementDueDay,
};

const fetchSettlementCreditCardAccounts = (orgId: string, client: DbClient) =>
  client
    .select(settlementCreditCardSelect)
    .from(accounts)
    .where(
      and(
        eq(accounts.orgId, orgId),
        isNull(accounts.archivedAt),
        eq(accounts.type, 'credit_card')
      )
    );

const settlementHouseholdMemberSelect = {
  memberId: orgMembers.id,
  firstName: users.firstName,
  lastName: users.lastName,
  email: users.email,
  imageUrl: users.imageUrl,
};

const fetchSettlementHouseholdMembers = (orgId: string, client: DbClient) =>
  client
    .select(settlementHouseholdMemberSelect)
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(eq(orgMembers.orgId, orgId));

/**
 * Settlement buckets aggregated in SQL: personal balances (assignee count 1),
 * shared balances (count >= 2, transaction counted once), shared participants.
 * Runs on the caller's transaction so every bucket reads the same snapshot.
 */
const fetchSettlementAggregateParts = async (
  orgId: string,
  client: DbClient
) => {
  const personalByPair = await fetchPersonalBalances(orgId, client);
  const sharedByAccount = await fetchSharedBalances(orgId, client);
  const participantsByAccount = await fetchSharedParticipants(orgId, client);
  return { personalByPair, sharedByAccount, participantsByAccount };
};

/** Shared participants for one card — used by POST validation. */
export const fetchSharedParticipantIds = async (
  orgId: string,
  accountId: string
): Promise<string[]> => {
  const assigneeCounts = assigneeCountsForOrg(orgId);

  const rows = await db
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
        eq(orgMembers.orgId, orgId)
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
export const fetchSettlementBalances = async (orgId: string) =>
  // One repeatable-read snapshot for every read feeding the response: a concurrent
  // edit (assignee change, new member, archived card) cannot be half-visible.
  db.transaction(
    async (tx) => {
      const { personalByPair, sharedByAccount, participantsByAccount } =
        await fetchSettlementAggregateParts(orgId, tx);
      const creditCardAccounts = await fetchSettlementCreditCardAccounts(
        orgId,
        tx
      );
      const householdMembers = await fetchSettlementHouseholdMembers(orgId, tx);

      const creditCardRows = [];
      for (const cc of creditCardAccounts) {
        const sharedBalanceCents = sharedByAccount.get(cc.accountId) ?? 0;
        const sharedParticipantIds =
          participantsByAccount.get(cc.accountId) ?? [];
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
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );

export type SettlementBalanceRow = Awaited<
  ReturnType<typeof fetchSettlementBalances>
>[number];

const settlementAccountSelect = {
  id: accounts.id,
  name: accounts.name,
  type: accounts.type,
  archivedAt: accounts.archivedAt,
};

/**
 * Fetch account row for settlement validation (D-18).
 * Returns null if not found or wrong org.
 */
export const fetchAccountForSettlement = async (
  orgId: string,
  accountId: string
) => {
  const rows = await db
    .select(settlementAccountSelect)
    .from(accounts)
    .where(accountInOrg(orgId, accountId, { requireActive: false }))
    .limit(1);
  return rows.at(0) ?? null;
};

/** Verify a member belongs to this org (D-18). */
export const memberBelongsToOrg = async (
  orgId: string,
  memberId: string
): Promise<boolean> => orgMemberExistsInOrg(legacyOrgDb(orgId), memberId);
