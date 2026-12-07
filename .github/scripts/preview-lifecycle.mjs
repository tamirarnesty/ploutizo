#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const WIP_LABEL = 'wip';
const DEFAULT_CAP = 10;
const PREVIEW_SEED_BRANCH = 'preview-seed';
const CATALOG_MIGRATION = '0002_financial_institution_catalog.sql';
const JOURNAL_SCHEMA = 'drizzle';
const JOURNAL_TABLE = '__drizzle_migrations';
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATIONS_DIR = join(SCRIPT_DIR, '../../packages/db/drizzle');

const parseCli = (argv) => {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      event: { type: 'string' },
      action: { type: 'string' },
      draft: { type: 'string' },
      labels: { type: 'string' },
      'event-label': { type: 'string' },
      'pr-state': { type: 'string' },
      'pr-number': { type: 'string' },
      branches: { type: 'string' },
      target: { type: 'string' },
      cap: { type: 'string' },
      branch: { type: 'string' },
      'expected-host': { type: 'string' },
      name: { type: 'string' },
      prefix: { type: 'string' },
      'copy-from': { type: 'string' },
      'allow-seed': { type: 'string' },
      'migrations-dir': { type: 'string' },
      'dry-run': { type: 'boolean' },
      stderr: { type: 'string' },
    },
  });
  return { ...values, _: positionals };
};

const splitList = (value) =>
  (value ?? '')
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

const writeOutput = (pairs) => {
  const lines = Object.entries(pairs).map(([key, value]) => `${key}=${value}`);
  console.log(lines.join('\n'));
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    appendFileSync(githubOutput, `${lines.join('\n')}\n`);
  }
};

const failWith = (pairs, message) => {
  console.error(message);
  writeOutput(pairs);
  process.exitCode = 1;
};

const writeValidation = (result) => {
  if (!result.ok) {
    failWith({ ok: 'false' }, result.error);
    return;
  }
  writeOutput({ ok: 'true' });
};

export const decidePreviewLifecycle = ({
  eventName,
  action,
  isDraft,
  labels,
  eventLabel,
  prState,
  prNumber,
} = {}) => {
  const draft = isDraft === true || isDraft === 'true';
  const state = (prState || 'open').toLowerCase();
  const labelList = splitList(
    Array.isArray(labels) ? labels.join(',') : labels
  );
  const wip = labelList.includes(WIP_LABEL);
  const event = eventName || 'pull_request';
  const act = action || (event === 'push' ? 'synchronize' : '');
  const eligible = !draft || wip;
  const reasonForCreate = draft ? 'draft_with_wip' : 'ready_pr';

  if (act === 'closed' || state === 'closed') {
    if (event === 'workflow_dispatch') {
      return { decision: 'fail', reason: 'pr_not_open' };
    }
    return { decision: 'delete', reason: 'closed' };
  }

  if (event === 'workflow_dispatch' && !String(prNumber ?? '').trim()) {
    return { decision: 'fail', reason: 'missing_pr_number' };
  }

  if (act === 'unlabeled' && eventLabel !== WIP_LABEL) {
    return { decision: 'skip', reason: 'unlabeled_other' };
  }

  if (act === 'labeled' && eventLabel !== WIP_LABEL) {
    return { decision: 'skip', reason: 'labeled_other' };
  }

  // Railway still auto-copies staging for every PR. Ineligible PRs must
  // delete that copy; skip would leave production DATABASE_URL and live Clerk keys.
  if (!eligible) {
    if (act === 'converted_to_draft') {
      return {
        decision: 'delete',
        reason: 'converted_to_draft_without_wip',
      };
    }
    if (act === 'unlabeled') {
      return { decision: 'delete', reason: 'unlabeled_wip_on_draft' };
    }
    return { decision: 'delete', reason: 'draft_without_wip' };
  }

  return { decision: 'create', reason: reasonForCreate };
};

export const validateClerkTestKeys = ({ secretKey, publishableKey } = {}) => {
  const secret = (secretKey ?? '').trim();
  const publishable = (publishableKey ?? '').trim();
  if (!secret) {
    return { ok: false, error: 'CLERK_TEST_SECRET_KEY is missing' };
  }
  if (!publishable) {
    return { ok: false, error: 'CLERK_TEST_PUBLISHABLE_KEY is missing' };
  }
  if (secret.startsWith('sk_live') || publishable.startsWith('pk_live')) {
    return {
      ok: false,
      error: 'Live Clerk keys are not allowed for preview environments',
    };
  }
  if (!secret.startsWith('sk_test_')) {
    return {
      ok: false,
      error: 'CLERK_TEST_SECRET_KEY must start with sk_test_',
    };
  }
  if (!publishable.startsWith('pk_test_')) {
    return {
      ok: false,
      error: 'CLERK_TEST_PUBLISHABLE_KEY must start with pk_test_',
    };
  }
  return { ok: true };
};

export const decideNeonBranchCreate = ({
  branchNames,
  targetBranch,
  cap = DEFAULT_CAP,
} = {}) => {
  const names = Array.isArray(branchNames)
    ? branchNames
    : splitList(branchNames);
  const count = names.length;
  const target = (targetBranch ?? '').trim();
  if (target && names.includes(target)) {
    return { action: 'reuse', count };
  }
  if (count >= cap) {
    return { action: 'skip_cap', count };
  }
  return { action: 'create', count };
};

export const validateSeedTarget = ({
  secretKey,
  publishableKey,
  databaseUrl,
  branchName,
  expectedHost,
} = {}) => {
  const keys = validateClerkTestKeys({ secretKey, publishableKey });
  if (!keys.ok) return keys;
  const branch = (branchName ?? '').trim();
  if (branch !== PREVIEW_SEED_BRANCH) {
    return {
      ok: false,
      error: `Seed abort: branch must be ${PREVIEW_SEED_BRANCH}, got ${branch || '(empty)'}`,
    };
  }
  let url;
  try {
    url = new URL(databaseUrl ?? '');
  } catch {
    return { ok: false, error: 'Seed abort: DATABASE_URL is not a valid URL' };
  }
  const host = url.hostname.toLowerCase();
  if (!host.endsWith('.neon.tech')) {
    return {
      ok: false,
      error: 'Seed abort: DATABASE_URL host is not a Neon hostname',
    };
  }
  if (host.includes('-pooler')) {
    return {
      ok: false,
      error:
        'Seed abort: DATABASE_URL must be the direct compute host, not the pooler',
    };
  }
  const hostTokens = host.split(/[.-]/);
  if (
    hostTokens.includes('production') ||
    hostTokens.includes('staging') ||
    host.includes('cloud-environments')
  ) {
    return {
      ok: false,
      error:
        'Seed abort: DATABASE_URL host looks like a production, staging, or cloud-environments database',
    };
  }
  const expected = (expectedHost ?? '').trim().toLowerCase();
  if (expected && host !== expected) {
    return {
      ok: false,
      error:
        'Seed abort: DATABASE_URL host does not match the preview-seed compute host',
    };
  }
  return { ok: true };
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const validateRailwayPreviewEnvName = ({
  name,
  prefix,
  copyFrom,
} = {}) => {
  const envName = (name ?? '').trim();
  const envPrefix = (prefix ?? '').trim() || 'ploutizo-pr';
  const copy = (copyFrom ?? '').trim();
  if (!envName) {
    return { ok: false, error: 'Railway environment name is required' };
  }
  const lowered = envName.toLowerCase();
  if (lowered === 'production' || lowered === 'staging') {
    return {
      ok: false,
      error: 'Railway environment name must not be production or staging',
    };
  }
  if (copy && envName === copy) {
    return {
      ok: false,
      error:
        'Railway environment name must not match the copy-from environment',
    };
  }
  const pattern = new RegExp(`^${escapeRegExp(envPrefix)}-[0-9]+$`);
  if (!pattern.test(envName)) {
    return {
      ok: false,
      error: `Railway environment name must match ${envPrefix}-<digits>`,
    };
  }
  return { ok: true };
};

const FORBIDDEN_NEON_BRANCHES = new Set([
  'production',
  'staging',
  'cloud-environments',
  'dev',
]);

export const validateNeonPreviewBranch = ({ name, allowSeed = false } = {}) => {
  const branch = (name ?? '').trim();
  const seedOk = allowSeed === true || allowSeed === 'true';
  if (!branch) {
    return { ok: false, error: 'Neon branch name is required' };
  }
  if (FORBIDDEN_NEON_BRANCHES.has(branch)) {
    return {
      ok: false,
      error:
        'Neon branch must not be production, staging, cloud-environments, or dev',
    };
  }
  if (seedOk && branch === PREVIEW_SEED_BRANCH) {
    return { ok: true };
  }
  if (/^preview\/pr-[0-9]+$/.test(branch)) {
    return { ok: true };
  }
  return {
    ok: false,
    error: seedOk
      ? 'Neon branch must be preview/pr-<digits> or preview-seed'
      : 'Neon branch must be preview/pr-<digits>',
  };
};

const splitSqlStatements = (sql) =>
  sql
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);

export const catalogInsertFromMigrationSql = (sql) => {
  const insert = splitSqlStatements(sql).find((statement) =>
    /^INSERT INTO\s+"financial_institutions"/i.test(statement)
  );
  if (!insert) {
    return {
      ok: false,
      error: `${CATALOG_MIGRATION} is missing an INSERT into financial_institutions`,
    };
  }
  const ids = [...insert.matchAll(/'([^']+)'/g)].map((match) => match[1]);
  if (ids.length === 0) {
    return {
      ok: false,
      error: `${CATALOG_MIGRATION} INSERT into financial_institutions has no rows`,
    };
  }
  return {
    ok: true,
    ids,
    insertSql: insert.replace(/;\s*$/, ''),
  };
};

const NAME_COLUMN_QUERY = `SELECT is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'financial_institutions'
  AND column_name = 'name'`;

const sqlLiteral = (value) => `'${String(value).replaceAll("'", "''")}'`;

export const catalogRequiresName = (rows = []) =>
  String(rows[0]?.is_nullable ?? '').toUpperCase() === 'NO';

export const loadInstitutionNames = async () => {
  const mod = await import(
    pathToFileURL(
      join(SCRIPT_DIR, '../../packages/types/src/financial-institutions.ts')
    ).href
  );
  const names = mod.FINANCIAL_INSTITUTION_NAMES;
  if (names == null || typeof names !== 'object') {
    return {
      ok: false,
      error: 'Could not load FINANCIAL_INSTITUTION_NAMES from @ploutizo/types',
    };
  }
  return { ok: true, names };
};

export const catalogInsertSql = ({ ids, requireName, names = {} } = {}) => {
  if (!Array.isArray(ids) || ids.length === 0) {
    return {
      ok: false,
      error: 'catalog insert has no financial institution ids',
    };
  }
  if (requireName) {
    const missing = ids.filter(
      (id) => names[id] == null || String(names[id]).length === 0
    );
    if (missing.length > 0) {
      return {
        ok: false,
        error: `No display name in @ploutizo/types for ${missing.join(',')}`,
      };
    }
    const values = ids
      .map((id) => `  (${sqlLiteral(id)}, ${sqlLiteral(names[id])})`)
      .join(',\n');
    return {
      ok: true,
      sql: `INSERT INTO "financial_institutions" ("id", "name") VALUES\n${values}\nON CONFLICT DO NOTHING;`,
    };
  }
  const values = ids.map((id) => `  (${sqlLiteral(id)})`).join(',\n');
  return {
    ok: true,
    sql: `INSERT INTO "financial_institutions" ("id") VALUES\n${values}\nON CONFLICT DO NOTHING;`,
  };
};

const readDrizzleJournal = (migrationsDir) => {
  const journalPath = join(migrationsDir, 'meta/_journal.json');
  if (!existsSync(journalPath)) {
    return { ok: false, error: `Can't find meta/_journal.json file` };
  }
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const entries = [];
  for (const journalEntry of journal.entries ?? []) {
    const migrationPath = join(migrationsDir, `${journalEntry.tag}.sql`);
    if (!existsSync(migrationPath)) {
      return {
        ok: false,
        error: `No file ${journalEntry.tag}.sql found in ${migrationsDir}`,
      };
    }
    const query = readFileSync(migrationPath).toString();
    entries.push({
      tag: journalEntry.tag,
      hash: createHash('sha256').update(query).digest('hex'),
      createdAt: journalEntry.when,
    });
  }
  return { ok: true, entries };
};

export const buildPreviewSeedBootstrap = (migrationsDir) => {
  const dir = (migrationsDir ?? '').trim() || DEFAULT_MIGRATIONS_DIR;
  const catalogPath = join(dir, CATALOG_MIGRATION);
  if (!existsSync(catalogPath)) {
    return { ok: false, error: `missing ${CATALOG_MIGRATION}` };
  }
  const catalog = catalogInsertFromMigrationSql(
    readFileSync(catalogPath, 'utf8')
  );
  if (!catalog.ok) return catalog;
  const journal = readDrizzleJournal(dir);
  if (!journal.ok) return journal;
  const catalogSql = `${catalog.insertSql}\nON CONFLICT DO NOTHING;`;
  const values = journal.entries
    .map((entry) => `  ('${entry.hash}', ${Number(entry.createdAt)})`)
    .join(',\n');
  const journalSql =
    journal.entries.length === 0
      ? ''
      : `CREATE SCHEMA IF NOT EXISTS "${JOURNAL_SCHEMA}";
CREATE TABLE IF NOT EXISTS "${JOURNAL_SCHEMA}"."${JOURNAL_TABLE}" (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
);
INSERT INTO "${JOURNAL_SCHEMA}"."${JOURNAL_TABLE}" ("hash", "created_at")
SELECT v.hash, v.created_at
FROM (VALUES
${values}
) AS v(hash, created_at)
WHERE NOT EXISTS (
  SELECT 1 FROM "${JOURNAL_SCHEMA}"."${JOURNAL_TABLE}" AS m WHERE m.hash = v.hash
);`;
  return {
    ok: true,
    catalogIds: catalog.ids,
    catalogSql,
    journalSchema: JOURNAL_SCHEMA,
    journalTable: JOURNAL_TABLE,
    journalEntries: journal.entries,
    journalSql,
  };
};

const requireFromDb = createRequire(
  join(SCRIPT_DIR, '../../packages/db/package.json')
);

export const neonDriverFromModule = (mod) => {
  const ns =
    mod?.default && (mod.default.Pool || mod.default.neonConfig)
      ? mod.default
      : mod;
  const Pool = ns?.Pool;
  const neonConfig = ns?.neonConfig;
  if (typeof Pool !== 'function' || neonConfig == null) {
    return {
      ok: false,
      error: 'Could not load @neondatabase/serverless Pool',
    };
  }
  return { ok: true, Pool, neonConfig };
};

// pnpm isolates @neondatabase/serverless under packages/db. Its "require"
// export is CJS index.js: require() yields named Pool/neonConfig; import() of
// that same path yields { default: exports }, so a named neonConfig is undefined.
export const loadNeonPool = () => {
  return neonDriverFromModule(requireFromDb('@neondatabase/serverless'));
};

export const classifyRailwayError = (stderr = '') => {
  const text = String(stderr).toLowerCase();
  if (text.includes('already exists')) return 'exists';
  if (
    /\b401\b|\b403\b|unauthorized|forbidden|invalid token|access denied|not authorized|workspace scope|\bscope\b/.test(
      text
    )
  ) {
    return 'auth';
  }
  return 'other';
};

const runDecide = (args) => {
  const result = decidePreviewLifecycle({
    eventName: args.event,
    action: args.action,
    isDraft: args.draft,
    labels: args.labels,
    eventLabel: args['event-label'],
    prState: args['pr-state'],
    prNumber: args['pr-number'],
  });
  writeOutput(result);
  if (result.decision === 'fail') {
    process.exitCode = 1;
  }
};

const runValidateClerkKeys = () => {
  writeValidation(
    validateClerkTestKeys({
      secretKey: process.env.CLERK_TEST_SECRET_KEY,
      publishableKey: process.env.CLERK_TEST_PUBLISHABLE_KEY,
    })
  );
};

const runNeonCap = (args) => {
  const result = decideNeonBranchCreate({
    branchNames: args.branches,
    targetBranch: args.target,
    cap: Number(args.cap || DEFAULT_CAP),
  });
  writeOutput({
    action: result.action,
    count: String(result.count),
  });
};

const runValidateSeedTarget = (args) => {
  writeValidation(
    validateSeedTarget({
      secretKey: process.env.CLERK_TEST_SECRET_KEY,
      publishableKey: process.env.CLERK_TEST_PUBLISHABLE_KEY,
      databaseUrl: process.env.DATABASE_URL,
      branchName: args.branch,
      expectedHost: args['expected-host'],
    })
  );
};

const runValidateRailwayEnv = (args) => {
  writeValidation(
    validateRailwayPreviewEnvName({
      name: args.name,
      prefix: args.prefix,
      copyFrom: args['copy-from'],
    })
  );
};

const runValidateNeonBranch = (args) => {
  writeValidation(
    validateNeonPreviewBranch({
      name: args.branch,
      allowSeed: args['allow-seed'],
    })
  );
};

const bootstrapMetadata = (result) => ({
  ok: 'true',
  catalog_ids: result.catalogIds.join(','),
  journal_count: String(result.journalEntries.length),
  journal_schema: result.journalSchema,
  journal_table: result.journalTable,
  journal_hashes: result.journalEntries.map((entry) => entry.hash).join(','),
  journal_created_at: result.journalEntries
    .map((entry) => String(entry.createdAt))
    .join(','),
  load_order: 'catalog,journal',
  catalog_conflict: 'do_nothing',
});

const runPreviewSeedBootstrap = (args) => {
  const result = buildPreviewSeedBootstrap(args['migrations-dir']);
  if (!result.ok) {
    failWith({ ok: 'false' }, result.error);
    return;
  }
  writeOutput(bootstrapMetadata(result));
};

const runApplyPreviewSeedBootstrap = async (args) => {
  const branch = args.branch || PREVIEW_SEED_BRANCH;
  const neonBranch = validateNeonPreviewBranch({
    name: branch,
    allowSeed: true,
  });
  if (!neonBranch.ok) {
    failWith({ ok: 'false' }, neonBranch.error);
    return;
  }
  const target = validateSeedTarget({
    secretKey: process.env.CLERK_TEST_SECRET_KEY,
    publishableKey: process.env.CLERK_TEST_PUBLISHABLE_KEY,
    databaseUrl: process.env.DATABASE_URL,
    branchName: branch,
    expectedHost: args['expected-host'],
  });
  if (!target.ok) {
    failWith({ ok: 'false' }, target.error);
    return;
  }
  const result = buildPreviewSeedBootstrap(args['migrations-dir']);
  if (!result.ok) {
    failWith({ ok: 'false' }, result.error);
    return;
  }
  const driver = loadNeonPool();
  if (!driver.ok) {
    failWith({ ok: 'false' }, driver.error);
    return;
  }
  const { Pool, neonConfig } = driver;
  neonConfig.webSocketConstructor = globalThis.WebSocket;
  if (args['dry-run']) {
    writeOutput({
      ...bootstrapMetadata(result),
      neon_pool: 'ok',
      dry_run: 'true',
    });
    return;
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const nameColumn = await pool.query(NAME_COLUMN_QUERY);
    const requireName = catalogRequiresName(nameColumn.rows);
    let names = {};
    if (requireName) {
      const loaded = await loadInstitutionNames();
      if (!loaded.ok) {
        failWith({ ok: 'false' }, loaded.error);
        return;
      }
      names = loaded.names;
    }
    const catalog = catalogInsertSql({
      ids: result.catalogIds,
      requireName,
      names,
    });
    if (!catalog.ok) {
      failWith({ ok: 'false' }, catalog.error);
      return;
    }
    await pool.query(catalog.sql);
    if (result.journalSql) {
      await pool.query(result.journalSql);
    }
    writeOutput({
      ...bootstrapMetadata(result),
      catalog_columns: requireName ? 'id,name' : 'id',
    });
  } finally {
    await pool.end();
  }
};

const main = async () => {
  const args = parseCli(process.argv.slice(2));
  const command = args._[0];
  switch (command) {
    case 'decide':
      runDecide(args);
      return;
    case 'validate-clerk-keys':
      runValidateClerkKeys();
      return;
    case 'neon-cap':
      runNeonCap(args);
      return;
    case 'validate-seed-target':
      runValidateSeedTarget(args);
      return;
    case 'validate-railway-env':
      runValidateRailwayEnv(args);
      return;
    case 'validate-neon-branch':
      runValidateNeonBranch(args);
      return;
    case 'preview-seed-bootstrap':
      runPreviewSeedBootstrap(args);
      return;
    case 'apply-preview-seed-bootstrap':
      await runApplyPreviewSeedBootstrap(args);
      return;
    case 'classify-railway-error':
      writeOutput({
        kind: classifyRailwayError(
          process.env.RAILWAY_STDERR || args.stderr || ''
        ),
      });
      return;
    default:
      console.error(
        'Usage: preview-lifecycle.mjs <decide|validate-clerk-keys|neon-cap|validate-seed-target|validate-railway-env|validate-neon-branch|preview-seed-bootstrap|apply-preview-seed-bootstrap|classify-railway-error>'
      );
      process.exitCode = 1;
  }
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
