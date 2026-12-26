//  @ts-check

import { plugin as shadcn } from '@shadcn/lint';
import { tanstackConfig } from '@tanstack/eslint-config';

import ploutizo from '../../eslint/ploutizo-plugin.mjs';
import {
  reactDoctorRecommended,
  reactDoctorTanstackQuery,
  reactDoctorTanstackStart,
} from '../../eslint/react-doctor.js';
import { serverDbPatterns } from '../../eslint/server-db.js';

const overlayMockMessage =
  'Do not mock Base UI overlay primitives (dialog, alert-dialog, sheet, popover) — hand-rolled stubs hide trigger, backdrop, and close-animation regressions. Render the real @ploutizo/ui primitive instead.';
const overlayMockCall =
  "CallExpression[callee.object.name='vi'][callee.property.name=/^(mock|doMock)$/]";
const overlayModulePath =
  '@ploutizo\\/ui\\/components\\/(dialog|alert-dialog|sheet|popover)';
const nextModulePath = '^next($|\\/)';

const testFiles = [
  'src/test/**/*.{ts,tsx}',
  '**/*.{test,spec}.{ts,tsx}',
  '**/*TestHarness.{ts,tsx}',
];

export default [
  { ignores: ['.output/**', 'dist/**', '.vinxi/**', '**/routeTree.gen.ts'] },
  ...tanstackConfig,
  reactDoctorRecommended,
  reactDoctorTanstackStart,
  reactDoctorTanstackQuery,
  {
    plugins: {
      ploutizo,
    },
    rules: {
      'ploutizo/require-disable-reason': 'error',
      'ploutizo/no-import-then-export': 'error',
      'ploutizo/no-raw-controls': 'error',
      'ploutizo/no-inline-colours': 'error',
      'no-restricted-globals': [
        'error',
        {
          globals: [
            {
              name: 'localStorage',
              message:
                'Direct localStorage access. Use a typed store from src/lib/prefs so keys, serialization, and SSR behavior stay in one place.',
            },
            {
              name: 'sessionStorage',
              message:
                'Direct sessionStorage access. Use sessionPref from src/lib/prefs for sessionStorage preferences.',
            },
          ],
          checkGlobalObject: true,
        },
      ],
      // Forbid file extensions on relative imports — use bare specifiers (e.g. './foo', not './foo.js')
      // Exception: TanStack Router auto-generates routeTree.gen — the .gen extension is intentional
      // Exception: TanStack Start server-only modules use the .server suffix
      'import/extensions': [
        'error',
        'never',
        { ignorePackages: true, pattern: { gen: 'always', server: 'always' } },
      ],
      // Enforce T[] over Array<T>
      '@typescript-eslint/array-type': ['error', { default: 'array' }],
      // Enforce import order: 1) third-party 2) @ploutizo/* workspace 3) @/ absolute 4) relative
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
            { pattern: '@/**', group: 'internal', position: 'after' },
          ],
          pathGroupsExcludedImportTypes: ['builtin', 'external', 'object'],
        },
      ],
      // Prefer const arrow functions over function declarations
      'func-style': ['error', 'expression'],
      // No unmarked floating promises: await them, or mark intentional
      // fire-and-forget with `void` (e.g. void form.handleSubmit()).
      '@typescript-eslint/no-floating-promises': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ImportDeclaration[source.value='react'] > ImportSpecifier[imported.name='forwardRef']",
          message:
            'React 19: pass ref as a regular prop. Do not use forwardRef in apps/web (shadcn files in packages/ui are exempt).',
        },
        {
          selector:
            "CallExpression[callee.object.name='React'][callee.property.name='forwardRef']",
          message:
            'React 19: pass ref as a regular prop. Do not use forwardRef in apps/web (shadcn files in packages/ui are exempt).',
        },
        {
          selector: 'ImportDeclaration[source.value=/^next($|\\/)/]',
          message:
            'This is a TanStack Start SPA, not Next.js. No RSC, server actions, React.cache, or next/* imports.',
        },
        {
          selector: `ImportExpression > Literal.source[value=/^${nextModulePath}/]`,
          message:
            'This is a TanStack Start SPA, not Next.js. No RSC, server actions, React.cache, or next/* imports.',
        },
        {
          selector: `ImportExpression > TemplateLiteral.source[expressions.length=0]:matches([quasis.0.value.cooked=/^${nextModulePath}/], [quasis.0.value.raw=/^${nextModulePath}/])`,
          message:
            'This is a TanStack Start SPA, not Next.js. No RSC, server actions, React.cache, or next/* imports.',
        },
        {
          selector: "CallExpression[callee.name='fetch']",
          message:
            'Raw fetch() bypasses the validated response contracts. Use apiFetch/apiSend (src/lib/queryClient.ts) inside a data-access hook.',
        },
        {
          selector:
            "CallExpression[callee.object.name=/^(window|globalThis|self)$/][callee.property.name='fetch']",
          message:
            'Raw fetch() bypasses the validated response contracts. Use apiFetch/apiSend (src/lib/queryClient.ts) inside a data-access hook.',
        },
        {
          selector:
            "CallExpression[callee.computed=true][callee.object.name=/^(window|globalThis|self)$/][callee.property.value='fetch']",
          message:
            'Raw fetch() bypasses the validated response contracts. Use apiFetch/apiSend (src/lib/queryClient.ts) inside a data-access hook.',
        },
        {
          selector:
            "JSXOpeningElement[name.name='FieldError'] JSXAttribute[name.name='errors'] > JSXExpressionContainer TSAsExpression",
          message:
            'Do not cast FieldError errors — FieldError accepts readonly unknown[] directly (pass errors={field.state.meta.errors}).',
        },
        {
          selector: `${overlayMockCall} > Literal.arguments:first-child[value=/^${overlayModulePath}$/]`,
          message: overlayMockMessage,
        },
        {
          selector: `${overlayMockCall} > TemplateLiteral.arguments:first-child[expressions.length=0]:matches([quasis.0.value.cooked=/^${overlayModulePath}$/], [quasis.0.value.raw=/^${overlayModulePath}$/])`,
          message: overlayMockMessage,
        },
        {
          selector: `${overlayMockCall} > ImportExpression.arguments:first-child > Literal.source[value=/^${overlayModulePath}$/]`,
          message: overlayMockMessage,
        },
        {
          selector: `${overlayMockCall} > ImportExpression.arguments:first-child > TemplateLiteral.source[expressions.length=0]:matches([quasis.0.value.cooked=/^${overlayModulePath}$/], [quasis.0.value.raw=/^${overlayModulePath}$/])`,
          message: overlayMockMessage,
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@clerk/tanstack-react-start',
              importNames: ['auth'],
              message:
                'auth() is not isomorphic. Use getHouseholdBearer from lib/access.',
            },
            {
              name: '@clerk/tanstack-react-start/server',
              message:
                'Clerk server auth() is not isomorphic. Use getHouseholdBearer from lib/access.',
            },
          ],
          patterns: serverDbPatterns,
        },
      ],
    },
  },
  {
    files: ['src/start.ts', 'src/lib/access/resolve.server.ts'],
    rules: {
      // Clerk server auth is sanctioned here; the server-only db ban is not.
      'no-restricted-imports': ['error', { patterns: serverDbPatterns }],
    },
  },
  {
    files: ['src/lib/data-access/**/*.ts', 'src/lib/data-access/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tanstack/react-query',
              importNames: ['useQuery', 'useInfiniteQuery', 'useMutation'],
              message:
                'Use useHouseholdQuery, useHouseholdInfiniteQuery, or useHouseholdMutation from useHouseholdQuery.ts.',
            },
          ],
          patterns: serverDbPatterns,
        },
      ],
    },
  },
  {
    files: ['src/lib/data-access/useHouseholdQuery.ts'],
    rules: {
      // Direct react-query use is sanctioned here; the db ban still applies.
      'no-restricted-imports': ['error', { patterns: serverDbPatterns }],
    },
  },
  {
    // apiFetch/apiSend (queryClient) and the list-query signal fetch are the only sanctioned fetch sites.
    // Whole-rule exemption: these files contain no JSX fields or overlay mocks for the other selectors to guard.
    files: ['src/lib/queryClient.ts', 'src/lib/data-access/defineListQuery.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
  {
    // Typed storage stores (and tests that stub/assert the underlying storage) own direct access.
    files: ['src/lib/prefs/**/*.{ts,tsx}', ...testFiles],
    rules: {
      'no-restricted-globals': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { shadcn },
    rules: {
      // Class strings also live in shared maps, so check every string literal.
      'shadcn/no-raw-colors': [
        'error',
        { allow: [], deny: ['*-white', '*-black'], scanAllStrings: true },
      ],
      // Colours, gradients, shadows and blurs only; other arbitrary values are allowed.
      'shadcn/no-arbitrary-values': [
        'error',
        { deny: ['color', 'effects'], scanAllStrings: true },
      ],
    },
  },
  {
    // Test stubs and probes are not product UI.
    files: testFiles,
    rules: {
      'ploutizo/no-raw-controls': 'off',
      'ploutizo/no-inline-colours': 'off',
      'shadcn/no-raw-colors': 'off',
      'shadcn/no-arbitrary-values': 'off',
    },
  },
  {
    files: ['src/sw.ts'],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.sw.json',
      },
    },
  },
  {
    files: ['eslint.config.js'],
    rules: {
      // Node ESM requires the .js extension for repo-root shared ESLint presets.
      'import/extensions': 'off',
    },
  },
];
