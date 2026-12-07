import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, it } from 'node:test';
import {
  appliedHashesFromRows,
  buildPreviewSeedBootstrap,
  catalogInsertFromMigrationSql,
  catalogInsertSql,
  catalogRequiresName,
  loadInstitutionNames,
  loadNeonPool,
  neonDriverFromModule,
  previewDatabaseProvisionState,
  previewWebNeedsRebuild,
} from './preview-lifecycle.mjs';

const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
const script = path.join(scriptsDir, 'preview-lifecycle.mjs');
const repoRoot = path.resolve(scriptsDir, '../..');
const dbPackageJson = path.join(repoRoot, 'packages/db/package.json');
const requireFromDb = createRequire(dbPackageJson);
const workflowMigrationsDir = 'packages/db/drizzle';
const drizzleDir = path.join(repoRoot, workflowMigrationsDir);

const run = (args, extraEnv = {}, options = {}) => {
  const env = { ...process.env, ...extraEnv };
  delete env.GITHUB_OUTPUT;
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env,
    cwd: options.cwd,
  });
};

const parse = (stdout) => {
  const out = {};
  for (const line of stdout.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    out[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return out;
};

const decide = (flags) =>
  run([
    'decide',
    '--event',
    flags.event ?? 'pull_request',
    '--action',
    flags.action ?? '',
    '--draft',
    flags.draft ? 'true' : 'false',
    '--labels',
    flags.labels ?? '',
    '--event-label',
    flags.eventLabel ?? '',
    '--pr-state',
    flags.prState ?? 'open',
    '--pr-number',
    flags.prNumber ?? '12',
  ]);

describe('preview lifecycle decisions', () => {
  const cases = [
    {
      name: 'opened ready PR creates',
      flags: { action: 'opened', draft: false },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'opened draft without wip deletes',
      flags: { action: 'opened', draft: true },
      decision: 'delete',
      reason: 'draft_without_wip',
      exit: 0,
    },
    {
      name: 'opened draft with wip creates',
      flags: { action: 'opened', draft: true, labels: 'wip' },
      decision: 'create',
      reason: 'draft_with_wip',
      exit: 0,
    },
    {
      name: 'reopened ready PR creates',
      flags: { action: 'reopened', draft: false },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'reopened draft without wip deletes',
      flags: { action: 'reopened', draft: true, labels: 'needs-review' },
      decision: 'delete',
      reason: 'draft_without_wip',
      exit: 0,
    },
    {
      name: 'reopened draft with wip creates',
      flags: { action: 'reopened', draft: true, labels: 'wip' },
      decision: 'create',
      reason: 'draft_with_wip',
      exit: 0,
    },
    {
      name: 'ready_for_review creates',
      flags: { action: 'ready_for_review', draft: false },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'converted_to_draft without wip deletes',
      flags: { action: 'converted_to_draft', draft: true },
      decision: 'delete',
      reason: 'converted_to_draft_without_wip',
      exit: 0,
    },
    {
      name: 'converted_to_draft with wip creates',
      flags: { action: 'converted_to_draft', draft: true, labels: 'wip' },
      decision: 'create',
      reason: 'draft_with_wip',
      exit: 0,
    },
    {
      name: 'labeled wip on draft creates',
      flags: {
        action: 'labeled',
        draft: true,
        labels: 'wip',
        eventLabel: 'wip',
      },
      decision: 'create',
      reason: 'draft_with_wip',
      exit: 0,
    },
    {
      name: 'labeled wip on ready PR creates',
      flags: {
        action: 'labeled',
        draft: false,
        labels: 'wip',
        eventLabel: 'wip',
      },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'labeled other on draft without wip skips',
      flags: {
        action: 'labeled',
        draft: true,
        labels: 'automerge',
        eventLabel: 'automerge',
      },
      decision: 'skip',
      reason: 'labeled_other',
      exit: 0,
    },
    {
      name: 'unlabeled wip on draft deletes both',
      flags: {
        action: 'unlabeled',
        draft: true,
        labels: '',
        eventLabel: 'wip',
      },
      decision: 'delete',
      reason: 'unlabeled_wip_on_draft',
      exit: 0,
    },
    {
      name: 'unlabeled wip on ready PR creates',
      flags: {
        action: 'unlabeled',
        draft: false,
        labels: '',
        eventLabel: 'wip',
      },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'unlabeled other on draft without wip skips',
      flags: {
        action: 'unlabeled',
        draft: true,
        labels: '',
        eventLabel: 'needs-review',
      },
      decision: 'skip',
      reason: 'unlabeled_other',
      exit: 0,
    },
    {
      name: 'synchronize ready PR creates',
      flags: { action: 'synchronize', draft: false },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'synchronize draft with wip creates',
      flags: { action: 'synchronize', draft: true, labels: 'wip' },
      decision: 'create',
      reason: 'draft_with_wip',
      exit: 0,
    },
    {
      name: 'synchronize draft without wip deletes',
      flags: { action: 'synchronize', draft: true },
      decision: 'delete',
      reason: 'draft_without_wip',
      exit: 0,
    },
    {
      name: 'closed ready PR deletes',
      flags: { action: 'closed', draft: false, prState: 'closed' },
      decision: 'delete',
      reason: 'closed',
      exit: 0,
    },
    {
      name: 'closed draft without wip deletes',
      flags: { action: 'closed', draft: true, prState: 'closed' },
      decision: 'delete',
      reason: 'closed',
      exit: 0,
    },
    {
      name: 'closed draft with wip deletes',
      flags: {
        action: 'closed',
        draft: true,
        labels: 'wip',
        prState: 'closed',
      },
      decision: 'delete',
      reason: 'closed',
      exit: 0,
    },
    {
      name: 'push for ready PR creates',
      flags: { event: 'push', action: '', draft: false },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'push for draft without wip deletes',
      flags: { event: 'push', action: '', draft: true },
      decision: 'delete',
      reason: 'draft_without_wip',
      exit: 0,
    },
    {
      name: 'workflow_dispatch provision for ready PR creates',
      flags: {
        event: 'workflow_dispatch',
        action: '',
        draft: false,
      },
      decision: 'create',
      reason: 'ready_pr',
      exit: 0,
    },
    {
      name: 'workflow_dispatch provision for draft without wip deletes',
      flags: {
        event: 'workflow_dispatch',
        action: '',
        draft: true,
      },
      decision: 'delete',
      reason: 'draft_without_wip',
      exit: 0,
    },
    {
      name: 'workflow_dispatch provision for closed PR fails',
      flags: {
        event: 'workflow_dispatch',
        action: '',
        prState: 'closed',
        draft: false,
      },
      decision: 'fail',
      reason: 'pr_not_open',
      exit: 1,
    },
    {
      name: 'workflow_dispatch provision without PR number fails',
      flags: {
        event: 'workflow_dispatch',
        action: '',
        prNumber: '',
        draft: false,
      },
      decision: 'fail',
      reason: 'missing_pr_number',
      exit: 1,
    },
    {
      name: 'WIP is case-sensitive so WIP label does not count',
      flags: { action: 'opened', draft: true, labels: 'WIP' },
      decision: 'delete',
      reason: 'draft_without_wip',
      exit: 0,
    },
  ];

  for (const testCase of cases) {
    it(testCase.name, () => {
      const result = decide(testCase.flags);
      const output = parse(result.stdout);
      assert.equal(result.status, testCase.exit, result.stderr);
      assert.equal(output.decision, testCase.decision);
      assert.equal(output.reason, testCase.reason);
    });
  }
});

describe('Clerk test-key preflight', () => {
  const secret = 'sk_test_preview_secret_value';
  const publishable = 'pk_test_preview_publishable_value';

  const validate = (env) => run(['validate-clerk-keys'], env);

  it('accepts sk_test_ and pk_test_ prefixes', () => {
    const result = validate({
      CLERK_TEST_SECRET_KEY: secret,
      CLERK_TEST_PUBLISHABLE_KEY: publishable,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).ok, 'true');
  });

  it('fails when the secret is missing', () => {
    const result = validate({
      CLERK_TEST_SECRET_KEY: '',
      CLERK_TEST_PUBLISHABLE_KEY: publishable,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /CLERK_TEST_SECRET_KEY is missing/);
    assert.equal(parse(result.stdout).ok, 'false');
  });

  it('fails when the publishable key is missing', () => {
    const result = validate({
      CLERK_TEST_SECRET_KEY: secret,
      CLERK_TEST_PUBLISHABLE_KEY: '   ',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /CLERK_TEST_PUBLISHABLE_KEY is missing/);
  });

  it('fails when the secret is not sk_test_', () => {
    const result = validate({
      CLERK_TEST_SECRET_KEY: 'sk_prod_not_a_real_prefix',
      CLERK_TEST_PUBLISHABLE_KEY: publishable,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must start with sk_test_/);
  });

  it('fails when the publishable key is not pk_test_', () => {
    const result = validate({
      CLERK_TEST_SECRET_KEY: secret,
      CLERK_TEST_PUBLISHABLE_KEY: 'pk_prod_not_a_real_prefix',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must start with pk_test_/);
  });

  it('fails on sk_live without printing the value', () => {
    const live = 'sk_live_must_never_be_logged';
    const result = validate({
      CLERK_TEST_SECRET_KEY: live,
      CLERK_TEST_PUBLISHABLE_KEY: publishable,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Live Clerk keys are not allowed/);
    assert.doesNotMatch(result.stdout, /sk_live/);
    assert.doesNotMatch(result.stderr, /sk_live_must_never_be_logged/);
    assert.doesNotMatch(result.stdout, /sk_live_must_never_be_logged/);
  });

  it('fails on pk_live without printing the value', () => {
    const live = 'pk_live_must_never_be_logged';
    const result = validate({
      CLERK_TEST_SECRET_KEY: secret,
      CLERK_TEST_PUBLISHABLE_KEY: live,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Live Clerk keys are not allowed/);
    assert.doesNotMatch(result.stderr, /pk_live_must_never_be_logged/);
    assert.doesNotMatch(result.stdout, /pk_live_must_never_be_logged/);
  });
});

describe('Neon branch cap', () => {
  const cap = (branchNames, target) =>
    run([
      'neon-cap',
      '--branches',
      branchNames.join(','),
      '--target',
      target,
      '--cap',
      '10',
    ]);

  it('creates when under the cap and the target is absent', () => {
    const names = [
      'production',
      'staging',
      'dev',
      'cloud-environments',
      'preview-seed',
      'preview/pr-1',
      'preview/pr-2',
      'preview/pr-3',
    ];
    const result = cap(names, 'preview/pr-12');
    assert.equal(result.status, 0, result.stderr);
    const output = parse(result.stdout);
    assert.equal(output.action, 'create');
    assert.equal(output.count, '8');
  });

  it('fails at 10 branches and does not skip to a staging copy', () => {
    const names = [
      'production',
      'staging',
      'dev',
      'cloud-environments',
      'preview-seed',
      'preview/pr-1',
      'preview/pr-2',
      'preview/pr-3',
      'preview/pr-4',
      'preview/pr-5',
    ];
    const result = cap(names, 'preview/pr-12');
    assert.equal(result.status, 1, result.stderr);
    const output = parse(result.stdout);
    assert.equal(output.action, 'fail_cap');
    assert.equal(output.count, '10');
    assert.match(
      result.stderr,
      /Refusing to copy staging or keep its DATABASE_URL or Clerk keys/
    );
  });

  it('reuses an existing preview branch even at the cap', () => {
    const names = [
      'production',
      'staging',
      'dev',
      'cloud-environments',
      'preview-seed',
      'preview/pr-1',
      'preview/pr-2',
      'preview/pr-3',
      'preview/pr-4',
      'preview/pr-12',
    ];
    const result = cap(names, 'preview/pr-12');
    assert.equal(result.status, 0, result.stderr);
    const output = parse(result.stdout);
    assert.equal(output.action, 'reuse');
    assert.equal(output.count, '10');
  });
});

describe('seed target guards', () => {
  const secret = 'sk_test_preview_secret_value';
  const publishable = 'pk_test_preview_publishable_value';
  const neonUrl =
    'postgresql://user:pass@ep-seed-abc.us-east-1.aws.neon.tech/ploutizo?sslmode=require';

  const validate = (env) =>
    run(
      [
        'validate-seed-target',
        '--branch',
        env.branch ?? 'preview-seed',
        ...(env.expectedHost ? ['--expected-host', env.expectedHost] : []),
      ],
      {
        CLERK_TEST_SECRET_KEY: env.secret ?? secret,
        CLERK_TEST_PUBLISHABLE_KEY: env.publishable ?? publishable,
        DATABASE_URL: env.databaseUrl ?? neonUrl,
      }
    );

  it('accepts preview-seed on a Neon host with test keys', () => {
    const result = validate({});
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).ok, 'true');
  });

  it('aborts production, staging, and cloud-environments branch names', () => {
    for (const branch of ['production', 'staging', 'cloud-environments']) {
      const result = validate({ branch });
      assert.equal(result.status, 1, branch);
      assert.match(result.stderr, /preview-seed/);
    }
  });

  it('aborts a production-looking database host', () => {
    const result = validate({
      databaseUrl:
        'postgresql://user:pass@ep-production-xyz.us-east-1.aws.neon.tech/ploutizo',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /production, staging, or cloud-environments/);
  });

  it('aborts live Clerk keys before seeding', () => {
    const live = 'sk_live_seed_must_not_log';
    const result = validate({ secret: live });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Live Clerk keys are not allowed/);
    assert.doesNotMatch(result.stderr, /sk_live_seed_must_not_log/);
  });

  it('accepts a DATABASE_URL host that matches preview-seed', () => {
    const result = validate({
      expectedHost: 'ep-seed-abc.us-east-1.aws.neon.tech',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).ok, 'true');
  });

  it('aborts when DATABASE_URL host is not the preview-seed compute', () => {
    const result = validate({
      expectedHost: 'ep-production-xyz.us-east-1.aws.neon.tech',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /does not match the preview-seed compute host/);
  });
});

describe('Railway preview environment name guards', () => {
  const validate = (flags) =>
    run([
      'validate-railway-env',
      '--name',
      flags.name ?? '',
      '--copy-from',
      flags.copyFrom ?? 'staging',
      '--prefix',
      flags.prefix ?? 'ploutizo-pr',
    ]);

  it('accepts ploutizo-pr-<digits>', () => {
    const result = validate({ name: 'ploutizo-pr-12' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).ok, 'true');
  });

  it('rejects production and staging', () => {
    for (const name of ['production', 'staging', 'Production']) {
      const result = validate({ name });
      assert.equal(result.status, 1, name);
      assert.match(result.stderr, /must not be production or staging/);
    }
  });

  it('rejects names that do not match prefix-digits', () => {
    for (const name of [
      'ploutizo-pr',
      'ploutizo-pr-12a',
      'other-pr-12',
      'ploutizo-pr-12-extra',
    ]) {
      const result = validate({ name });
      assert.equal(result.status, 1, name);
      assert.match(result.stderr, /must match ploutizo-pr-<digits>/);
    }
  });

  it('uses the configured prefix', () => {
    const result = validate({
      name: 'preview-env-7',
      prefix: 'preview-env',
    });
    assert.equal(result.status, 0, result.stderr);
    const wrong = validate({
      name: 'ploutizo-pr-7',
      prefix: 'preview-env',
    });
    assert.equal(wrong.status, 1);
  });

  it('rejects a name that equals copy-from even when it matches the prefix', () => {
    const result = validate({
      name: 'ploutizo-pr-12',
      copyFrom: 'ploutizo-pr-12',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must not match the copy-from environment/);
  });
});

describe('Neon preview branch name guards', () => {
  const validate = (flags) =>
    run([
      'validate-neon-branch',
      '--branch',
      flags.branch ?? '',
      '--allow-seed',
      flags.allowSeed ? 'true' : 'false',
    ]);

  it('accepts preview/pr-<digits>', () => {
    const result = validate({ branch: 'preview/pr-12' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).ok, 'true');
  });

  it('accepts preview-seed only on the recreate path', () => {
    const seed = validate({ branch: 'preview-seed', allowSeed: true });
    assert.equal(seed.status, 0, seed.stderr);
    const prPath = validate({ branch: 'preview-seed' });
    assert.equal(prPath.status, 1);
    assert.match(prPath.stderr, /preview\/pr-<digits>/);
  });

  it('rejects production, staging, cloud-environments, and dev', () => {
    for (const branch of [
      'production',
      'staging',
      'cloud-environments',
      'dev',
    ]) {
      const result = validate({ branch, allowSeed: true });
      assert.equal(result.status, 1, branch);
      assert.match(
        result.stderr,
        /must not be production, staging, cloud-environments, or dev/
      );
    }
  });

  it('rejects preview/pr without digits', () => {
    const result = validate({ branch: 'preview/pr-' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must be preview\/pr-<digits>/);
  });
});

describe('Railway error classification', () => {
  it('treats already-exists as reusable', () => {
    const result = run([
      'classify-railway-error',
      '--stderr',
      'Environment ploutizo-pr-12 already exists',
    ]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).kind, 'exists');
  });

  it('treats unauthorized and scope errors as auth', () => {
    for (const stderr of [
      'Error: Unauthorized',
      'token does not have workspace scope',
      '403 Forbidden',
    ]) {
      const result = run(['classify-railway-error', '--stderr', stderr]);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(parse(result.stdout).kind, 'auth');
    }
  });

  it('does not echo railway stderr that may contain secrets', () => {
    const secret = 'postgres://user:super-secret@host/ploutizo';
    const result = run(['classify-railway-error'], {
      RAILWAY_STDERR: `failed ${secret}`,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /super-secret/);
    assert.doesNotMatch(result.stderr, /super-secret/);
    assert.doesNotMatch(result.stdout, /postgres:\/\//);
    assert.doesNotMatch(result.stderr, /postgres:\/\//);
  });
});

describe('Railway and Neon scripts fail closed before calling CLIs', () => {
  const withFakeRailway = (runCase) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'preview-guard-'));
    const marker = path.join(dir, 'called');
    const bin = path.join(dir, 'railway');
    writeFileSync(
      bin,
      `#!/usr/bin/env bash
echo called >> ${JSON.stringify(marker)}
echo '[]'
exit 0
`
    );
    chmodSync(bin, 0o755);
    return runCase({
      marker,
      env: {
        ...process.env,
        PATH: `${dir}${path.delimiter}${process.env.PATH}`,
        DELETE_WAIT_SECONDS: '0',
      },
    });
  };

  const runScript = (scriptName, args, env) =>
    spawnSync('bash', [path.join(scriptsDir, scriptName), ...args], {
      encoding: 'utf8',
      env,
    });

  it('delete-railway-pr-environment.sh does not call railway for forbidden names', () => {
    for (const name of [
      'production',
      'staging',
      'ploutizo-pr',
      'other-pr-12',
    ]) {
      withFakeRailway(({ marker, env }) => {
        const result = runScript(
          'delete-railway-pr-environment.sh',
          [name, 'project-id', 'staging'],
          env
        );
        assert.notEqual(result.status, 0, name);
        assert.equal(existsSync(marker), false, name);
      });
    }
  });

  it('ensure-railway-pr-environment.sh does not call railway for forbidden names', () => {
    for (const name of ['production', 'staging', 'staging-copy']) {
      withFakeRailway(({ marker, env }) => {
        const result = runScript(
          'ensure-railway-pr-environment.sh',
          [name, 'project-id', 'staging'],
          env
        );
        assert.notEqual(result.status, 0, name);
        assert.equal(existsSync(marker), false, name);
      });
    }
  });

  it('delete-railway-pr-environment.sh does not call railway when the name matches copy-from', () => {
    withFakeRailway(({ marker, env }) => {
      const result = runScript(
        'delete-railway-pr-environment.sh',
        ['ploutizo-pr-12', 'project-id', 'ploutizo-pr-12'],
        env
      );
      assert.notEqual(result.status, 0);
      assert.equal(existsSync(marker), false);
    });
  });

  it('delete-railway-pr-environment.sh calls railway for a matching PR env name', () => {
    withFakeRailway(({ marker, env }) => {
      const result = runScript(
        'delete-railway-pr-environment.sh',
        ['ploutizo-pr-12', 'project-id', 'staging'],
        env
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(existsSync(marker), true);
    });
  });

  it('a failed Railway environment listing exits non-zero instead of treating the env as absent', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'preview-list-fail-'));
    const bin = path.join(dir, 'railway');
    writeFileSync(
      bin,
      `#!/usr/bin/env bash
if [[ " $* " == *" --ephemeral "* ]]; then
  echo 'rate limited' >&2
  exit 1
fi
echo '[]'
exit 0
`
    );
    chmodSync(bin, 0o755);
    const result = runScript(
      'delete-railway-pr-environment.sh',
      ['ploutizo-pr-12', 'project-id', 'staging'],
      {
        ...process.env,
        PATH: `${dir}${path.delimiter}${process.env.PATH}`,
        DELETE_WAIT_SECONDS: '0',
      }
    );
    assert.notEqual(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /already absent/);
    assert.match(result.stderr, /railway CLI failed/);
  });

  it('ensure-railway-pr-environment.sh exits non-zero at the Neon branch cap', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'preview-cap-fail-'));
    writeFileSync(
      path.join(dir, 'railway'),
      `#!/usr/bin/env bash
echo '[]'
exit 0
`
    );
    writeFileSync(
      path.join(dir, 'curl'),
      `#!/usr/bin/env bash
echo '{"branches":[{"name":"production"},{"name":"staging"},{"name":"dev"},{"name":"cloud-environments"},{"name":"preview-seed"},{"name":"preview/pr-1"},{"name":"preview/pr-2"},{"name":"preview/pr-3"},{"name":"preview/pr-4"},{"name":"preview/pr-5"}]}'
exit 0
`
    );
    chmodSync(path.join(dir, 'railway'), 0o755);
    chmodSync(path.join(dir, 'curl'), 0o755);
    const result = runScript(
      'ensure-railway-pr-environment.sh',
      ['ploutizo-pr-12', 'project-id', 'staging'],
      {
        ...process.env,
        PATH: `${dir}${path.delimiter}${process.env.PATH}`,
        NEON_API_KEY: 'test-key',
        NEON_PROJECT_ID: 'test-project',
        NEON_BRANCH_NAME: 'preview/pr-12',
      }
    );
    assert.notEqual(result.status, 0, result.stderr);
    assert.match(
      result.stderr,
      /Refusing to copy staging or keep its DATABASE_URL or Clerk keys/
    );
    assert.doesNotMatch(result.stdout, /status=absent/);
    assert.doesNotMatch(result.stdout, /not copying staging/);
  });

  it('wire-preview-domains.sh rebuilds web when Clerk keys rotate and VITE_API_URL is already set', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'preview-wire-'));
    const log = path.join(dir, 'log');
    writeFileSync(
      path.join(dir, 'railway'),
      `#!/usr/bin/env bash
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
if [[ "$*" == *"domain list"* ]]; then
  echo '{"domains":[{"domain":"api-ploutizo-pr-12.up.railway.app","type":"service"},{"domain":"web-ploutizo-pr-12.up.railway.app","type":"service"}]}'
  exit 0
fi
if [[ "$*" == *"variable list"* ]]; then
  echo '{"VITE_API_URL":"https://api-ploutizo-pr-12.up.railway.app","VITE_CLERK_PUBLISHABLE_KEY":"pk_test_old"}'
  exit 0
fi
exit 0
`
    );
    chmodSync(path.join(dir, 'railway'), 0o755);
    const result = runScript('wire-preview-domains.sh', [], {
      ...process.env,
      PATH: `${dir}${path.delimiter}${process.env.PATH}`,
      RAILWAY_PROJECT_ID: 'project-id',
      RAILWAY_ENVIRONMENT_NAME: 'ploutizo-pr-12',
      API_SERVICE_ID: 'api-service',
      WEB_SERVICE_ID: 'web-service',
      PR_NUMBER: '12',
      CLERK_TEST_PUBLISHABLE_KEY: 'pk_test_new',
    });
    assert.equal(result.status, 0, result.stderr);
    const logged = readFileSync(log, 'utf8');
    assert.match(logged, /redeploy/);
    assert.doesNotMatch(logged, /variable set/);
    assert.doesNotMatch(result.stdout, /pk_test_/);
    assert.doesNotMatch(result.stderr, /pk_test_/);
  });

  it('assert-neon-branch.sh allows preview/pr digits and preview-seed on recreate', () => {
    const prOk = runScript('assert-neon-branch.sh', ['pr', 'preview/pr-12'], {
      ...process.env,
    });
    assert.equal(prOk.status, 0, prOk.stderr);
    const seedOk = runScript(
      'assert-neon-branch.sh',
      ['seed', 'preview-seed'],
      { ...process.env }
    );
    assert.equal(seedOk.status, 0, seedOk.stderr);
  });

  it('assert-neon-branch.sh rejects production, staging, cloud-environments, and dev', () => {
    for (const branch of [
      'production',
      'staging',
      'cloud-environments',
      'dev',
    ]) {
      const result = runScript('assert-neon-branch.sh', ['seed', branch], {
        ...process.env,
      });
      assert.notEqual(result.status, 0, branch);
    }
    const seedOnPr = runScript(
      'assert-neon-branch.sh',
      ['pr', 'preview-seed'],
      { ...process.env }
    );
    assert.notEqual(seedOnPr.status, 0);
  });
});

describe('preview-seed bootstrap loads catalog and journal before Ada seed', () => {
  const writeMigrations = (files) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'preview-seed-sql-'));
    mkdirSync(path.join(dir, 'meta'));
    for (const [name, contents] of Object.entries(files)) {
      writeFileSync(path.join(dir, name), contents);
    }
    return dir;
  };

  const catalogMigration = (ids) => `CREATE TABLE "financial_institutions" (
	"id" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
INSERT INTO "financial_institutions" ("id") VALUES
${ids.map((id) => `\t('${id}')`).join(',\n')};
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "institution_id" text;
`;

  it('loads catalog ids from 0002 and journal hashes from the migrator rule', () => {
    const firstSql = 'CREATE TABLE "one" ();\n';
    const secondSql = catalogMigration(['alpha', 'td']);
    const dir = writeMigrations({
      '0000_one.sql': firstSql,
      '0002_financial_institution_catalog.sql': secondSql,
      'meta/_journal.json': JSON.stringify({
        version: '7',
        dialect: 'postgresql',
        entries: [
          {
            idx: 0,
            version: '7',
            when: 11,
            tag: '0000_one',
            breakpoints: true,
          },
          {
            idx: 2,
            version: '7',
            when: 22,
            tag: '0002_financial_institution_catalog',
            breakpoints: true,
          },
        ],
      }),
    });
    const result = run(['preview-seed-bootstrap', '--migrations-dir', dir]);
    assert.equal(result.status, 0, result.stderr);
    const out = parse(result.stdout);
    assert.equal(out.ok, 'true');
    assert.equal(out.catalog_ids, 'alpha,td');
    assert.equal(out.catalog_conflict, 'do_nothing');
    assert.equal(out.load_order, 'catalog,journal');
    assert.equal(out.journal_schema, 'drizzle');
    assert.equal(out.journal_table, '__drizzle_migrations');
    assert.equal(out.journal_count, '2');
    assert.equal(
      out.journal_hashes,
      [
        createHash('sha256').update(firstSql).digest('hex'),
        createHash('sha256').update(secondSql).digest('hex'),
      ].join(',')
    );
    assert.equal(out.journal_created_at, '11,22');
  });

  it('sources catalog ids from the repo 0002 file, not a copied list', () => {
    const catalogSql = readFileSync(
      path.join(drizzleDir, '0002_financial_institution_catalog.sql'),
      'utf8'
    );
    const journal = JSON.parse(
      readFileSync(path.join(drizzleDir, 'meta/_journal.json'), 'utf8')
    );
    const insert = catalogSql
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .find((statement) =>
        /^INSERT INTO\s+"financial_institutions"/i.test(statement)
      );
    const expectedIds = [...insert.matchAll(/'([^']+)'/g)].map(
      (match) => match[1]
    );
    const result = run([
      'preview-seed-bootstrap',
      '--migrations-dir',
      drizzleDir,
    ]);
    assert.equal(result.status, 0, result.stderr);
    const out = parse(result.stdout);
    assert.equal(out.catalog_ids, expectedIds.join(','));
    assert.equal(out.journal_count, String(journal.entries.length));
    assert.ok(expectedIds.includes('td'));
  });

  it('apply refuses production DATABASE_URL before opening neon', () => {
    const dir = writeMigrations({
      '0002_financial_institution_catalog.sql': catalogMigration(['td']),
      'meta/_journal.json': JSON.stringify({
        version: '7',
        dialect: 'postgresql',
        entries: [],
      }),
    });
    const result = run(
      [
        'apply-preview-seed-bootstrap',
        '--migrations-dir',
        dir,
        '--branch',
        'preview-seed',
      ],
      {
        DATABASE_URL:
          'postgres://u:p@ep-production-x.c-5.us-east-1.aws.neon.tech/ploutizo',
        CLERK_TEST_SECRET_KEY: 'sk_test_x',
        CLERK_TEST_PUBLISHABLE_KEY: 'pk_test_x',
      }
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /production, staging, or cloud-environments/);
  });
});

describe('recreate-preview-seed loads real neon, drizzle, and workflow files', () => {
  const previewSeedUrl =
    'postgres://u:p@ep-autumn-bread-xxxx.c-5.us-east-1.aws.neon.tech/neondb';
  const clerkEnv = {
    DATABASE_URL: previewSeedUrl,
    CLERK_TEST_SECRET_KEY: 'sk_test_x',
    CLERK_TEST_PUBLISHABLE_KEY: 'pk_test_x',
  };

  it('loadNeonPool returns the real Pool constructor and settable neonConfig', () => {
    assert.equal(typeof globalThis.WebSocket, 'function');
    const driver = loadNeonPool();
    assert.equal(driver.ok, true, driver.error);
    assert.equal(typeof driver.Pool, 'function');
    assert.ok(driver.Pool.prototype);
    assert.ok(driver.neonConfig);
    driver.neonConfig.webSocketConstructor = globalThis.WebSocket;
    assert.equal(driver.neonConfig.webSocketConstructor, globalThis.WebSocket);
  });

  it('require() of CJS neon has named neonConfig; import() of that path does not', async () => {
    const resolved = requireFromDb.resolve('@neondatabase/serverless');
    assert.match(resolved, /@neondatabase\/serverless\/index\.js$/);
    const cjs = requireFromDb(resolved);
    assert.equal(typeof cjs.Pool, 'function');
    assert.ok(cjs.neonConfig);
    const imported = await import(pathToFileURL(resolved).href);
    assert.equal(imported.neonConfig, undefined);
    assert.equal(typeof imported.default.neonConfig, 'function');
    const unwrapped = neonDriverFromModule(imported);
    assert.equal(unwrapped.ok, true, unwrapped.error);
    assert.equal(typeof unwrapped.Pool, 'function');
    assert.ok(unwrapped.neonConfig);
    const esm = await import(
      pathToFileURL(resolved.replace(/index\.js$/, 'index.mjs')).href
    );
    assert.equal(typeof esm.Pool, 'function');
    assert.ok(esm.neonConfig);
  });

  it('reads 0002 and _journal.json from the workflow working-directory paths', () => {
    const catalogPath = path.join(
      workflowMigrationsDir,
      '0002_financial_institution_catalog.sql'
    );
    const journalPath = path.join(workflowMigrationsDir, 'meta/_journal.json');
    const catalog = readFileSync(path.join(repoRoot, catalogPath));
    const journal = JSON.parse(
      readFileSync(path.join(repoRoot, journalPath), 'utf8')
    );
    assert.match(catalog.toString(), /INSERT INTO\s+"financial_institutions"/);
    assert.ok(Array.isArray(journal.entries));
    assert.ok(journal.entries.length > 0);
    const result = run(
      ['preview-seed-bootstrap', '--migrations-dir', workflowMigrationsDir],
      {},
      { cwd: repoRoot }
    );
    assert.equal(result.status, 0, result.stderr);
    const out = parse(result.stdout);
    assert.equal(out.ok, 'true');
    assert.equal(out.journal_count, String(journal.entries.length));
    assert.match(out.catalog_ids, /\btd\b/);
  });

  it('journal hashes match drizzle-orm/migrator sha256 of each SQL file', () => {
    const { readMigrationFiles } = requireFromDb('drizzle-orm/migrator');
    assert.equal(typeof readMigrationFiles, 'function');
    const drizzleMigrations = readMigrationFiles({
      migrationsFolder: drizzleDir,
    });
    const ours = buildPreviewSeedBootstrap(drizzleDir);
    assert.equal(ours.ok, true, ours.error);
    assert.equal(ours.journalEntries.length, drizzleMigrations.length);
    assert.ok(drizzleMigrations.length > 0);
    for (const [index, entry] of ours.journalEntries.entries()) {
      const query = readFileSync(
        path.join(drizzleDir, `${entry.tag}.sql`)
      ).toString();
      assert.equal(
        entry.hash,
        createHash('sha256').update(query).digest('hex')
      );
      assert.equal(entry.hash, drizzleMigrations[index].hash);
      assert.equal(entry.createdAt, drizzleMigrations[index].folderMillis);
    }
  });

  it('apply --dry-run binds neon and reads workflow files without opening a pool', () => {
    const planned = run(
      ['preview-seed-bootstrap', '--migrations-dir', workflowMigrationsDir],
      {},
      { cwd: repoRoot }
    );
    assert.equal(planned.status, 0, planned.stderr);
    const hashes = parse(planned.stdout).journal_hashes;
    const result = run(
      [
        'apply-preview-seed-bootstrap',
        '--branch',
        'preview-seed',
        '--migrations-dir',
        workflowMigrationsDir,
        '--dry-run',
        '--applied-hashes',
        hashes,
      ],
      clerkEnv,
      { cwd: repoRoot }
    );
    assert.equal(result.status, 0, result.stderr);
    const out = parse(result.stdout);
    assert.equal(out.ok, 'true');
    assert.equal(out.dry_run, 'true');
    assert.equal(out.neon_pool, 'ok');
    assert.equal(out.load_order, 'catalog,journal');
    assert.match(out.catalog_ids, /\btd\b/);
    assert.ok(Number(out.journal_count) > 0);
  });
});

describe('catalog insert matches the target financial_institutions schema', () => {
  const catalogSqlPath = path.join(
    drizzleDir,
    '0002_financial_institution_catalog.sql'
  );

  it('inserts id and types display names when name is NOT NULL', async () => {
    const catalog = catalogInsertFromMigrationSql(
      readFileSync(catalogSqlPath, 'utf8')
    );
    assert.equal(catalog.ok, true, catalog.error);
    assert.equal(catalogRequiresName([{ is_nullable: 'NO' }]), true);
    const loaded = await loadInstitutionNames();
    assert.equal(loaded.ok, true, loaded.error);
    const insert = catalogInsertSql({
      ids: catalog.ids,
      requireName: true,
      names: loaded.names,
    });
    assert.equal(insert.ok, true, insert.error);
    assert.match(
      insert.sql,
      /INSERT INTO "financial_institutions" \("id", "name"\) VALUES/
    );
    assert.match(insert.sql, /ON CONFLICT DO NOTHING/);
    for (const id of catalog.ids) {
      assert.equal(typeof loaded.names[id], 'string');
      assert.match(
        insert.sql,
        new RegExp(`\\('${id}', '${loaded.names[id]}'\\)`)
      );
    }
    assert.doesNotMatch(insert.sql, /\([^)]*null\)/i);
  });

  it('inserts id only when the name column is absent or nullable', () => {
    const catalog = catalogInsertFromMigrationSql(
      readFileSync(catalogSqlPath, 'utf8')
    );
    assert.equal(catalog.ok, true, catalog.error);
    assert.equal(catalogRequiresName([]), false);
    assert.equal(catalogRequiresName([{ is_nullable: 'YES' }]), false);
    const insert = catalogInsertSql({
      ids: catalog.ids,
      requireName: false,
    });
    assert.equal(insert.ok, true, insert.error);
    assert.match(
      insert.sql,
      /INSERT INTO "financial_institutions" \("id"\) VALUES/
    );
    assert.doesNotMatch(
      insert.sql,
      /INSERT INTO "financial_institutions" \("id", "name"\)/
    );
    assert.match(insert.sql, /ON CONFLICT DO NOTHING/);
    for (const id of catalog.ids) {
      assert.match(insert.sql, new RegExp(`\\('${id}'\\)`));
    }
  });
});

describe('preview-seed bootstrap records only production journal hashes', () => {
  const writeMigrations = (files) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'preview-seed-hash-'));
    mkdirSync(path.join(dir, 'meta'));
    for (const [name, contents] of Object.entries(files)) {
      writeFileSync(path.join(dir, name), contents);
    }
    return dir;
  };

  const catalogMigration = (ids) => `CREATE TABLE "financial_institutions" (
	"id" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
INSERT INTO "financial_institutions" ("id") VALUES
${ids.map((id) => `\t('${id}')`).join(',\n')};
`;

  const clerkEnv = {
    DATABASE_URL:
      'postgres://u:p@ep-autumn-bread-xxxx.c-5.us-east-1.aws.neon.tech/neondb',
    CLERK_TEST_SECRET_KEY: 'sk_test_x',
    CLERK_TEST_PUBLISHABLE_KEY: 'pk_test_x',
  };

  it('seed records only prod journal hashes and leaves remaining checkout migrations pending', () => {
    const firstSql = 'CREATE TABLE "one" ();\n';
    const secondSql = catalogMigration(['td']);
    const dir = writeMigrations({
      '0000_one.sql': firstSql,
      '0002_financial_institution_catalog.sql': secondSql,
      'meta/_journal.json': JSON.stringify({
        version: '7',
        dialect: 'postgresql',
        entries: [
          {
            idx: 0,
            version: '7',
            when: 11,
            tag: '0000_one',
            breakpoints: true,
          },
          {
            idx: 2,
            version: '7',
            when: 22,
            tag: '0002_financial_institution_catalog',
            breakpoints: true,
          },
        ],
      }),
    });
    const firstHash = createHash('sha256').update(firstSql).digest('hex');
    const secondHash = createHash('sha256').update(secondSql).digest('hex');
    const result = run(
      [
        'apply-preview-seed-bootstrap',
        '--dry-run',
        '--branch',
        'preview-seed',
        '--migrations-dir',
        dir,
        '--applied-hashes',
        firstHash,
      ],
      clerkEnv
    );
    assert.equal(result.status, 0, result.stderr);
    const out = parse(result.stdout);
    assert.equal(out.journal_count, '1');
    assert.equal(out.journal_hashes, firstHash);
    assert.equal(out.pending_count, '1');
    assert.equal(out.pending_tags, '0002_financial_institution_catalog');
    assert.doesNotMatch(out.journal_hashes, new RegExp(secondHash));
  });

  it('records no journal rows when production has applied none, so checkout migrations remain pending', () => {
    const firstSql = 'CREATE TABLE "one" ();\n';
    const secondSql = catalogMigration(['td']);
    const dir = writeMigrations({
      '0000_one.sql': firstSql,
      '0002_financial_institution_catalog.sql': secondSql,
      'meta/_journal.json': JSON.stringify({
        version: '7',
        dialect: 'postgresql',
        entries: [
          {
            idx: 0,
            version: '7',
            when: 11,
            tag: '0000_one',
            breakpoints: true,
          },
          {
            idx: 2,
            version: '7',
            when: 22,
            tag: '0002_financial_institution_catalog',
            breakpoints: true,
          },
        ],
      }),
    });
    const result = run(
      [
        'apply-preview-seed-bootstrap',
        '--dry-run',
        '--branch',
        'preview-seed',
        '--migrations-dir',
        dir,
        '--applied-hashes',
        '',
      ],
      clerkEnv
    );
    assert.equal(result.status, 0, result.stderr);
    const out = parse(result.stdout);
    assert.equal(out.journal_count, '0');
    assert.equal(out.pending_count, '2');
    assert.match(out.pending_tags, /0000_one/);
    assert.match(out.pending_tags, /0002_financial_institution_catalog/);
  });

  it('apply-preview-seed-bootstrap without production hashes exits non-zero', () => {
    const dir = writeMigrations({
      '0002_financial_institution_catalog.sql': catalogMigration(['td']),
      'meta/_journal.json': JSON.stringify({
        version: '7',
        dialect: 'postgresql',
        entries: [],
      }),
    });
    const result = run(
      [
        'apply-preview-seed-bootstrap',
        '--dry-run',
        '--branch',
        'preview-seed',
        '--migrations-dir',
        dir,
      ],
      clerkEnv
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /applied-hashes/);
  });

  it('list-applied-migrations without DATABASE_URL exits non-zero', () => {
    const result = run(['list-applied-migrations'], { DATABASE_URL: '' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /DATABASE_URL/);
  });

  it('reads applied hashes from journal rows and ignores blanks', () => {
    assert.deepEqual(
      appliedHashesFromRows([
        { hash: 'aaa' },
        { hash: 'bbb' },
        { hash: 'aaa' },
        { hash: '  ' },
        {},
      ]),
      ['aaa', 'bbb']
    );
    assert.deepEqual(appliedHashesFromRows([]), []);
  });
});

describe('preview database provision wait is fail-closed', () => {
  it('is ready only after provision succeeded for this head', () => {
    const headSha = 'abc123';
    const ready = previewDatabaseProvisionState({
      headSha,
      runs: [
        {
          databaseId: 9,
          headSha,
          status: 'completed',
          createdAt: '2026-12-07T01:00:00Z',
        },
      ],
      jobsByRunId: {
        9: [
          { name: 'Detect preview lifecycle', conclusion: 'success' },
          { name: 'Provision preview database', conclusion: 'success' },
        ],
      },
    });
    assert.equal(ready.status, 'ready');
  });

  it('errors when provision failed for this head even if an older run succeeded', () => {
    const headSha = 'abc123';
    const failed = previewDatabaseProvisionState({
      headSha,
      runs: [
        {
          databaseId: 2,
          headSha,
          status: 'completed',
          createdAt: '2026-12-07T02:00:00Z',
        },
        {
          databaseId: 1,
          headSha,
          status: 'completed',
          createdAt: '2026-12-07T01:00:00Z',
        },
      ],
      jobsByRunId: {
        1: [{ name: 'Provision preview database', conclusion: 'success' }],
        2: [{ name: 'Provision preview database', conclusion: 'failure' }],
      },
    });
    assert.equal(failed.status, 'error');
    assert.match(failed.error, /failure/);
  });

  it('waits when this head has no completed provision yet', () => {
    const waiting = previewDatabaseProvisionState({
      headSha: 'abc123',
      runs: [
        {
          databaseId: 3,
          headSha: 'other',
          status: 'completed',
          createdAt: '2026-12-07T01:00:00Z',
        },
      ],
      jobsByRunId: {
        3: [{ name: 'Provision preview database', conclusion: 'success' }],
      },
    });
    assert.equal(waiting.status, 'waiting');
  });

  it('wait-preview-database without a head sha exits non-zero', () => {
    const result = run(['wait-preview-database', '--repo', 'owner/repo'], {
      HEAD_SHA: '',
      REPO: '',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--head/);
  });
});

describe('preview web rebuild follows Clerk key rotation', () => {
  it('rebuilds when Clerk keys differ even if VITE_API_URL already matches', () => {
    assert.equal(
      previewWebNeedsRebuild({
        currentApiUrl: 'https://api-ploutizo-pr-12.up.railway.app',
        expectedApiUrl: 'https://api-ploutizo-pr-12.up.railway.app',
        currentClerkKey: 'pk_test_old',
        expectedClerkKey: 'pk_test_new',
      }),
      true
    );
  });

  it('does not rebuild when API URL and Clerk keys already match', () => {
    assert.equal(
      previewWebNeedsRebuild({
        currentApiUrl: 'https://api-ploutizo-pr-12.up.railway.app',
        expectedApiUrl: 'https://api-ploutizo-pr-12.up.railway.app',
        currentClerkKey: 'pk_test_same',
        expectedClerkKey: 'pk_test_same',
      }),
      false
    );
  });

  it('preview-web-rebuild reports rebuild=true without printing keys', () => {
    const result = run([
      'preview-web-rebuild',
      '--current-api',
      'https://api-ploutizo-pr-12.up.railway.app',
      '--expected-api',
      'https://api-ploutizo-pr-12.up.railway.app',
      '--current-clerk',
      'pk_test_old',
      '--expected-clerk',
      'pk_test_new',
    ]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parse(result.stdout).rebuild, 'true');
    assert.doesNotMatch(result.stdout, /pk_test_/);
    assert.doesNotMatch(result.stderr, /pk_test_/);
  });
});
