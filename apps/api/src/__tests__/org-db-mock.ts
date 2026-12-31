import { vi } from 'vitest';

/**
 * Stand-in for `@ploutizo/db/org` in unit tests that mock the data modules:
 * `vi.mock('@ploutizo/db/org', () => import('@/__tests__/org-db-mock'))`.
 * Handles show which org they are bound to and whether they came from
 * `withOrgTx`, so a test can tell a transaction read from a pool read.
 */
type MockOrgContext = { orgId: string };

export const createOrgContext = (orgId: string): MockOrgContext => ({ orgId });

export const withOrgDb = vi.fn((ctx: MockOrgContext) => ({
  orgId: ctx.orgId,
  inTx: false,
}));

export const withOrgTx = vi.fn(
  (ctx: MockOrgContext, fn: (otx: unknown) => Promise<unknown>) =>
    fn({ orgId: ctx.orgId, inTx: true })
);
