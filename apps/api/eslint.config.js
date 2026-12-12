// @ts-check

import { tanstackConfig } from '@tanstack/eslint-config';

import ploutizo from '../../eslint/ploutizo-plugin.mjs';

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
                'legacyOrgDb only from the shrinking services allowlist in this config.',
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
                'legacyOrgDb only from the shrinking services allowlist in this config.',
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
                'legacyOrgDb only from the shrinking services allowlist in this config.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/services/imports.ts'],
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
    files: ['src/**/*.test.ts', 'src/__tests__/**', 'src/lib/queries/scope.ts'],
    rules: {
      'ploutizo/no-inline-org-filter': 'off',
    },
  },
  {
    // Grandfathered inline org-filter sites; each follow-up migration removes its file.
    files: [
      'src/lib/queries/accounts.ts',
      'src/lib/queries/households.ts',
      'src/lib/queries/import-match-targets.ts',
      'src/lib/queries/import-refund-targets.ts',
      'src/lib/queries/imports.ts',
      'src/lib/queries/merchant-rules.ts',
      'src/lib/queries/settlements.ts',
      'src/lib/queries/transactionListSearch.ts',
      'src/lib/queries/transactions.ts',
      'src/services/clerkDbMirror.ts',
    ],
    rules: {
      'ploutizo/no-inline-org-filter': 'off',
    },
  },
];
