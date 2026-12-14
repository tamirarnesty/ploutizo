import { walkErrorCauses } from './errorCauses';

/** Constraint name from a foreign-key violation (23503), or null when not one. */
export const getForeignKeyViolationConstraint = (
  error: unknown
): string | null => {
  let constraint: string | null = null;
  walkErrorCauses(error, (node) => {
    if (node.code !== '23503') return false;
    constraint = String(node.constraint ?? '');
    return true;
  });
  return constraint;
};
