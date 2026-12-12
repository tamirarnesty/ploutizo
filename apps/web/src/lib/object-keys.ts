/**
 * Typed `Object.keys`. Prefer an exported typed const list (e.g.
 * `PAGE_SIZE_SCOPE_IDS`) when the keys are known statically.
 */
export const objectKeys = <T extends object>(value: T): (keyof T)[] =>
  Object.keys(value) as (keyof T)[];
