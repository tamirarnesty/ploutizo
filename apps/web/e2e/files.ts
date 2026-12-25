import { join } from 'node:path';

// Both files are written by the global setup. The first is a live session, so
// it stays out of the report and result folders.
export const SESSION_FILE = join(import.meta.dirname, '.auth/session.json');
export const DRAFT_PATH_FILE = join(import.meta.dirname, '.auth/draft-path');
