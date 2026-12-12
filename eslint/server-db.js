const serverDbMessage =
  '@ploutizo/db is server-only (apps/api) — it pulls Drizzle schema and the Postgres client into anything that imports it. Import shared types and contracts from @ploutizo/types or @ploutizo/validators instead.';

/**
 * `no-restricted-imports` patterns banning @ploutizo/db in browser code.
 * Flat config replaces (never merges) a rule's options in later blocks, so
 * every override of no-restricted-imports must include these patterns.
 */
export const serverDbPatterns = [
  {
    group: ['@ploutizo/db', '@ploutizo/db/*'],
    message: serverDbMessage,
  },
  {
    group: ['**/packages/db', '**/packages/db/**'],
    message: serverDbMessage,
  },
];
