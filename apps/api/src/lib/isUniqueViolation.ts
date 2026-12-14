import { walkErrorCauses } from './errorCauses';

/** Detect Postgres unique_violation (23505), including nested Drizzle causes. */
export const isUniqueViolation = (error: unknown): boolean =>
  walkErrorCauses(error, (node) => node.code === '23505');

const EXTERNAL_ID_CONSTRAINT = 'transactions_active_account_external_id_idx';

/** True when a unique violation is specifically the active external-id index. */
export const isExternalIdUniqueViolation = (error: unknown): boolean =>
  walkErrorCauses(error, (node) => {
    if (node.code !== '23505') return false;
    const constraint = String(node.constraint ?? '');
    return constraint.includes(EXTERNAL_ID_CONSTRAINT);
  });
