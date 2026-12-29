import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import viteReact from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(__dirname, '../..');
const uiSrc = path.resolve(workspaceRoot, 'packages/ui/src');
const webSrc = path.resolve(__dirname, 'src');

/** `.test.ts` files that read the document, window, or render a hook. */
const jsdomTestTs = [
  'src/components/imports/review/useImportReviewAutosaveFailureToast.test.ts',
  'src/components/transactions/hooks/useDebouncedTransactionSearch.test.ts',
  'src/components/transactions/useOptimisticSelection.test.ts',
  'src/hooks/useSettingsEntityDialog.test.ts',
  'src/lib/access/enforce-access-policy.test.ts',
  'src/lib/cookies/persistent-cookie.test.ts',
  'src/lib/data-access/imports/getImportDraftRowsCollection.test.ts',
  'src/lib/data-access/imports/releaseImportDraftSession.test.ts',
  'src/lib/data-access/imports/reviewPersistence.test.ts',
  'src/lib/navigation/useCollapsibleNavItem.test.ts',
  'src/lib/prefs/pageSize.test.ts',
  'src/pwa/register-service-worker-update.test.ts',
];

/** These stub `window.location`, which `vmForks` cannot redefine. */
const jsdomForksTests = [
  'src/lib/access/SessionGuard.test.tsx',
  'src/pwa/OfflineReturnNavigation.test.tsx',
];

// Resolve a path stem to an existing file: direct .tsx/.ts, bare file, or index barrel.
const resolveWithTsExtensions = (resolvedBase: string): string | undefined => {
  const candidates = [
    `${resolvedBase}.tsx`,
    `${resolvedBase}.ts`,
    resolvedBase,
    `${resolvedBase}/index.tsx`,
    `${resolvedBase}/index.ts`,
  ];
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Not a file — try next candidate.
    }
  }
  return undefined;
};

const aliasCache = new Map<string, string | undefined>();

/** Dual-home `@/` aliases: UI package vs web app (`packages/ui/tsconfig` paths). */
const resolveAliasesFromAtSlash = (id: string): string | undefined => {
  if (!id.startsWith('@/')) return undefined;
  if (aliasCache.has(id)) return aliasCache.get(id);
  const tail = id.slice(2); // '@/lib/utils' -> 'lib/utils'
  const resolved =
    resolveWithTsExtensions(path.resolve(uiSrc, tail)) ??
    resolveWithTsExtensions(path.resolve(webSrc, tail));
  aliasCache.set(id, resolved);
  return resolved;
};

export default defineConfig({
  plugins: [
    viteReact(),
    // vitest-alias-at-slash-dual-root: for `@/…` imports that include a file path,
    // resolveId → resolveAliasesFromAtSlash tries uiSrc first, then webSrc (dual-root).
    {
      name: 'vitest-alias-at-slash-dual-root',
      enforce: 'pre',
      resolveId(id) {
        return resolveAliasesFromAtSlash(id);
      },
    },
    {
      name: 'vitest-pwa-virtual-modules',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'virtual:pwa-register') return id;
      },
      load(id) {
        if (id === 'virtual:pwa-register') {
          return 'export const registerSW = () => async () => {};';
        }
      },
    },
  ],
  // `@/` is resolved only via vitest-alias-at-slash-dual-root (uiSrc, then webSrc).
  // A static `@` → webSrc alias breaks DataGrid imports inside packages/ui.
  resolve: {
    alias: {
      '@ploutizo/components': path.resolve(
        __dirname,
        '../../packages/ui/src/components'
      ),
    },
  },
  define: {
    'import.meta.env.SSR': 'false',
  },
  test: {
    globals: false,
    // VM isolation is faster than a process per file; setup copies Web Streams
    // globals the VM does not inherit (see vitest-web-streams.ts).
    pool: 'vmForks',
    server: {
      deps: {
        inline: [
          '@clerk/tanstack-react-start',
          '@tanstack/react-start',
          '@tanstack/start-client-core',
          '@tanstack/start-storage-context',
        ],
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          exclude: jsdomTestTs,
          setupFiles: ['./src/test/vitest-web-streams.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx', ...jsdomTestTs],
          exclude: jsdomForksTests,
          setupFiles: [
            './src/test/vitest-web-streams.ts',
            './src/test/vitest-setup.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom-forks',
          pool: 'forks',
          environment: 'jsdom',
          include: jsdomForksTests,
          setupFiles: ['./src/test/vitest-setup.ts'],
        },
      },
    ],
  },
});
