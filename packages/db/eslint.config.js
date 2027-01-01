// @ts-check

import { tanstackConfig } from '@tanstack/eslint-config';

import { arrowFunctions } from '../../eslint/arrow-functions.js';
import ploutizo from '../../eslint/ploutizo-plugin.mjs';
import { lintRuleTestBans, testFiles } from '../../eslint/test-files.js';

export default [
  {
    ignores: [
      'eslint.config.js',
      'vitest.config.ts',
      'drizzle/**',
      'scripts/check-fk-contracts.js',
    ],
  },
  ...tanstackConfig,
  arrowFunctions,
  {
    plugins: {
      ploutizo,
    },
    rules: {
      'ploutizo/require-disable-reason': 'error',
      'ploutizo/no-import-then-export': 'error',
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
