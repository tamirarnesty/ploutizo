import { db } from './client';
import type { DbClient, Transaction } from './client';

export type { DbClient };

declare const orgBrand: unique symbol;

/**
 * Org-bound capability minted once per request by the API from the
 * authenticated principal's active household. Constructible only via
 * `createOrgContext` — the brand symbol is not exported.
 *
 * Org scope travels on this handle and the `OrgDb`/`OrgTx` handles minted
 * from it, instead of a bare `orgId` string threaded through services and
 * helpers (the older convention this replaces for new code). Each data
 * function binds the org itself by opening its handle.
 */
export type OrgContext = {
  readonly [orgBrand]: true;
  readonly orgId: string;
};

declare const orgDbBrand: unique symbol;

/** Opaque org-bound database handle. Open it with `openOrgDb` inside data modules only. */
export type OrgDb = { readonly [orgDbBrand]: true };

declare const orgTxBrand: unique symbol;

/** `OrgDb` bound to an open transaction (see `withOrgTx`). Valid only inside its callback. */
export type OrgTx = OrgDb & { readonly [orgTxBrand]: true };

type OrgDbRecord = { exec: DbClient; orgId: string; closed: boolean };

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
  return open({ exec: db, orgId: ctx.orgId, closed: false });
};

/**
 * Runs `fn` inside one transaction; every `OrgTx` use in `fn` shares it.
 * The handle is closed when `fn` settles — using it afterwards throws.
 */
export const withOrgTx = async <T>(
  ctx: OrgContext,
  fn: (o: OrgTx) => Promise<T>
): Promise<T> => {
  return db.transaction(async (tx) => {
    const record: OrgDbRecord = { exec: tx, orgId: ctx.orgId, closed: false };
    const o = open(record) as OrgTx;
    try {
      return await fn(o);
    } finally {
      record.closed = true;
    }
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
  if (record.closed) {
    throw new Error(
      'OrgTx used after its transaction finished; handles are valid only inside the withOrgTx callback.'
    );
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
  if (exec) return open({ exec, orgId, closed: false }) as OrgTx;
  return open({ exec: db, orgId, closed: false });
};
