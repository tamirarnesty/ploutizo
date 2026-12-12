// @ploutizo/db — database client and schema (server-only: apps/api imports it;
// apps/web and browser/shared packages are banned from importing it by the
// no-restricted-imports patterns in eslint/server-db.js)
export {
  closeDb,
  db,
  type Database,
  type DbClient,
  type Transaction,
} from './client';
export * from './schema/index';
