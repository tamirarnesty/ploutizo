// @ploutizo/db — database schema (server-only: apps/api imports it;
// apps/web and browser/shared packages are banned from importing it by the
// no-restricted-imports patterns in eslint/server-db.js).
// Database access is through `@ploutizo/db/org`.
export * from './schema/index';
