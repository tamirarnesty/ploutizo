import type {
  Account,
  Category,
  MerchantRule,
  OrgMember,
  SettlementAccountRow,
  SettlementStatus,
  Tag,
  TransactionRow,
} from '@ploutizo/validators';

export const mockSettlementAccount = (): SettlementAccountRow => ({
  account: {
    id: 'acct-1',
    name: 'Platinum',
    type: 'credit_card',
    institutionId: 'td',
    lastFour: '4242',
    statementDueDay: 15,
    owners: [
      {
        id: 'mAda',
        firstName: 'Ada',
        lastName: null,
        email: 'mAda@example.com',
        imageUrl: null,
      },
    ],
  },
  totalBalanceCents: 5000,
  sharedBalanceCents: 0,
  sharedParticipantIds: [],
  members: [
    {
      member: {
        id: 'mAda',
        firstName: 'Ada',
        lastName: null,
        email: 'mAda@example.com',
        imageUrl: null,
      },
      personalBalanceCents: 5000,
    },
  ],
  dueDate: '2026-05-31',
  status: 'on_track' as SettlementStatus,
});

export const mockAccount = (): Account => ({
  id: 'acct-checking',
  orgId: 'org-1',
  name: 'Chequing',
  type: 'chequing',
  institutionId: 'td',
  lastFour: '1234',
  statementDueDay: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  owners: [],
});

export const mockTransactionRow = (): TransactionRow => ({
  id: 'tx-1',
  orgId: 'org-1',
  type: 'expense',
  amount: -5,
  date: '2026-06-01',
  description: 'Coffee',
  categoryId: null,
  categoryName: null,
  categoryIcon: null,
  categoryColour: null,
  accountId: 'acct-1',
  accountName: 'Chequing',
  accountType: 'chequing',
  refundOf: null,
  incomeType: null,
  counterpartAccountId: null,
  counterpartAccountName: null,
  rawDescription: null,
  externalId: null,
  notes: null,
  refundOfId: null,
  refundOfDate: null,
  refundOfAmountCents: null,
  importBatchId: null,
  recurringTemplateId: null,
  deletedAt: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
  assignees: [],
  tags: [],
});

export const mockCategory = (): Category => ({
  id: 'cat_1',
  orgId: 'org-1',
  name: 'Dining',
  icon: null,
  colour: 'red-500',
  sortOrder: 0,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

export const mockTag = (): Tag => ({
  id: 'tag_1',
  orgId: 'org-1',
  name: 'Holiday',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

export const mockMember = (): OrgMember => ({
  id: 'member_1',
  orgId: 'org-1',
  role: 'admin',
  joinedAt: '2026-01-01T00:00:00.000Z',
  externalId: 'user_1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  imageUrl: null,
});

export const mockMerchantRule = (): MerchantRule => ({
  id: 'rule_1',
  orgId: 'org-1',
  pattern: 'LOBLAWS',
  matchType: 'contains',
  renameTo: null,
  categoryId: null,
  assigneeId: null,
  priority: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
});
