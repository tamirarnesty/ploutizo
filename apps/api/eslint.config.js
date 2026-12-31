// @ts-check

import { tanstackConfig } from '@tanstack/eslint-config';

import ploutizo from '../../eslint/ploutizo-plugin.mjs';
import { lintRuleTestBans, testFiles } from '../../eslint/test-files.js';

export default [
  {
    ignores: [
      'eslint.config.js',
      'tsup.config.ts',
      'vitest.config.ts',
      'scripts/**',
    ],
  },
  ...tanstackConfig,
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    plugins: {
      ploutizo,
    },
    rules: {
      // Forbid file extensions on relative imports — use bare specifiers (e.g. './foo', not './foo.js')
      'import/extensions': ['error', 'never'],
      // Enforce T[] over Array<T>
      '@typescript-eslint/array-type': ['error', { default: 'array' }],
      // Enforce import order: 1) third-party 2) @ploutizo/* workspace 3) relative
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
            'object',
            'type',
          ],
          pathGroups: [
            { pattern: '@ploutizo/**', group: 'internal', position: 'before' },
          ],
          pathGroupsExcludedImportTypes: ['builtin', 'external', 'object'],
        },
      ],
      // Prefer const arrow functions over function declarations
      'func-style': ['error', 'expression'],
      'ploutizo/require-disable-reason': 'error',
      'ploutizo/no-import-then-export': 'error',
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'ploutizo/no-inline-org-filter': 'error',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: [
      'src/**/*.test.ts',
      'src/**/*.spec.ts',
      'src/__tests__/**',
      'src/**/test/**',
    ],
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@ploutizo/db/system',
              message:
                'systemDb only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['createOrgContext'],
              message:
                'createOrgContext only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['openOrgDb'],
              message: 'openOrgDb only from src/data/**.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['legacyOrgDb'],
              message:
                'legacyOrgDb only from the shrinking allowlist in this config (files still holding a bare org id or a raw transaction).',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/middleware/householdGuard.ts',
      'src/services/webhooks.ts',
      'src/services/clerkDbMirror.ts',
    ],
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@ploutizo/db/org',
              importNames: ['openOrgDb'],
              message: 'openOrgDb only from src/data/**.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['legacyOrgDb'],
              message:
                'legacyOrgDb only from the shrinking allowlist in this config (files still holding a bare org id or a raw transaction).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/data/**'],
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@ploutizo/db/system',
              message:
                'systemDb only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['createOrgContext'],
              message:
                'createOrgContext only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['legacyOrgDb'],
              message:
                'legacyOrgDb only from the shrinking allowlist in this config (files still holding a bare org id or a raw transaction).',
            },
          ],
        },
      ],
    },
  },
  {
    // Temporary bridge: services still holding a bare orgId (or a raw
    // transaction) mint a bound handle here until their own transaction
    // blocks migrate. Data modules may not use this bridge.
    files: [
      'src/services/imports.ts',
      'src/services/accounts.ts',
      'src/services/categories.ts',
      'src/services/merchant-rules.ts',
      'src/services/households.ts',
      'src/services/import-draft-view.ts',
      'src/services/import-history.ts',
      'src/services/import-set.ts',
      'src/services/import-set-facts.ts',
      'src/services/import-finalize.ts',
      'src/services/transactions.ts',
      'src/services/transaction-create.ts',
      'src/services/transaction-write-planner.ts',
      'src/services/settlements.ts',
      'src/services/dashboard.ts',
      'src/lib/assertOrgWriteReferences.ts',
      'src/lib/accounts/accountResponse.ts',
    ],
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@ploutizo/db/system',
              message:
                'systemDb only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['createOrgContext'],
              message:
                'createOrgContext only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
            },
            {
              name: '@ploutizo/db/org',
              importNames: ['openOrgDb'],
              message: 'openOrgDb only from src/data/**.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.test.ts', 'src/__tests__/**', 'src/data/scope.ts'],
    rules: {
      'ploutizo/no-inline-org-filter': 'off',
    },
  },
  {
    // Tests check product behaviour. Lint rules prove themselves by running
    // on the codebase, so test files may not load a linter's API.
    files: testFiles,
    rules: {
      'no-restricted-imports': ['error', lintRuleTestBans],
    },
  },
];
