import { db } from './client';
import type { DbClient, Transaction } from './client';

export type { DbClient };

declare const orgBrand: unique symbol;

/**
 * Org-bound capability minted once per request by the API from the
 * authenticated principal's active household. Constructible only via
 * `createOrgContext` — the brand symbol is not exported.
 */
export type OrgContext = {
  readonly [orgBrand]: true;
  readonly orgId: string;
};

declare const orgDbBrand: unique symbol;

/** Opaque org-bound database handle. Open it with `openOrgDb` inside data modules only. */
export type OrgDb = { readonly [orgDbBrand]: true };

/** `OrgDb` bound to an open transaction (see `withOrgTx`). */
export type OrgTx = OrgDb & { readonly inTransaction: true };

type OrgDbRecord = { exec: DbClient; orgId: string };

const records = new WeakMap<object, OrgDbRecord>();

const open = (record: OrgDbRecord): OrgDb => {
  const o = {} as OrgDb;
  records.set(o, record);
  return o;
};

/** The only way to mint an `OrgContext`. */
export const createOrgContext = (orgId: string): OrgContext => {
  return { orgId } as unknown as OrgContext;
};

/** Org-bound handle over the shared pool, outside any transaction. */
export const withOrgDb = (ctx: OrgContext): OrgDb => {
  return open({ exec: db, orgId: ctx.orgId });
};

/** Runs `fn` inside one transaction; every `OrgTx` use in `fn` shares it. */
export const withOrgTx = async <T>(
  ctx: OrgContext,
  fn: (o: OrgTx) => Promise<T>
): Promise<T> => {
  return db.transaction(async (tx) => {
    const o = open({ exec: tx, orgId: ctx.orgId }) as OrgTx;
    return fn(o);
  });
};

/**
 * Opens an `OrgDb`/`OrgTx` into its executor and org id.
 * Allowed only from data modules (`apps/api/src/data/**`).
 */
export const openOrgDb = (o: OrgDb): { exec: DbClient; orgId: string } => {
  const record = records.get(o);
  if (!record) {
    throw new Error('OrgDb handle was not created by this module.');
  }
  return record;
};

/**
 * @deprecated Temporary bridge until Stage 3: wraps an existing raw executor
 * (or the shared pool) as an org-bound handle without opening a transaction.
 */
export const legacyOrgDb = (
  orgId: string,
  exec?: Transaction
): OrgDb | OrgTx => {
  if (exec) return open({ exec, orgId }) as OrgTx;
  return open({ exec: db, orgId });
};
