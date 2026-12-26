/**
 * Typed `Object.keys`. Prefer an exported typed const list when the keys are
 * known statically.
 */
export const objectKeys = <T extends object>(value: T): (keyof T)[] =>
  Object.keys(value) as (keyof T)[];
