import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemDb } from '@ploutizo/db/system';
import {
  accounts,
  orgMembers,
  orgs,
  transactionAssignees,
  transactions,
  users,
} from '@ploutizo/db/schema';
import { createOrgContext, withOrgDb } from '@ploutizo/db/org';
import { listSettlementBalances } from '@/data/settlements';

const ORG_ID = `org_settlements_${crypto.randomUUID()}`;

type MemberKey = 'alice' | 'bob' | 'carol' | 'dave';

const memberIds = {} as Record<MemberKey, string>;
const createdUserIds: string[] = [];
let cardAId = '';
let cardBId = '';

const insertMember = async (key: MemberKey, firstName: string) => {
  const [user] = await systemDb
    .insert(users)
    .values({
      externalId: `user_${crypto.randomUUID()}`,
      email: `${crypto.randomUUID()}@example.test`,
      firstName,
      lastName: 'Settlement',
    })
    .returning({ id: users.id });
  createdUserIds.push(user.id);
  const [member] = await systemDb
    .insert(orgMembers)
    .values({ orgId: ORG_ID, userId: user.id })
    .returning({ id: orgMembers.id });
  memberIds[key] = member.id;
};

type TxSeed = {
  accountId: string;
  type: 'expense' | 'refund';
  amount: number;
  description: string;
  assignees: { member: MemberKey; amountCents: number }[];
};

const insertTx = async (seed: TxSeed) => {
  const [tx] = await systemDb
    .insert(transactions)
    .values({
      orgId: ORG_ID,
      type: seed.type,
      accountId: seed.accountId,
      amount: seed.amount,
      date: '2026-05-10',
      description: seed.description,
    })
    .returning({ id: transactions.id });

  await systemDb.insert(transactionAssignees).values(
    seed.assignees.map((a) => ({
      transactionId: tx.id,
      memberId: memberIds[a.member],
      amountCents: a.amountCents,
      percentage: ((a.amountCents / seed.amount) * 100).toFixed(3),
    }))
  );
};

describe('listSettlementBalances — bucketing (integration oracle)', () => {
  beforeAll(async () => {
    await systemDb
      .insert(orgs)
      .values({ id: ORG_ID, name: 'Settlement balances' });

    await insertMember('alice', 'Alice');
    await insertMember('bob', 'Bob');
    await insertMember('carol', 'Carol');
    await insertMember('dave', 'Dave');

    const [cardA, cardB, chequing] = await systemDb
      .insert(accounts)
      .values([
        { orgId: ORG_ID, name: 'Card A', type: 'credit_card' },
        { orgId: ORG_ID, name: 'Card B', type: 'credit_card' },
        { orgId: ORG_ID, name: 'Chequing', type: 'chequing' },
      ])
      .returning({ id: accounts.id, name: accounts.name });
    cardAId = cardA.id;
    cardBId = cardB.id;

    // Card A personal: 1000 + 500 accumulated, refund 200 signed negative.
    await insertTx({
      accountId: cardAId,
      type: 'expense',
      amount: 1000,
      description: 'A personal 1',
      assignees: [{ member: 'alice', amountCents: 1000 }],
    });
    await insertTx({
      accountId: cardAId,
      type: 'expense',
      amount: 500,
      description: 'A personal 2',
      assignees: [{ member: 'alice', amountCents: 500 }],
    });
    await insertTx({
      accountId: cardAId,
      type: 'refund',
      amount: 200,
      description: 'A personal refund',
      assignees: [{ member: 'alice', amountCents: 200 }],
    });
    // Card A shared: counted once per transaction, not per assignee.
    await insertTx({
      accountId: cardAId,
      type: 'expense',
      amount: 3000,
      description: 'A shared 1',
      assignees: [
        { member: 'alice', amountCents: 1000 },
        { member: 'bob', amountCents: 2000 },
      ],
    });
    await insertTx({
      accountId: cardAId,
      type: 'expense',
      amount: 1200,
      description: 'A shared 2',
      assignees: [
        { member: 'bob', amountCents: 600 },
        { member: 'carol', amountCents: 600 },
      ],
    });
    await insertTx({
      accountId: cardAId,
      type: 'refund',
      amount: 600,
      description: 'A shared refund',
      assignees: [
        { member: 'alice', amountCents: 300 },
        { member: 'bob', amountCents: 300 },
      ],
    });
    await insertTx({
      accountId: cardAId,
      type: 'expense',
      amount: 900,
      description: 'A shared three-way',
      assignees: [
        { member: 'alice', amountCents: 300 },
        { member: 'bob', amountCents: 300 },
        { member: 'carol', amountCents: 300 },
      ],
    });
    // Personal-only member on card A: never a shared participant.
    await insertTx({
      accountId: cardAId,
      type: 'expense',
      amount: 400,
      description: 'A dave personal',
      assignees: [{ member: 'dave', amountCents: 400 }],
    });
    // Card B isolation: Bob personal only.
    await insertTx({
      accountId: cardBId,
      type: 'expense',
      amount: 700,
      description: 'B bob personal',
      assignees: [{ member: 'bob', amountCents: 700 }],
    });
    // Card B large buckets: each total exceeds the signed 32-bit int range.
    await insertTx({
      accountId: cardBId,
      type: 'expense',
      amount: 1_500_000_000,
      description: 'B dave large 1',
      assignees: [{ member: 'dave', amountCents: 1_500_000_000 }],
    });
    await insertTx({
      accountId: cardBId,
      type: 'expense',
      amount: 1_500_000_000,
      description: 'B dave large 2',
      assignees: [{ member: 'dave', amountCents: 1_500_000_000 }],
    });
    await insertTx({
      accountId: cardBId,
      type: 'expense',
      amount: 1_500_000_000,
      description: 'B shared large 1',
      assignees: [
        { member: 'bob', amountCents: 750_000_000 },
        { member: 'carol', amountCents: 750_000_000 },
      ],
    });
    await insertTx({
      accountId: cardBId,
      type: 'expense',
      amount: 1_500_000_000,
      description: 'B shared large 2',
      assignees: [
        { member: 'bob', amountCents: 750_000_000 },
        { member: 'carol', amountCents: 750_000_000 },
      ],
    });
    // Non-qualifying account type: ignored everywhere.
    await insertTx({
      accountId: chequing.id,
      type: 'expense',
      amount: 999,
      description: 'Chequing ignored',
      assignees: [{ member: 'alice', amountCents: 999 }],
    });
  });

  afterAll(async () => {
    await systemDb.delete(orgs).where(eq(orgs.id, ORG_ID));
    await systemDb.delete(users).where(inArray(users.id, createdUserIds));
  });

  const rowFor = async (accountId: string, member: MemberKey) => {
    const rows = await listSettlementBalances(
      withOrgDb(createOrgContext(ORG_ID))
    );
    const row = rows.find(
      (r) => r.accountId === accountId && r.memberId === memberIds[member]
    );
    if (!row) throw new Error(`no balance row for ${accountId}/${member}`);
    return row;
  };

  it('accumulates personal balances with refund signing, per member and card', async () => {
    expect((await rowFor(cardAId, 'alice')).personalBalanceCents).toBe(1300);
    expect((await rowFor(cardAId, 'dave')).personalBalanceCents).toBe(400);
    expect((await rowFor(cardAId, 'bob')).personalBalanceCents).toBe(0);
    expect((await rowFor(cardBId, 'bob')).personalBalanceCents).toBe(700);
    expect((await rowFor(cardBId, 'alice')).personalBalanceCents).toBe(0);
    // 2 × 1.5B exceeds int4 max (2,147,483,647) — must not overflow.
    expect((await rowFor(cardBId, 'dave')).personalBalanceCents).toBe(
      3_000_000_000
    );
  });

  it('counts each shared transaction once, with refund signing', async () => {
    // 3000 + 1200 - 600 + 900, each counted once despite multiple assignees.
    expect((await rowFor(cardAId, 'alice')).sharedBalanceCents).toBe(4500);
    expect((await rowFor(cardAId, 'bob')).sharedBalanceCents).toBe(4500);
    // Card B: 2 × 1.5B shared, also beyond int4 — must not overflow.
    expect((await rowFor(cardBId, 'bob')).sharedBalanceCents).toBe(
      3_000_000_000
    );
  });

  it('unions and sorts shared participants; personal-only members excluded', async () => {
    const expected = [memberIds.alice, memberIds.bob, memberIds.carol].sort(
      (a, b) => a.localeCompare(b)
    );
    expect((await rowFor(cardAId, 'alice')).sharedParticipantIds).toEqual(
      expected
    );
    expect((await rowFor(cardAId, 'dave')).sharedParticipantIds).toEqual(
      expected
    );
    const expectedB = [memberIds.bob, memberIds.carol].sort((a, b) =>
      a.localeCompare(b)
    );
    expect((await rowFor(cardBId, 'bob')).sharedParticipantIds).toEqual(
      expectedB
    );
    expect((await rowFor(cardBId, 'alice')).sharedParticipantIds).toEqual(
      expectedB
    );
  });

  it('card identity: personal total + shared equals unique signed amounts', async () => {
    const alice = await rowFor(cardAId, 'alice');
    const dave = await rowFor(cardAId, 'dave');
    // Personal signed: 1000 + 500 - 200 + 400 (dave) = 1700; shared 4500.
    expect(
      alice.personalBalanceCents +
        dave.personalBalanceCents +
        alice.sharedBalanceCents
    ).toBe(6200);
  });
});
