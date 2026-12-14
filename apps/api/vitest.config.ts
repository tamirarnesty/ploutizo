import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.integration.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.integration.test.ts'],
          setupFiles: ['src/__tests__/integrationEnv.ts'],
          globalSetup: ['src/__tests__/integrationGlobalSetup.ts'],
          // Serverless dev databases resume from scale-to-zero; 5s is not
          // enough for a cold first query under parallel test files.
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
