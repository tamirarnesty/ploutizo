// @ts-check

import { tanstackConfig } from '@tanstack/eslint-config';

import ploutizo from '../../eslint/ploutizo-plugin.mjs';
import { lintRuleTestBans, testFiles } from '../../eslint/test-files.js';

// ESLint replaces a rule's options in a later block instead of merging them, so
// each block below lists every restriction that applies to its files.
const systemMessage =
  'systemDb only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.';
const noSystem = { name: '@ploutizo/db/system', message: systemMessage };
const onlyCloseDb = {
  name: '@ploutizo/db/system',
  allowImportNames: ['closeDb'],
  message: systemMessage,
};
const noCreateOrgContext = {
  name: '@ploutizo/db/org',
  importNames: ['createOrgContext'],
  message:
    'createOrgContext only from middleware/householdGuard.ts, services/webhooks.ts, services/clerkDbMirror.ts, or tests.',
};
const noExecutor = {
  name: '@ploutizo/db/org',
  importNames: ['openOrgDb', 'DbClient'],
  message: 'openOrgDb and DbClient only from src/data/**.',
};
const queryBuilding = {
  allowTypeImports: true,
  message:
    'Queries live in src/data/**. Add a data function there (apps/api/AGENTS.md, "Adding a data function"); type imports are fine.',
};
const noSchema = [
  { name: '@ploutizo/db', ...queryBuilding },
  { name: '@ploutizo/db/schema', ...queryBuilding },
];
// Also matches subpaths such as drizzle-orm/pg-core.
const noDrizzle = { group: ['drizzle-orm'], ...queryBuilding };

// A relative path would step around the package's exports.
const noRelativeDb = {
  group: ['**/packages/db', '**/packages/db/**'],
  message: 'Import @ploutizo/db through its package exports.',
};

/** @param {{ paths: object[], patterns?: object[] }} restrictions */
const restrictImports = ({ paths, patterns = [] }) => ({
  linterOptions: {
    noInlineConfig: true,
  },
  rules: {
    'no-restricted-imports': [
      'error',
      { paths, patterns: [noRelativeDb, ...patterns] },
    ],
  },
});

const sourceTestFiles = [
  'src/**/*.test.ts',
  'src/**/*.spec.ts',
  'src/__tests__/**',
  'src/**/test/**',
];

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
    ignores: sourceTestFiles,
    ...restrictImports({
      paths: [noSystem, noCreateOrgContext, noExecutor, ...noSchema],
      patterns: [noDrizzle],
    }),
  },
  {
    // Shutdown closes the pool; nothing else here may touch it.
    files: ['src/index.ts'],
    ...restrictImports({
      paths: [onlyCloseDb, noCreateOrgContext, noExecutor, ...noSchema],
      patterns: [noDrizzle],
    }),
  },
  {
    // These write system tables, outside any one household's scope.
    files: [
      'src/middleware/householdGuard.ts',
      'src/services/webhooks.ts',
      'src/services/clerkDbMirror.ts',
    ],
    ...restrictImports({ paths: [noExecutor] }),
  },
  {
    files: ['src/data/**'],
    ignores: sourceTestFiles,
    ...restrictImports({ paths: [noSystem, noCreateOrgContext] }),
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
