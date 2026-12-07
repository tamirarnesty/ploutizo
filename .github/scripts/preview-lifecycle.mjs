#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const WIP_LABEL = 'wip';
const DEFAULT_CAP = 10;
const PREVIEW_SEED_BRANCH = 'preview-seed';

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

  if (act === 'converted_to_draft') {
    return wip
      ? { decision: 'skip', reason: 'converted_to_draft_with_wip' }
      : { decision: 'delete', reason: 'converted_to_draft_without_wip' };
  }

  if (act === 'unlabeled') {
    if (eventLabel !== WIP_LABEL) {
      return { decision: 'skip', reason: 'unlabeled_other' };
    }
    if (!draft) {
      return { decision: 'skip', reason: 'unlabeled_wip_on_ready' };
    }
    return { decision: 'delete', reason: 'unlabeled_wip_on_draft' };
  }

  if (act === 'labeled' && eventLabel !== WIP_LABEL) {
    return { decision: 'skip', reason: 'labeled_other' };
  }

  if (
    event === 'workflow_dispatch' ||
    act === 'labeled' ||
    act === 'opened' ||
    act === 'reopened' ||
    act === 'ready_for_review' ||
    act === 'synchronize'
  ) {
    return eligible
      ? { decision: 'create', reason: reasonForCreate }
      : { decision: 'skip', reason: 'draft_without_wip' };
  }

  return { decision: 'skip', reason: 'ignored_event' };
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
  return { ok: true };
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
    })
  );
};

const main = () => {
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
    case 'classify-railway-error':
      writeOutput({ kind: classifyRailwayError(args.stderr ?? '') });
      return;
    default:
      console.error(
        'Usage: preview-lifecycle.mjs <decide|validate-clerk-keys|neon-cap|validate-seed-target|classify-railway-error>'
      );
      process.exitCode = 1;
  }
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
