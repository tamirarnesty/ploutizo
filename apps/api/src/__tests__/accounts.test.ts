import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRouteTestApp } from './testUtils';
import { accountsRouter } from '@/routes/accounts';
import {
  archiveAccount,
  fetchAccountById,
  insertAccount,
  insertAccountMembers,
  listAccountMemberDetails,
  listAccountMembers,
  listOrgAccounts,
  replaceAccountMembers,
  updateAccountRow,
} from '@/data/accounts';

type MemberDetail = {
  accountId: string;
  memberId: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  imageUrl: string | null;
};

const accountRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'acct_1',
  orgId: 'org_test123',
  name: 'Chequing',
  type: 'chequing',
  institutionId: null,
  lastFour: null,
  statementDueDay: null,
  archivedAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

const mockExistingAccount = (overrides: Record<string, unknown> = {}) => {
  vi.mocked(fetchAccountById).mockResolvedValueOnce(
    accountRow(overrides) as never
  );
};

const mockAccountMemberDetails = (members: MemberDetail[] = []) => {
  vi.mocked(listAccountMemberDetails).mockResolvedValueOnce(members as never);
};

const mockSuccessfulAccountWrite = (
  overrides: Record<string, unknown> = {},
  members: MemberDetail[] = []
) => {
  mockExistingAccount(overrides);
  vi.mocked(listAccountMembers).mockResolvedValueOnce([
    { id: 'am_1', accountId: 'acct_1', memberId: 'mem_1' },
  ] as never);
  mockAccountMemberDetails(members);
};

vi.mock('@clerk/hono', () => ({
  getAuth: vi.fn(() => ({ orgId: 'org_test123' })),
}));

// Mock @ploutizo/db so service transactions never touch a real pool
vi.mock('@ploutizo/db', () => ({
  db: {
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
  },
}));

vi.mock('@/data/accounts', () => ({
  listOrgAccounts: vi.fn(),
  insertAccount: vi.fn(),
  insertAccountMembers: vi.fn(),
  updateAccountRow: vi.fn(),
  replaceAccountMembers: vi.fn(),
  fetchAccountById: vi.fn(),
  listAccountMembers: vi.fn(),
  listAccountMemberDetails: vi.fn(),
  archiveAccount: vi.fn(),
}));

vi.mock('@/data/org-members', () => ({
  allOrgMembersInOrg: vi.fn().mockResolvedValue(true),
}));

const app = createRouteTestApp((testApp) => {
  testApp.route('/', accountsRouter);
});

beforeEach(() => {
  vi.mocked(listOrgAccounts).mockReset();
  vi.mocked(listOrgAccounts).mockResolvedValue([]);
  vi.mocked(insertAccount).mockReset();
  vi.mocked(insertAccount).mockResolvedValue(accountRow() as never);
  vi.mocked(insertAccountMembers).mockReset();
  vi.mocked(insertAccountMembers).mockResolvedValue(undefined);
  vi.mocked(updateAccountRow).mockReset();
  vi.mocked(updateAccountRow).mockResolvedValue(
    accountRow({ name: 'Chequing Updated' }) as never
  );
  vi.mocked(replaceAccountMembers).mockReset();
  vi.mocked(replaceAccountMembers).mockResolvedValue(undefined);
  vi.mocked(fetchAccountById).mockReset();
  vi.mocked(fetchAccountById).mockResolvedValue(accountRow() as never);
  vi.mocked(listAccountMembers).mockReset();
  vi.mocked(listAccountMembers).mockResolvedValue([
    { id: 'am_1', accountId: 'acct_1', memberId: 'mem_1' },
  ] as never);
  vi.mocked(listAccountMemberDetails).mockReset();
  vi.mocked(listAccountMemberDetails).mockResolvedValue([] as never);
  vi.mocked(archiveAccount).mockReset();
  vi.mocked(archiveAccount).mockResolvedValue(accountRow() as never);
});

const OWNER_ID = '123e4567-e89b-12d3-a456-426614174000';

describe('GET /api/accounts', () => {
  it('returns 200 with data array', async () => {
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(body).toHaveProperty('data');
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('returns 200 with owners populated on shared account', async () => {
    vi.mocked(listOrgAccounts).mockResolvedValueOnce([
      accountRow({ statementDueDay: 15 }),
    ] as never);
    mockAccountMemberDetails([
      {
        accountId: 'acct_1',
        memberId: 'mem_1',
        firstName: 'Alice',
        lastName: null,
        email: 'alice@example.com',
        imageUrl: 'https://img.clerk.com/alice.jpg',
      },
    ]);

    const res = await app.request('/');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        statementDueDay: number | null;
        owners: {
          id: string;
          firstName: string | null;
          lastName: string | null;
          email: string;
          imageUrl: string | null;
        }[];
      }[];
    };
    expect(body.data[0].statementDueDay).toBe(15);
    expect(body.data[0].owners).toEqual([
      {
        id: 'mem_1',
        firstName: 'Alice',
        lastName: null,
        email: 'alice@example.com',
        imageUrl: 'https://img.clerk.com/alice.jpg',
      },
    ]);
  });

  it('returns owners as [] when account has no members', async () => {
    vi.mocked(listOrgAccounts).mockResolvedValueOnce([
      accountRow({ id: 'acct_2', name: 'Personal' }),
    ] as never);
    mockAccountMemberDetails([]);

    const res = await app.request('/');
    const body = (await res.json()) as { data: { owners: unknown[] }[] };
    expect(body.data[0].owners).toEqual([]);
  });
});

describe('POST /api/accounts', () => {
  it('returns 201 with created account on valid payload', async () => {
    mockAccountMemberDetails([
      {
        accountId: 'acct_1',
        memberId: OWNER_ID,
        firstName: 'Alice',
        lastName: null,
        email: 'alice@example.com',
        imageUrl: 'https://img.clerk.com/alice.jpg',
      },
    ]);

    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Chequing',
        type: 'chequing',
        institutionId: 'td',
        memberIds: [OWNER_ID],
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: {
        id: string;
        orgId: string;
        owners: {
          id: string;
          firstName: string | null;
          lastName: string | null;
          email: string;
          imageUrl: string | null;
        }[];
      };
    };
    expect(body.data).toHaveProperty('id');
    expect(body.data.orgId).toBe('org_test123');
    expect(body.data.owners).toEqual([
      {
        id: OWNER_ID,
        firstName: 'Alice',
        lastName: null,
        email: 'alice@example.com',
        imageUrl: 'https://img.clerk.com/alice.jpg',
      },
    ]);
  });

  it('returns 400 on missing required fields', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ institutionId: 'td' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 on invalid account type', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test', type: 'bitcoin_wallet' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 when a credit card is missing a Financial institution', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Visa', type: 'credit_card' }),
    });
    expect(res.status).toBe(400);
  });

  it('creates a cash account without a Financial institution', async () => {
    mockAccountMemberDetails();

    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Wallet',
        type: 'prepaid_cash',
        memberIds: [OWNER_ID],
      }),
    });
    expect(res.status).toBe(201);
  });

  it('returns 400 when memberIds is missing or empty', async () => {
    const missing = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Chequing',
        type: 'chequing',
        institutionId: 'td',
      }),
    });
    expect(missing.status).toBe(400);

    const empty = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Chequing',
        type: 'chequing',
        institutionId: 'td',
        memberIds: [],
      }),
    });
    expect(empty.status).toBe(400);
  });
});

describe('PATCH /api/accounts/:id', () => {
  it('returns 400 when updating a required-type account that still lacks an institution', async () => {
    mockExistingAccount({ type: 'credit_card', institutionId: null });

    const res = await app.request('/acct_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Renamed Visa' }),
    });

    expect(res.status).toBe(400);
  });

  it('returns 400 when clearing the Financial institution on a credit card', async () => {
    mockExistingAccount({ type: 'credit_card', institutionId: 'td' });
    const res = await app.request('/acct_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'credit_card', institutionId: null }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 when clearing the Financial institution without a cash account type', async () => {
    mockExistingAccount({ type: 'chequing', institutionId: 'td' });
    const res = await app.request('/acct_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ institutionId: null }),
    });
    expect(res.status).toBe(400);
  });

  it('accepts a selected Financial institution on update', async () => {
    mockSuccessfulAccountWrite({ type: 'chequing', institutionId: null });
    const res = await app.request('/acct_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'chequing', institutionId: 'cibc' }),
    });
    expect(res.status).toBe(200);
  });

  it('returns 400 when memberIds is an empty list', async () => {
    mockExistingAccount({ type: 'chequing', institutionId: 'td' });
    const res = await app.request('/acct_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberIds: [] }),
    });
    expect(res.status).toBe(400);
  });

  it('accepts a credit-card statement due day', async () => {
    mockSuccessfulAccountWrite({
      type: 'credit_card',
      institutionId: 'td',
      statementDueDay: null,
    });
    const res = await app.request('/acct_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statementDueDay: 15 }),
    });
    expect(res.status).toBe(200);
  });
});
