// @ploutizo/db — database client and schema (server-only; apps/api imports it,
// browser/shared packages are banned by the ploutizo/no-server-db-import lint)
export {
  closeDb,
  db,
  type Database,
  type DbClient,
  type Transaction,
} from './client';
export * from './schema/index';
