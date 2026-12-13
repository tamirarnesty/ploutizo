/** Detect Postgres foreign_key_violation (23503), including nested Drizzle causes. */
const walkErrorCauses = (
  error: unknown,
  visit: (node: Record<string, unknown>) => boolean
): boolean => {
  let current: unknown = error;
  while (current && typeof current === 'object') {
    if (visit(current as Record<string, unknown>)) return true;
    current = 'cause' in current ? (current as { cause: unknown }).cause : null;
  }
  return false;
};

/** Constraint name from a foreign-key violation, or null when not one. */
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
