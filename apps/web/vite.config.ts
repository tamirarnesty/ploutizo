import path from 'node:path';
import { devtools } from '@tanstack/devtools-vite';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';
import viteReact from '@vitejs/plugin-react';
import {
  ploutizoOfflineShellPrerender,
  ploutizoPwaNitroRouteRules,
  ploutizoPwaPlugins,
} from './vite/pwa-build';

const webRoot = import.meta.dirname;

const config = defineConfig({
  plugins: [
    devtools(),
    nitro({
      // No COOP or COEP. Later OPFS persistence uses OPFSCoopSyncVFS and
      // must not require cross-origin isolation.
      routeRules: ploutizoPwaNitroRouteRules(),
      compressPublicAssets: true,
    }),
    tailwindcss(),
    tanstackStart({
      pages: [ploutizoOfflineShellPrerender()],
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoStaticPathsDiscovery: false,
        failOnError: true,
      },
    }),
    viteReact(),
    ...ploutizoPwaPlugins(webRoot),
  ],
  optimizeDeps: {
    // Pre-bundled, lucide-react/dynamic loads all of its ~2,000 icon chunks
    // with every page in development. Served as is, each loads on first use.
    exclude: ['@clerk/ui', 'lucide-react/dynamic'],
  },
  server: {
    // Hydration checks hit each route once; compile them as the server starts.
    warmup: {
      clientFiles: ['./src/routes/**/*.tsx'],
    },
  },
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Required for ReUI DataGrid internal imports (uses @ploutizo/components/* alias)
      '@ploutizo/components': path.resolve(
        webRoot,
        '../../packages/ui/src/components'
      ),
    },
  },
});

export default config;
