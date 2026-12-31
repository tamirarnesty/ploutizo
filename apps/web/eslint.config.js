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
import {
  lintRuleTestBans,
  testFiles as lintRuleTestFiles,
} from '../../eslint/test-files.js';

const overlayMockMessage =
  'Do not mock Base UI overlay primitives (dialog, alert-dialog, sheet, popover) — hand-rolled stubs hide trigger, backdrop, and close-animation regressions. Render the real @ploutizo/ui primitive instead.';
const overlayMockCall =
  "CallExpression[callee.object.name='vi'][callee.property.name=/^(mock|doMock)$/]";
const overlayModulePath =
  '@ploutizo\\/ui\\/components\\/(dialog|alert-dialog|sheet|popover)';
const nextModulePath = '^next($|\\/)';

// Later blocks replace this rule's options, so each no-restricted-imports
// override repeats these.
const clerkServerAuthPaths = [
  {
    name: '@clerk/tanstack-react-start',
    importNames: ['auth'],
    message:
      'auth() is not isomorphic. Read it through lib/access/resolve.server.',
  },
  {
    name: '@clerk/tanstack-react-start/server',
    message:
      'Clerk server auth() is not isomorphic. Read it through lib/access/resolve.server.',
  },
];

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
      'ploutizo/no-html-entities': 'error',
      'ploutizo/no-direct-error-toast': 'error',
      'ploutizo/no-raw-controls': 'error',
      'ploutizo/no-inline-colours': 'error',
      'ploutizo/no-link-as-button': 'error',
      'no-restricted-globals': [
        'error',
        {
          globals: [
            {
              name: 'localStorage',
              message:
                'Direct localStorage access. Keep preferences in cookies with lib/cookies/persistent-cookie, so the server renders them too.',
            },
            {
              name: 'sessionStorage',
              message:
                'Direct sessionStorage access. Keep preferences in cookies with lib/cookies/persistent-cookie, so the server renders them too.',
            },
          ],
          checkGlobalObject: true,
        },
      ],
      // Forbid file extensions on relative imports — use bare specifiers (e.g. './foo', not './foo.js')
      // Exception: TanStack Router auto-generates routeTree.gen — the .gen extension is intentional
      // Exception: TanStack Start server-only modules use the .server suffix
      // Exception: page files use the .model and .view suffixes (docs/STANDARDS.md)
      'import/extensions': [
        'error',
        'never',
        {
          ignorePackages: true,
          pattern: {
            gen: 'always',
            server: 'always',
            model: 'always',
            view: 'always',
          },
        },
      ],
      // Namespace imports hide which names a file uses: import the names. To
      // fake the API in a test, import `@/test/fakeApi`; to put a component
      // under the router, render it with `@/test/testRouter`; to replace part
      // of another module, `vi.mock(import('./module'), …)` types `importOriginal`.
      'import/no-namespace': 'error',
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
          paths: clerkServerAuthPaths,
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
    // A view draws what its model gives it. See "Page files" in docs/STANDARDS.md.
    files: ['src/**/*.view.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: clerkServerAuthPaths,
          patterns: [
            ...serverDbPatterns,
            {
              group: [
                '**/data-access',
                '**/data-access/**',
                '@tanstack/*query*',
                '@tanstack/*query*/**',
              ],
              message:
                "A view doesn't load data. Move this to the page's *.model.ts file and pass the result to the view.",
            },
          ],
        },
      ],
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
    // Tests stub and assert the underlying storage.
    files: testFiles,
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
    // The one place that shows a failure toast.
    files: ['src/lib/showFailureToast.ts'],
    rules: {
      'ploutizo/no-direct-error-toast': 'off',
    },
  },
  {
    files: ['eslint.config.js'],
    rules: {
      // Node ESM requires the .js extension for repo-root shared ESLint presets.
      'import/extensions': 'off',
    },
  },
  {
    // Tests check product behaviour. Lint rules prove themselves by running
    // on the codebase, so test files may not load a linter's API.
    files: lintRuleTestFiles,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [...clerkServerAuthPaths, ...lintRuleTestBans.paths],
          patterns: [...serverDbPatterns, ...lintRuleTestBans.patterns],
        },
      ],
    },
  },
];
