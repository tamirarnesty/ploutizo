#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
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

const isTruthy = (value) => value === true || value === 'true' || value === '1';

const hasWip = (labels) => labels.includes(WIP_LABEL);

const writeOutput = (pairs) => {
  const lines = Object.entries(pairs).map(([key, value]) => `${key}=${value}`);
  console.log(lines.join('\n'));
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    appendFileSync(githubOutput, `${lines.join('\n')}\n`);
  }
};

const failWith = (pairs, message) => {
  if (message) {
    console.error(message);
  }
  writeOutput(pairs);
  process.exitCode = 1;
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
  const draft = isTruthy(isDraft);
  const state = (prState || 'open').toLowerCase();
  const labelList = Array.isArray(labels) ? labels : splitList(labels);
  const wip = hasWip(labelList);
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

  if (event === 'workflow_dispatch') {
    if (!String(prNumber ?? '').trim()) {
      return { decision: 'fail', reason: 'missing_pr_number' };
    }
    if (state !== 'open') {
      return { decision: 'fail', reason: 'pr_not_open' };
    }
    return eligible
      ? { decision: 'create', reason: reasonForCreate }
      : { decision: 'skip', reason: 'draft_without_wip' };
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

  if (act === 'labeled') {
    if (eventLabel !== WIP_LABEL) {
      return { decision: 'skip', reason: 'labeled_other' };
    }
    return eligible
      ? { decision: 'create', reason: reasonForCreate }
      : { decision: 'skip', reason: 'draft_without_wip' };
  }

  if (
    act === 'opened' ||
    act === 'reopened' ||
    act === 'ready_for_review' ||
    act === 'synchronize' ||
    event === 'push'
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
  const looksForbidden =
    hostTokens.includes('production') ||
    hostTokens.includes('staging') ||
    host.includes('cloud-environments');
  if (looksForbidden) {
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
  const result = validateClerkTestKeys({
    secretKey: process.env.CLERK_TEST_SECRET_KEY,
    publishableKey: process.env.CLERK_TEST_PUBLISHABLE_KEY,
  });
  if (!result.ok) {
    failWith({ ok: 'false' }, result.error);
    return;
  }
  writeOutput({ ok: 'true' });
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
  const result = validateSeedTarget({
    secretKey: process.env.CLERK_TEST_SECRET_KEY,
    publishableKey: process.env.CLERK_TEST_PUBLISHABLE_KEY,
    databaseUrl: process.env.DATABASE_URL,
    branchName: args.branch,
  });
  if (!result.ok) {
    failWith({ ok: 'false' }, result.error);
    return;
  }
  writeOutput({ ok: 'true' });
};

const runClassifyRailwayError = (args) => {
  writeOutput({ kind: classifyRailwayError(args.stderr ?? '') });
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
      runClassifyRailwayError(args);
      return;
    default:
      console.error(
        'Usage: preview-lifecycle.mjs <decide|validate-clerk-keys|neon-cap|validate-seed-target|classify-railway-error>'
      );
      process.exitCode = 1;
  }
};

const isDirectRun = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === new URL(`file://${entry}`).href;
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main();
}
