import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import viteReact from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** These replace `window` or its `location`, which `vmForks` cannot redefine. */
const windowStubTests = [
  'src/lib/api-base-url.test.ts',
  'src/lib/access/SessionGuard.test.tsx',
  'src/pwa/OfflineReturnNavigation.test.tsx',
];

export default defineConfig({
  plugins: [
    viteReact(),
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
  resolve: {
    // Each `@/` import follows the tsconfig of the package it is written in.
    tsconfigPaths: true,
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
    environment: 'jsdom',
    globals: false,
    setupFiles: [
      './src/test/vitest-web-streams.ts',
      './src/test/vitest-setup.ts',
    ],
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
          name: 'web',
          include: ['src/**/*.{test,spec}.{ts,tsx}'],
          exclude: windowStubTests,
        },
      },
      {
        extends: true,
        test: {
          name: 'window-stubs',
          pool: 'forks',
          include: windowStubTests,
        },
      },
    ],
  },
});
