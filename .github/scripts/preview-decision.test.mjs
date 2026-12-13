import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPreviewBranchName,
  checkSeedPreflight,
  decideBranchAction,
  decideLifecycle,
  isValidPreviewBranchName,
  NEON_BRANCH_CAP,
} from './preview-decision.mjs';

const routeCases = [
  // opened / reopened / ready_for_review: provision when ready or wip.
  ...['opened', 'reopened', 'ready_for_review'].flatMap((action) => [
    {
      name: `${action}: ready with wip provisions`,
      input: {
        eventName: 'pull_request_target',
        action,
        isDraft: false,
        hasWipLabel: true,
      },
      expected: 'provision',
    },
    {
      name: `${action}: ready without wip provisions`,
      input: {
        eventName: 'pull_request_target',
        action,
        isDraft: false,
        hasWipLabel: false,
      },
      expected: 'provision',
    },
    {
      name: `${action}: draft with wip provisions`,
      input: {
        eventName: 'pull_request_target',
        action,
        isDraft: true,
        hasWipLabel: true,
      },
      expected: 'provision',
    },
    {
      name: `${action}: draft without wip skips`,
      input: {
        eventName: 'pull_request_target',
        action,
        isDraft: true,
        hasWipLabel: false,
      },
      expected: 'skip',
    },
  ]),
  // labeled: only the wip label provisions.
  {
    name: 'labeled wip: draft provisions',
    input: {
      eventName: 'pull_request_target',
      action: 'labeled',
      isDraft: true,
      hasWipLabel: true,
      addedLabel: 'wip',
    },
    expected: 'provision',
  },
  {
    name: 'labeled wip: ready provisions',
    input: {
      eventName: 'pull_request_target',
      action: 'labeled',
      isDraft: false,
      hasWipLabel: true,
      addedLabel: 'wip',
    },
    expected: 'provision',
  },
  {
    name: 'labeled other: draft skips',
    input: {
      eventName: 'pull_request_target',
      action: 'labeled',
      isDraft: true,
      hasWipLabel: false,
      addedLabel: 'bug',
    },
    expected: 'skip',
  },
  {
    name: 'labeled other: ready skips',
    input: {
      eventName: 'pull_request_target',
      action: 'labeled',
      isDraft: false,
      hasWipLabel: false,
      addedLabel: 'bug',
    },
    expected: 'skip',
  },
  {
    name: 'labeled without an added label skips',
    input: {
      eventName: 'pull_request_target',
      action: 'labeled',
      isDraft: true,
      hasWipLabel: true,
    },
    expected: 'skip',
  },
  // converted_to_draft: delete unless the PR keeps the wip label.
  {
    name: 'converted_to_draft with wip skips',
    input: {
      eventName: 'pull_request_target',
      action: 'converted_to_draft',
      isDraft: true,
      hasWipLabel: true,
    },
    expected: 'skip',
  },
  {
    name: 'converted_to_draft without wip deletes',
    input: {
      eventName: 'pull_request_target',
      action: 'converted_to_draft',
      isDraft: true,
      hasWipLabel: false,
    },
    expected: 'delete',
  },
  // unlabeled: delete only when wip is removed from a draft PR.
  {
    name: 'unlabeled wip on a draft deletes',
    input: {
      eventName: 'pull_request_target',
      action: 'unlabeled',
      isDraft: true,
      hasWipLabel: false,
      removedLabel: 'wip',
    },
    expected: 'delete',
  },
  {
    name: 'unlabeled wip on a ready PR skips',
    input: {
      eventName: 'pull_request_target',
      action: 'unlabeled',
      isDraft: false,
      hasWipLabel: false,
      removedLabel: 'wip',
    },
    expected: 'skip',
  },
  {
    name: 'unlabeled other on a draft skips',
    input: {
      eventName: 'pull_request_target',
      action: 'unlabeled',
      isDraft: true,
      hasWipLabel: true,
      removedLabel: 'bug',
    },
    expected: 'skip',
  },
  {
    name: 'unlabeled other on a ready PR skips',
    input: {
      eventName: 'pull_request_target',
      action: 'unlabeled',
      isDraft: false,
      hasWipLabel: false,
      removedLabel: 'bug',
    },
    expected: 'skip',
  },
  // closed: always delete, whatever the draft/label state was.
  ...[
    { isDraft: false, hasWipLabel: true },
    { isDraft: false, hasWipLabel: false },
    { isDraft: true, hasWipLabel: true },
    { isDraft: true, hasWipLabel: false },
  ].flatMap(({ isDraft, hasWipLabel }) => [
    {
      name: `closed: draft=${isDraft} wip=${hasWipLabel} deletes`,
      input: {
        eventName: 'pull_request_target',
        action: 'closed',
        isDraft,
        hasWipLabel,
      },
      expected: 'delete',
    },
  ]),
  // workflow_dispatch.
  {
    name: 'dispatch provision-pr: draft without wip provisions (manual override)',
    input: {
      eventName: 'workflow_dispatch',
      action: null,
      isDraft: true,
      hasWipLabel: false,
      dispatchAction: 'provision-pr',
    },
    expected: 'provision',
  },
  {
    name: 'dispatch provision-pr: ready provisions',
    input: {
      eventName: 'workflow_dispatch',
      action: null,
      isDraft: false,
      hasWipLabel: false,
      dispatchAction: 'provision-pr',
    },
    expected: 'provision',
  },
  {
    name: 'dispatch recreate-preview-seed skips lifecycle routes',
    input: {
      eventName: 'workflow_dispatch',
      action: null,
      dispatchAction: 'recreate-preview-seed',
    },
    expected: 'skip',
  },
  {
    name: 'dispatch without an action skips',
    input: { eventName: 'workflow_dispatch', action: null },
    expected: 'skip',
  },
  // Anything else skips.
  {
    name: 'plain pull_request events skip',
    input: {
      eventName: 'pull_request',
      action: 'opened',
      isDraft: false,
      hasWipLabel: false,
    },
    expected: 'skip',
  },
  {
    name: 'unknown pull_request_target action skips',
    input: {
      eventName: 'pull_request_target',
      action: 'synchronize',
      isDraft: false,
      hasWipLabel: true,
    },
    expected: 'skip',
  },
  {
    name: 'missing input skips',
    input: {},
    expected: 'skip',
  },
];

describe('decideLifecycle', () => {
  for (const { name, input, expected } of routeCases) {
    it(name, () => {
      assert.equal(decideLifecycle(input), expected);
    });
  }
});

const branchNamesOfLength = (length, extras = []) => [
  ...Array.from({ length }, (_unused, index) => `branch-${index + 1}`),
  ...extras,
];

describe('decideBranchAction', () => {
  it('creates when under the cap and the branch is absent', () => {
    assert.deepEqual(
      decideBranchAction({
        branchNames: branchNamesOfLength(3),
        targetBranch: 'preview/pr-7',
      }),
      { action: 'create', reason: 'branch-absent-under-cap' }
    );
  });

  it('creates at one below the cap', () => {
    assert.equal(
      decideBranchAction({
        branchNames: branchNamesOfLength(NEON_BRANCH_CAP - 1),
        targetBranch: 'preview/pr-7',
      }).action,
      'create'
    );
  });

  it('fails closed at the cap when the branch is absent', () => {
    assert.deepEqual(
      decideBranchAction({
        branchNames: branchNamesOfLength(NEON_BRANCH_CAP),
        targetBranch: 'preview/pr-7',
      }),
      { action: 'fail-closed', reason: 'branch-cap-reached' }
    );
  });

  it('fails closed over the cap when the branch is absent', () => {
    assert.equal(
      decideBranchAction({
        branchNames: branchNamesOfLength(NEON_BRANCH_CAP + 5),
        targetBranch: 'preview/pr-7',
      }).action,
      'fail-closed'
    );
  });

  it('reuses an existing branch at the cap', () => {
    assert.deepEqual(
      decideBranchAction({
        branchNames: branchNamesOfLength(NEON_BRANCH_CAP - 1, ['preview/pr-7']),
        targetBranch: 'preview/pr-7',
      }),
      { action: 'reuse', reason: 'branch-exists' }
    );
  });

  it('reuses an existing branch over the cap', () => {
    assert.equal(
      decideBranchAction({
        branchNames: branchNamesOfLength(NEON_BRANCH_CAP + 2, ['preview/pr-7']),
        targetBranch: 'preview/pr-7',
      }).action,
      'reuse'
    );
  });

  it('fails closed when the branch list is missing or invalid', () => {
    for (const branchNames of [null, undefined, 'nope', 42, {}]) {
      assert.deepEqual(
        decideBranchAction({
          branchNames,
          targetBranch: 'preview/pr-7',
        }),
        { action: 'fail-closed', reason: 'branch-list-unavailable' },
        `branchNames=${JSON.stringify(branchNames)}`
      );
    }
  });

  it('fails closed when the list contains non-string entries', () => {
    assert.equal(
      decideBranchAction({
        branchNames: ['production', 7],
        targetBranch: 'preview/pr-7',
      }).action,
      'fail-closed'
    );
  });

  it('fails closed for a target that is not a preview branch', () => {
    for (const targetBranch of ['production', 'preview-seed', '', null]) {
      assert.deepEqual(
        decideBranchAction({
          branchNames: branchNamesOfLength(1),
          targetBranch,
        }),
        { action: 'fail-closed', reason: 'invalid-target-branch' },
        `targetBranch=${JSON.stringify(targetBranch)}`
      );
    }
  });

  it('honours an explicit smaller cap', () => {
    assert.equal(
      decideBranchAction({
        branchNames: ['production', 'preview-seed'],
        targetBranch: 'preview/pr-7',
        cap: 2,
      }).action,
      'fail-closed'
    );
  });
});

describe('preview branch names', () => {
  it('accepts preview/pr-{N} names', () => {
    for (const name of ['preview/pr-1', 'preview/pr-42', 'preview/pr-123456']) {
      assert.equal(isValidPreviewBranchName(name), true, name);
    }
  });

  it('rejects every non-preview branch', () => {
    const rejected = [
      'production',
      'Staging',
      'preview-seed',
      'cloud-environments',
      'dev',
      'main',
      'preview/pr-',
      'preview/pr-abc',
      'preview/pr-12a',
      'preview/pr-1/extra',
      'preview/pr-1 ',
      ' preview/pr-1',
      'PREVIEW/PR-1',
      'Preview/pr-1',
      'xpreview/pr-1',
      '../preview/pr-1',
      'preview/../pr-1',
      'preview\\pr-1',
      '',
    ];
    for (const name of rejected) {
      assert.equal(isValidPreviewBranchName(name), false, JSON.stringify(name));
    }
  });

  it('rejects non-string names', () => {
    for (const name of [null, undefined, 42, ['preview/pr-1'], {}]) {
      assert.equal(isValidPreviewBranchName(name), false);
    }
  });

  it('builds branch names from PR numbers', () => {
    assert.equal(buildPreviewBranchName(123), 'preview/pr-123');
    assert.equal(buildPreviewBranchName('42'), 'preview/pr-42');
    assert.equal(buildPreviewBranchName('007'), 'preview/pr-7');
  });

  it('returns null for anything that is not a positive integer PR number', () => {
    const rejected = [
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      '0',
      '-3',
      'abc',
      '12a',
      ' 12',
      '',
      null,
      undefined,
      true,
      {},
      [],
    ];
    for (const value of rejected) {
      assert.equal(buildPreviewBranchName(value), null, JSON.stringify(value));
    }
  });
});

const validSeedInput = {
  databaseUrl:
    'postgresql://user:pass@ep-preview-123.us-east-1.aws.neon.tech/ploutizo?sslmode=require',
  clerkSecretKey: 'sk_test_example123',
  clerkPublishableKey: 'pk_test_example123',
};

describe('checkSeedPreflight', () => {
  it('accepts a non-prod Neon host with test Clerk keys', () => {
    assert.deepEqual(checkSeedPreflight(validSeedInput), {
      ok: true,
      reasons: [],
    });
  });

  it('accepts an allowlisted-style preview host shape', () => {
    assert.equal(
      checkSeedPreflight({
        ...validSeedInput,
        databaseUrl:
          'postgres://user:pass@ep-cool-seed-42.c-5.us-east-1.aws.neon.tech/ploutizo',
      }).ok,
      true
    );
  });

  it('rejects live Clerk keys', () => {
    assert.equal(
      checkSeedPreflight({
        ...validSeedInput,
        clerkSecretKey: 'sk_live_example123',
      }).ok,
      false
    );
    assert.equal(
      checkSeedPreflight({
        ...validSeedInput,
        clerkPublishableKey: 'pk_live_example123',
      }).ok,
      false
    );
  });

  it('rejects non-test Clerk key shapes', () => {
    assert.equal(
      checkSeedPreflight({
        ...validSeedInput,
        clerkSecretKey: 'example123',
      }).ok,
      false
    );
    assert.equal(
      checkSeedPreflight({
        ...validSeedInput,
        clerkPublishableKey: 'pk_example123',
      }).ok,
      false
    );
  });

  it('rejects each missing input by name', () => {
    const missingUrl = checkSeedPreflight({
      ...validSeedInput,
      databaseUrl: '',
    });
    assert.equal(missingUrl.ok, false);
    assert.ok(
      missingUrl.reasons.some((reason) => reason.includes('DATABASE_URL'))
    );

    const missingSecret = checkSeedPreflight({
      ...validSeedInput,
      clerkSecretKey: undefined,
    });
    assert.equal(missingSecret.ok, false);
    assert.ok(
      missingSecret.reasons.some((reason) =>
        reason.includes('CLERK_SECRET_KEY')
      )
    );

    const missingPublishable = checkSeedPreflight({
      ...validSeedInput,
      clerkPublishableKey: '   ',
    });
    assert.equal(missingPublishable.ok, false);
    assert.ok(
      missingPublishable.reasons.some((reason) =>
        reason.includes('CLERK_PUBLISHABLE_KEY')
      )
    );
  });

  it('rejects a production-looking database host', () => {
    for (const host of [
      'ep-production-123.us-east-1.aws.neon.tech',
      'prod-db.us-east-1.aws.neon.tech',
      'production.neon.tech',
    ]) {
      assert.equal(
        checkSeedPreflight({
          ...validSeedInput,
          databaseUrl: `postgresql://user:pass@${host}/ploutizo`,
        }).ok,
        false,
        host
      );
    }
  });

  it('rejects a blocked database host even without prod in the name', () => {
    assert.equal(
      checkSeedPreflight({
        ...validSeedInput,
        blockedDbHosts: ['ep-preview-123.us-east-1.aws.neon.tech'],
      }).ok,
      false
    );
  });

  it('rejects local, non-Neon, non-Postgres, and malformed database URLs', () => {
    const rejected = [
      'postgresql://user:pass@localhost:5432/ploutizo',
      'postgresql://user:pass@127.0.0.1:5432/ploutizo',
      'postgresql://user:pass@db.example.com/ploutizo',
      'mysql://user:pass@ep-preview-123.us-east-1.aws.neon.tech/ploutizo',
      'not-a-url',
      'postgresql://',
    ];
    for (const databaseUrl of rejected) {
      assert.equal(
        checkSeedPreflight({ ...validSeedInput, databaseUrl }).ok,
        false,
        databaseUrl
      );
    }
  });

  it('never includes secret values in its reasons', () => {
    const result = checkSeedPreflight({
      databaseUrl:
        'postgresql://user:LEAKME_PASSWORD@prod-db.example.com/ploutizo',
      clerkSecretKey: 'sk_live_LEAKME_SECRET',
      clerkPublishableKey: 'pk_live_LEAKME_PUBLISHABLE',
    });
    assert.equal(result.ok, false);
    const joined = result.reasons.join('\n');
    assert.equal(joined.includes('LEAKME'), false);
    assert.equal(joined.includes('sk_live_LEAKME_SECRET'), false);
    assert.equal(joined.includes('pk_live_LEAKME_PUBLISHABLE'), false);
  });
});
