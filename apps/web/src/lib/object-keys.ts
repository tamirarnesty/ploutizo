/**
 * Typed `Object.keys` — the single sanctioned `Object.keys(...) as (keyof T)[]`
 * cast seam. Casts at call sites are banned by the `no-restricted-syntax`
 * selector in `apps/web/eslint.config.js`; this file is its exemption.
 */
export const objectKeys = <T extends object>(value: T): (keyof T)[] =>
  Object.keys(value) as (keyof T)[];
