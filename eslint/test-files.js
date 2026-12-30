/**
 * Lint rules prove themselves by running on the codebase with
 * `--max-warnings 0`, so tests never lint snippets. These
 * `no-restricted-imports` entries keep ESLint's and oxlint's programmatic
 * APIs out of test files.
 */
const lintRuleTestMessage =
  "Lint rules prove themselves by running on the codebase; don't test lint behaviour.";

export const lintRuleTestBans = {
  paths: [
    { name: 'eslint', message: lintRuleTestMessage },
    { name: 'eslint/use-at-your-own-risk', message: lintRuleTestMessage },
    { name: '@typescript-eslint/rule-tester', message: lintRuleTestMessage },
    {
      name: '@typescript-eslint/utils',
      importNames: ['RuleTester'],
      message: lintRuleTestMessage,
    },
    {
      name: '@typescript-eslint/utils/ts-eslint',
      importNames: ['RuleTester'],
      message: lintRuleTestMessage,
    },
    { name: 'oxlint', message: lintRuleTestMessage },
  ],
  patterns: [
    {
      group: ['eslint/*', '@typescript-eslint/rule-tester/*', 'oxlint/*'],
      message: lintRuleTestMessage,
    },
  ],
};

/** Test files, their helpers, and browser checks, relative to each package. */
export const testFiles = [
  '**/*.{test,spec}.{js,mjs,ts,tsx}',
  '**/__tests__/**',
  '**/test/**',
  'e2e/**',
  '**/*TestHarness.{ts,tsx}',
];
