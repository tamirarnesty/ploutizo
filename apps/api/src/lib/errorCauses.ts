/** Walk an error and its `cause` chain, stopping when a node matches. */
export const walkErrorCauses = (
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
