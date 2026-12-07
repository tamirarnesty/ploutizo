import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const script = fileURLToPath(
  new URL('./preview-lifecycle.mjs', import.meta.url)
);

const run = (args, extraEnv = {}) => {
  const env = { ...process.env, ...extraEnv };
  delete env.GITHUB_OUTPUT;
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env,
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

  it('skips create at 10 branches, comments, and does not delete', () => {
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
    assert.equal(result.status, 0, result.stderr);
    const output = parse(result.stdout);
    assert.equal(output.action, 'skip_cap');
    assert.equal(output.count, '10');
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
});
