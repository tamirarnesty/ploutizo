const serverDbMessage =
  '@ploutizo/db is server-only (apps/api) — it pulls Drizzle schema and the Postgres client into anything that imports it. Import shared types and contracts from @ploutizo/types or @ploutizo/validators instead.';

/**
 * `no-restricted-imports` patterns banning @ploutizo/db in browser code.
 * Flat config replaces (never merges) a rule's options in later blocks, so
 * every override of no-restricted-imports must include these patterns.
 */
export const serverDbPatterns = [
  {
    group: [
      '@ploutizo/db',
      '@ploutizo/db/*',
      '**/packages/db',
      '**/packages/db/**',
      // Peer-relative from a sibling package (../../db/src/...) has no
      // `packages/db` segment for the globs above to match.
      '**/db/src',
      '**/db/src/**',
    ],
    message: serverDbMessage,
  },
];
