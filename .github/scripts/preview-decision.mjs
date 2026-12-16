/**
 * Pure decision helpers for the consolidated PR preview workflow
 * (.github/workflows/pr-preview.yml).
 *
 * This module only decides and validates; it never touches Neon, Railway,
 * or GitHub. The workflow performs the side effects, calling the CLI modes
 * at the bottom of this file (`decide`, `neon-decide`, `check-branch`,
 * `seed-preflight`) so the tested logic is the logic that runs.
 */
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const NEON_BRANCH_CAP = 10;

const PREVIEW_BRANCH_PATTERN = /^preview\/pr-[0-9]+$/;
const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];

export const isValidPreviewBranchName = (name) =>
  typeof name === 'string' && PREVIEW_BRANCH_PATTERN.test(name);

export const buildPreviewBranchName = (prNumber) => {
  const numeric =
    typeof prNumber === 'number' ||
    (typeof prNumber === 'string' && /^[0-9]+$/.test(prNumber))
      ? Number(prNumber)
      : NaN;
  return Number.isSafeInteger(numeric) && numeric > 0
    ? `preview/pr-${numeric}`
    : null;
};

/**
 * Route a lifecycle event to the provision job, the delete job, or skip.
 *
 * provision: the PR is open and either ready (not draft) or a draft with
 * the `wip` label. `labeled` provisions only when the added label is
 * `wip`; manual `workflow_dispatch` provision-pr always provisions.
 * delete: PR closed, converted to draft without `wip`, or `wip` removed
 * from a draft PR. Anything else skips.
 *
 * Fork PRs (head repo differs from the base repository, including a
 * missing head repo) always skip, on the event path and on manual
 * dispatch alike: this repo is public and provisioning would otherwise
 * wire untrusted fork code into the secrets-holding preview
 * environment. Non-closed events on a closed PR also skip; `closed`
 * itself still routes to delete for same-repo PRs.
 */
export const decideLifecycle = ({
  eventName,
  action,
  state = 'open',
  isDraft = false,
  hasWipLabel = false,
  addedLabel = null,
  removedLabel = null,
  dispatchAction = null,
  headRepoFullName = null,
  repository = null,
} = {}) => {
  if (headRepoFullName !== repository) {
    return 'skip';
  }
  if (eventName === 'workflow_dispatch') {
    return dispatchAction === 'provision-pr' ? 'provision' : 'skip';
  }
  if (eventName !== 'pull_request_target') {
    return 'skip';
  }
  if (action !== 'closed' && state !== 'open') {
    return 'skip';
  }
  switch (action) {
    case 'opened':
    case 'reopened':
    case 'ready_for_review':
      return !isDraft || hasWipLabel ? 'provision' : 'skip';
    case 'labeled':
      return addedLabel === 'wip' ? 'provision' : 'skip';
    case 'converted_to_draft':
      return hasWipLabel ? 'skip' : 'delete';
    case 'unlabeled':
      return removedLabel === 'wip' && isDraft ? 'delete' : 'skip';
    case 'closed':
      return 'delete';
    default:
      return 'skip';
  }
};

/**
 * Decide what to do about a `preview/pr-{N}` Neon branch, failing closed
 * when the branch list is unavailable or the project is at the branch cap
 * and the target branch does not already exist.
 */
export const decideBranchAction = ({
  branchNames,
  targetBranch,
  cap = NEON_BRANCH_CAP,
} = {}) => {
  const limit = Number.isSafeInteger(cap) && cap > 0 ? cap : NEON_BRANCH_CAP;
  if (!isValidPreviewBranchName(targetBranch)) {
    return { action: 'fail-closed', reason: 'invalid-target-branch' };
  }
  if (
    !Array.isArray(branchNames) ||
    branchNames.some((name) => typeof name !== 'string')
  ) {
    return { action: 'fail-closed', reason: 'branch-list-unavailable' };
  }
  if (branchNames.includes(targetBranch)) {
    return { action: 'reuse', reason: 'branch-exists' };
  }
  if (branchNames.length >= limit) {
    return { action: 'fail-closed', reason: 'branch-cap-reached' };
  }
  return { action: 'create', reason: 'branch-absent-under-cap' };
};

const withPoolerHost = (host) => {
  const [firstLabel, ...rest] = host.split('.');
  return rest.length > 0 && !firstLabel.endsWith('-pooler')
    ? [`${firstLabel}-pooler`, ...rest].join('.')
    : host;
};

const withoutPoolerHost = (host) => {
  const [firstLabel, ...rest] = host.split('.');
  return firstLabel.endsWith('-pooler')
    ? [firstLabel.slice(0, -'-pooler'.length), ...rest].join('.')
    : host;
};

/**
 * Guard the preview-seed seed run. Accepts only a Neon PostgreSQL URL whose
 * host is not one of the blocked production hosts (direct and `-pooler`
 * variants compare equal), plus test Clerk keys. The blocked list is
 * required and fail-closed when empty. Reasons name the offending
 * variable only; secret values are never included.
 */
export const checkSeedPreflight = ({
  databaseUrl,
  clerkSecretKey,
  clerkPublishableKey,
  blockedDbHosts = [],
} = {}) => {
  const reasons = [];
  const urlText = typeof databaseUrl === 'string' ? databaseUrl.trim() : '';
  const secretKey =
    typeof clerkSecretKey === 'string' ? clerkSecretKey.trim() : '';
  const publishableKey =
    typeof clerkPublishableKey === 'string' ? clerkPublishableKey.trim() : '';

  if (!secretKey) {
    reasons.push('CLERK_SECRET_KEY is missing');
  } else if (secretKey.startsWith('sk_live_')) {
    reasons.push('CLERK_SECRET_KEY is a live key; seeding requires a test key');
  } else if (!secretKey.startsWith('sk_test_')) {
    reasons.push('CLERK_SECRET_KEY must be a test key (sk_test_...)');
  }

  if (!publishableKey) {
    reasons.push('CLERK_PUBLISHABLE_KEY is missing');
  } else if (publishableKey.startsWith('pk_live_')) {
    reasons.push(
      'CLERK_PUBLISHABLE_KEY is a live key; seeding requires a test key'
    );
  } else if (!publishableKey.startsWith('pk_test_')) {
    reasons.push('CLERK_PUBLISHABLE_KEY must be a test key (pk_test_...)');
  }

  if (!urlText) {
    reasons.push('DATABASE_URL is missing');
  } else {
    let url = null;
    try {
      url = new URL(urlText);
    } catch {
      reasons.push('DATABASE_URL is not a valid PostgreSQL URL');
    }
    const blockedHosts = new Set(
      (Array.isArray(blockedDbHosts) ? blockedDbHosts : [])
        .filter((hostName) => typeof hostName === 'string')
        .map((hostName) => hostName.trim().toLowerCase())
        .filter(Boolean)
    );
    if (blockedHosts.size === 0) {
      reasons.push(
        'BLOCKED_DB_HOSTS is not configured; refusing to seed without the production host blocklist'
      );
    }
    if (url) {
      if (!POSTGRES_PROTOCOLS.includes(url.protocol)) {
        reasons.push('DATABASE_URL is not a valid PostgreSQL URL');
      }
      const host = url.hostname.toLowerCase();
      const blockedVariants = new Set(
        [...blockedHosts].flatMap((blockedHost) => [
          blockedHost,
          withPoolerHost(blockedHost),
          withoutPoolerHost(blockedHost),
        ])
      );
      if (blockedVariants.has(host)) {
        reasons.push('DATABASE_URL host appears to be a production host');
      } else if (!host.endsWith('.neon.tech')) {
        reasons.push('DATABASE_URL host is not a Neon host');
      }
    }
  }

  return { ok: reasons.length === 0, reasons };
};

const isTruthyEnv = (value) => value === 'true' || value === '1';

const writeOutputs = (entries) => {
  const text =
    Object.entries(entries)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n') + '\n';
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, text);
  } else {
    process.stdout.write(text);
  }
};

const validatedPrNumber = () => {
  const branchName = buildPreviewBranchName(process.env.PR_NUMBER);
  return branchName ? branchName.slice('preview/pr-'.length) : null;
};

const runDecide = () => {
  const headRepoFullName = process.env.HEAD_REPO_FULL_NAME || null;
  const repository = process.env.REPOSITORY || null;
  const route = decideLifecycle({
    eventName: process.env.EVENT_NAME,
    action: process.env.ACTION,
    state: process.env.STATE || undefined,
    isDraft: isTruthyEnv(process.env.IS_DRAFT),
    hasWipLabel: isTruthyEnv(process.env.HAS_WIP_LABEL),
    addedLabel: process.env.ADDED_LABEL || null,
    removedLabel: process.env.REMOVED_LABEL || null,
    dispatchAction: process.env.DISPATCH_ACTION || null,
    headRepoFullName,
    repository,
  });
  const isForkPr = headRepoFullName !== repository;
  let prNumber = process.env.PR_NUMBER ?? '';
  if (route === 'provision' || route === 'delete') {
    prNumber = validatedPrNumber();
    if (!prNumber) {
      console.error(
        'A numeric PR number is required to provision or delete a preview'
      );
      process.exit(1);
    }
  }
  writeOutputs({
    route,
    pr_number: prNumber,
    reason: isForkPr ? 'fork-pr' : route,
  });
};

const runNeonDecide = () => {
  let branchNames = null;
  if (isTruthyEnv(process.env.LIST_OK)) {
    try {
      branchNames = JSON.parse(process.env.BRANCH_NAMES_JSON ?? '');
    } catch {
      branchNames = null;
    }
  }
  const decision = decideBranchAction({
    branchNames,
    targetBranch: process.env.TARGET_BRANCH,
  });
  console.log(
    `Neon branch action for ${process.env.TARGET_BRANCH ?? '(unset)'}: ${decision.action} (${decision.reason})`
  );
  writeOutputs({ action: decision.action, reason: decision.reason });
};

const runCheckBranch = () => {
  if (!isValidPreviewBranchName(process.env.BRANCH_NAME)) {
    console.error(
      `Refusing to act on non-preview branch: ${JSON.stringify(process.env.BRANCH_NAME ?? null)}`
    );
    process.exit(1);
  }
  console.log(`Branch name OK: ${process.env.BRANCH_NAME}`);
};

const runSeedPreflight = () => {
  const blockedDbHosts = (process.env.BLOCKED_DB_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);
  const { ok, reasons } = checkSeedPreflight({
    databaseUrl: process.env.DATABASE_URL,
    clerkSecretKey: process.env.CLERK_SECRET_KEY,
    clerkPublishableKey: process.env.CLERK_PUBLISHABLE_KEY,
    blockedDbHosts,
  });
  if (!ok) {
    console.error('Seed preflight failed; refusing to seed:');
    for (const reason of reasons) {
      console.error(`- ${reason}`);
    }
    process.exit(1);
  }
  console.log(
    'Seed preflight passed: non-production Neon host and test Clerk keys'
  );
};

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  const mode = process.argv[2] ?? 'decide';
  if (mode === 'decide') {
    runDecide();
  } else if (mode === 'neon-decide') {
    runNeonDecide();
  } else if (mode === 'check-branch') {
    runCheckBranch();
  } else if (mode === 'seed-preflight') {
    runSeedPreflight();
  } else {
    console.error(
      `Unknown mode: ${mode}. Expected decide, neon-decide, check-branch, or seed-preflight.`
    );
    process.exit(1);
  }
}
